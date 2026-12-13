import type { AgentAction, Signal, Step } from '@gremlin/shared';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Page } from 'playwright';
import { findingsRepo } from '../db/repo/findings';
import { runsRepo } from '../db/repo/runs';
import { scenariosRepo } from '../db/repo/scenarios';
import { signalsRepo } from '../db/repo/signals';
import { stepsRepo } from '../db/repo/steps';
import { eventBus } from '../lib/events';
import { storage } from '../lib/storage';
import { streamManager } from '../lib/stream';
import { sessionManager } from '../lib/session';
import { ReportBuilder } from '../report/builder';
import { regressionLedger } from '../report/ledger';
import { exportRegressionSpec } from '../report/exportSpec';
import { executeAction } from './act';
import { injectVirtualCursor } from './cursor';
import { decideNextAction } from './decide';
import { conductReconnaissance } from './recon';
import { ConsoleDetector } from './detectors/console';
import { DeadClickDetector } from './detectors/deadClick';
import { NetworkDetector } from './detectors/network';
import { StuckDetector } from './detectors/stuck';
import { Guardrails } from './guardrails';
import { observePage } from './observe';
import { getPersona } from './personas';
import { evaluateScenarioVerdict } from './verdict';
import { NetworkRecorder } from '../checks/networkRecorder';
import { detectLoginWall, ensureAuthenticated, isLoggedIn, performLogin } from './auth';

export async function runAgentLoop(runId: string): Promise<void> {
  const run = runsRepo.getById(runId);
  if (!run) {
    throw new Error(`Run ${runId} not found`);
  }

  const persona = getPersona(run.personaId);
  const startTime = Date.now();
  const maxTotalSteps = run.maxSteps || 25;
  const timeoutMs = run.timeoutMs || 90000;

  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;
  let cdp: CDPSession | null = null;

  const collectedSteps: Step[] = [];
  const collectedSignals: Signal[] = [];
  const recentActions: AgentAction[] = [];
  const recentUrls: string[] = [];
  const discoveredRoutes = new Set<string>();

  try {
    // 1. Launch Playwright Browser
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    const isMobile = run.viewport === 'mobile';
    const viewportWidth = isMobile ? 390 : 1280;
    const viewportHeight = isMobile ? 844 : 800;

    context = await browser.newContext({
      viewport: { width: viewportWidth, height: viewportHeight },
      isMobile,
      hasTouch: isMobile,
      recordVideo: {
        dir: storage.getVideoDir(runId),
        size: { width: viewportWidth, height: viewportHeight },
      },
      userAgent: isMobile
        ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 GremlinMobileAgent/1.0'
        : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) GremlinAutonomousAgent/1.0',
    });

    page = await context.newPage();

    // Deterministic network ledger for idempotency / double-submit checks
    const networkRecorder = new NetworkRecorder();
    networkRecorder.attach(page);

    // Register active session with autoApprove flag
    sessionManager.register(runId, page, context, Boolean(run.autoApprove));

    // Inject high-visibility virtual cursor and click ripple into Chromium
    await injectVirtualCursor(page);

    // Attach Chrome DevTools Protocol (CDP) live screencast for real-time streaming
    try {
      cdp = await context.newCDPSession(page);
      await cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 75,
        maxWidth: viewportWidth,
        maxHeight: viewportHeight,
        everyNthFrame: 1,
      });

      cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
        streamManager.broadcastFrame(runId, data);
        await cdp?.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      });
    } catch (screencastErr) {
      console.warn('[AgentLoop] CDP Screencast failed to start:', screencastErr);
    }

    // 2. Initialize Detectors
    const consoleDetector = new ConsoleDetector(runId);
    const networkDetector = new NetworkDetector(runId);
    const deadClickDetector = new DeadClickDetector(runId);
    const stuckDetector = new StuckDetector(runId);

    consoleDetector.attach(page);
    networkDetector.attach(page);

    // Initial navigation & Auth-First Processing
    let baseAppUrl = run.url;
    try {
      const upfrontCreds = sessionManager.getCredentials(runId);

      if (upfrontCreds && upfrontCreds.username) {
        console.log(`[AgentLoop] 🔐 Upfront credentials provided for '${upfrontCreds.username}'. Executing auth-first before entering ${run.url}...`);
        const authRes = await ensureAuthenticated(page, run.url, upfrontCreds);
        if (authRes.success) {
          await sessionManager.saveStorageState(runId);
          baseAppUrl = authRes.finalUrl || page.url();
          console.log(`[AgentLoop] ✅ Auth-first successful! Active authenticated page is now: ${baseAppUrl}`);
        } else {
          console.warn(`[AgentLoop] ⚠️ Auth-first could not complete: ${authRes.message}. Continuing navigation...`);
          await page.goto(run.url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
          baseAppUrl = page.url();
        }
      } else {
        // Standard navigation
        await page.goto(run.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(600); // Allow any client-side redirect / middleware to settle
        recentUrls.push(page.url());
        discoveredRoutes.add(new URL(page.url()).pathname);
        await injectVirtualCursor(page);

        baseAppUrl = page.url();

        // No upfront credentials provided: do NOT pause or pop up "Form Login Terdeteksi".
        // Continue directly so the agent can test the visible page or login form autonomously.
        const loginWall = await detectLoginWall(page);
        if (loginWall.isLoginWall && !(await isLoggedIn(page))) {
          console.log(`[AgentLoop] ℹ️ Login page detected at ${page.url()} without upfront credentials. Continuing autonomously without blocking modal.`);
        }
      }

      // Start Playwright tracing AFTER initial Auth-First login so passwords are never recorded in trace.zip
      await context.tracing.start({ screenshots: true, snapshots: true }).catch(() => {});

      // Re-inject virtual cursor and update discovered routes after potential login redirection
      await injectVirtualCursor(page);
      recentUrls.push(page.url());
      discoveredRoutes.add(new URL(page.url()).pathname);

      // Autonomous Reconnaissance & Structured Scenario Plan Formulation
      // If predefined scenarios were already seeded (e.g. from One-Prompt Mode), reuse them directly!
      const preSeededScenarios = scenariosRepo.listByRunId(runId);
      if (preSeededScenarios.length > 0) {
        const testPlan = {
          overview: `One-Prompt Generated Test Plan (${preSeededScenarios.length} tasks) untuk ${baseAppUrl}`,
          authDetected: preSeededScenarios.some((s) => s.needsAuth),
          phases: preSeededScenarios.map((s) => s.title),
          riskAreas: preSeededScenarios.filter((s) => s.risk === 'high').map((s) => s.title),
          scenarios: preSeededScenarios,
        };
        runsRepo.updateTestPlan(runId, testPlan);
        eventBus.emitRunEvent({
          type: 'test_plan:ready',
          runId,
          timestamp: new Date().toISOString(),
          data: { testPlan, scenarios: preSeededScenarios },
        });
      } else {
        try {
          const { testPlan, scenarios } = await conductReconnaissance(page, runId, baseAppUrl, persona.name);
          runsRepo.updateTestPlan(runId, testPlan);
          eventBus.emitRunEvent({
            type: 'test_plan:ready',
            runId,
            timestamp: new Date().toISOString(),
            data: { testPlan, scenarios },
          });
        } catch (reconErr) {
          console.warn('[AgentLoop] Reconnaissance failed:', reconErr);
        }
      }
    } catch (err: any) {
      console.warn('[AgentLoop] Initial navigation failed:', err?.message || err);
      const navSignal = signalsRepo.create({
        id: crypto.randomUUID(),
        runId,
        stepNumber: 0,
        type: 'network_error',
        message: `Initial navigation to ${run.url} failed: ${err?.message || err}`,
      });
      collectedSignals.push(navSignal);
      eventBus.emitRunEvent({
        type: 'signal:detected',
        runId,
        timestamp: new Date().toISOString(),
        data: { signal: navSignal },
      });
    }

    // 3. User Review / Approval Phase (Planning Mode)
    // If not auto-approved, wait for user review & approval before executing scenarios
    if (!run.autoApprove) {
      runsRepo.updateStatus(runId, 'planning');
      eventBus.emitRunEvent({
        type: 'run:planning',
        runId,
        timestamp: new Date().toISOString(),
        data: { runId, message: 'Menunggu review dan persetujuan skenario dari QA Engineer...' },
      });
      console.log(`[AgentLoop] ⏸️ Run ${runId} is awaiting scenario review in planning mode.`);
      await sessionManager.waitForApproval(runId);
    }

    if (sessionManager.isCancelled(runId)) {
      console.log(`[AgentLoop] Run ${runId} was cancelled before execution.`);
      return;
    }

    // Reset execution start time AFTER user approves plan
    const executionStartTime = Date.now();

    runsRepo.updateStatus(runId, 'running');
    eventBus.emitRunEvent({
      type: 'run:resumed',
      runId,
      timestamp: new Date().toISOString(),
      data: { runId },
    });

    // 4. Scenario-Driven Execution Loop
    let globalStepNumber = 0;

    while (true) {
      if (sessionManager.isCancelled(runId)) {
        console.log(`[AgentLoop] Run ${runId} cancelled by user.`);
        break;
      }

      // Check global limits
      if (globalStepNumber >= maxTotalSteps || Date.now() - executionStartTime > timeoutMs) {
        console.log(`[AgentLoop] Global limits reached: step ${globalStepNumber}/${maxTotalSteps}, time ${Date.now() - executionStartTime}/${timeoutMs}ms.`);
        const remaining = scenariosRepo.listByRunId(runId).filter((s) => s.enabled && s.status === 'pending');
        for (const rem of remaining) {
          scenariosRepo.updateStatus(rem.id, 'skipped', 'Dilewati: Batas total langkah atau waktu run tercapai');
        }
        break;
      }

      // Pick next pending scenario dynamically
      const pendingScenarios = scenariosRepo.listByRunId(runId).filter((s) => s.enabled && s.status === 'pending');
      if (pendingScenarios.length === 0) {
        break;
      }

      const scenario = pendingScenarios[0];
      const allScenarios = scenariosRepo.listByRunId(runId).filter((s) => s.enabled);
      const scenarioIndex = allScenarios.findIndex((s) => s.id === scenario.id) + 1;

      // Reset page before each scenario starts to avoid state pollution from prior tests
      try {
        await page.goto(baseAppUrl, { waitUntil: 'domcontentloaded', timeout: 12000 });
        recentUrls.push(page.url());
        await injectVirtualCursor(page);
      } catch (resetErr) {
        console.warn(`[AgentLoop] Navigation reset to ${baseAppUrl} error:`, resetErr);
      }

      if (scenario.authMode === 'tests_login') {
        try {
          const loginTarget = run.url.includes('/login') ? run.url : `${new URL(run.url).origin}/login`;
          await page.goto(loginTarget, { waitUntil: 'domcontentloaded', timeout: 10000 });
          await injectVirtualCursor(page);
        } catch {}
      }

      // Check Authentication Requirement
      const scenarioNeedsAuth = scenario.authMode === 'requires' || scenario.needsAuth;
      const scenarioIsNegativeLogin = scenario.authMode === 'tests_login';

      if (scenarioNeedsAuth && !scenarioIsNegativeLogin) {
        let authenticated = await isLoggedIn(page);
        const upfrontCreds = sessionManager.getCredentials(runId);
        if (!authenticated && upfrontCreds) {
          console.log(`[AgentLoop] 🔐 Auto-authenticating for scenario '${scenario.title}' using provided credentials...`);
          const authRes = await ensureAuthenticated(page, baseAppUrl, upfrontCreds);
          if (authRes.success) {
            authenticated = true;
            await sessionManager.saveStorageState(runId);
          }
        }

        if (!authenticated) {
          console.log(`[AgentLoop] ℹ️ Scenario '${scenario.title}' requires auth and no valid credentials succeeded. Marking as blocked without popping up modal.`);
          scenariosRepo.updateStatus(
            scenario.id,
            'blocked',
            'Skenario memerlukan autentikasi. Berikan kredensial di form awal atau di dalam prompt agar login berjalan otomatis.'
          );
          eventBus.emitRunEvent({
            type: 'scenario:updated',
            runId,
            timestamp: new Date().toISOString(),
            data: { scenario: scenariosRepo.getById(scenario.id) },
          });
          continue;
        }
      }

      // Reset the per-scenario network ledger right before execution
      networkRecorder.reset();

      // Activate scenario
      scenariosRepo.updateStatus(scenario.id, 'running');
      sessionManager.setCurrentScenarioId(runId, scenario.id);

      eventBus.emitRunEvent({
        type: 'scenario:updated',
        runId,
        timestamp: new Date().toISOString(),
        data: { scenario: scenariosRepo.getById(scenario.id) },
      });

      eventBus.emitRunEvent({
        type: 'run:progress',
        runId,
        timestamp: new Date().toISOString(),
        data: {
          currentStep: globalStepNumber,
          maxSteps: maxTotalSteps,
          status: 'running',
          message: `[Skenario ${scenarioIndex}/${allScenarios.length}] ${scenario.title}`,
        },
      });

      const scenarioSignals: Signal[] = [];
      const scenarioSteps: Step[] = [];
      const scenarioMaxSteps = Math.min(scenario.maxSteps || 8, maxTotalSteps - globalStepNumber);

      // Execute scenario-focused steps
      for (let sStep = 1; sStep <= scenarioMaxSteps; sStep++) {
        globalStepNumber++;

        // Gremlin Playground: Halt exploration if user paused to take over
        await sessionManager.waitIfPaused(runId);

        if (sessionManager.isCancelled(runId)) {
          break;
        }

        // Guardrail evaluation
        const guardrail = Guardrails.evaluate({
          currentStep: globalStepNumber,
          maxSteps: maxTotalSteps,
          startTime: executionStartTime,
          timeoutMs,
          recentActions,
          recentUrls,
        });

        if (guardrail.shouldStop) {
          console.log(`[AgentLoop] Guardrail stopped scenario: ${guardrail.reason}`);
          break;
        }

        consoleDetector.setStep(globalStepNumber);
        networkDetector.setStep(globalStepNumber);
        deadClickDetector.setStep(globalStepNumber);
        stuckDetector.setStep(globalStepNumber);

        // A. Observe
        const obs = await observePage(page, runId, globalStepNumber);
        recentUrls.push(obs.url);
        streamManager.setCurrentUrl(runId, obs.url);

        // Check for Login Form Detection (only when not specifically testing login page negatively)
        const hasPasswordField = obs.interactiveElements.some(
          (el) => el.type === 'password' || el.selector.toLowerCase().includes('password')
        );
        const isAuthRoute =
          obs.url.toLowerCase().includes('/login') ||
          obs.url.toLowerCase().includes('/signin') ||
          obs.url.toLowerCase().includes('/auth');

        if (
          !scenarioIsNegativeLogin &&
          !scenario.goal.toLowerCase().includes('login') &&
          (hasPasswordField || isAuthRoute) &&
          !(await isLoggedIn(page))
        ) {
          const upfrontCreds = sessionManager.getCredentials(runId);
          if (upfrontCreds) {
            // Silently auto-login using provided credentials — never ask the user again!
            console.log(`[AgentLoop] 🔐 Login form encountered at ${obs.url}. Auto-submitting provided credentials...`);
            const passEl = obs.interactiveElements.find((el) => el.type === 'password');
            const userEl = obs.interactiveElements.find(
              (el) =>
                el.type === 'email' ||
                el.selector.includes('email') ||
                el.selector.includes('user') ||
                (el.tag === 'input' && el.type !== 'password')
            );
            const loginRes = await performLogin(page, upfrontCreds, {
              userSelector: userEl?.selector,
              passSelector: passEl?.selector,
            });
            if (loginRes.success) {
              await sessionManager.saveStorageState(runId);
              await injectVirtualCursor(page);
              console.log(`[AgentLoop] ✅ Silent auto-login succeeded! Continuing exploration at ${page.url()}`);
              continue;
            }
          }
        }

        // Dynamic Route Discovery: If a new unexpected route was reached, propose new scenario
        try {
          const currentPath = new URL(obs.url).pathname;
          if (currentPath !== '/' && !discoveredRoutes.has(currentPath)) {
            discoveredRoutes.add(currentPath);
            const existingCount = scenariosRepo.listByRunId(runId).length;
            const dynamicScenario = scenariosRepo.create({
              id: crypto.randomUUID(),
              runId,
              idx: existingCount,
              title: `Eksplorasi Rute Baru Ditemukan: ${currentPath}`,
              goal: `Uji interaksi dan stabilitas pada rute baru yang ditemukan saat navigasi: ${currentPath}`,
              personaId: 'gremlin',
              viewport: 'desktop',
              needsAuth: false,
              risk: 'low',
              maxSteps: 6,
              expect: ['Halaman rute baru merespons tanpa error 500', 'Elemen ter-render dengan baik'],
              source: 'ai',
              enabled: false,
              status: 'pending',
              createdAt: new Date().toISOString(),
            });
            eventBus.emitRunEvent({
              type: 'scenario:created',
              runId,
              timestamp: new Date().toISOString(),
              data: { scenario: dynamicScenario },
            });
          }
        } catch {}

        // Collect any signals that occurred prior to decision
        const preSignals = [...consoleDetector.flush(), ...networkDetector.flush()];
        for (const sig of preSignals) {
          const saved = signalsRepo.create(sig);
          collectedSignals.push(saved);
          scenarioSignals.push(saved);
          eventBus.emitRunEvent({
            type: 'signal:detected',
            runId,
            timestamp: new Date().toISOString(),
            data: { signal: saved },
          });
        }

        // Check stuck detector
        const stuckSig = stuckDetector.recordUrl(obs.url);
        if (stuckSig) {
          const saved = signalsRepo.create(stuckSig);
          collectedSignals.push(saved);
          scenarioSignals.push(saved);
          eventBus.emitRunEvent({
            type: 'signal:detected',
            runId,
            timestamp: new Date().toISOString(),
            data: { signal: saved },
          });
        }

        // Check human steering guidance from Playground
        const humanGuidance = sessionManager.consumeGuidance(runId);

        // B. Decide (binding decision to active scenario goal and expect criteria)
        const decision = await decideNextAction({
          url: obs.url,
          title: obs.title,
          personaId: scenario.personaId || run.personaId,
          stepNumber: sStep,
          maxSteps: scenarioMaxSteps,
          screenshotPath: obs.screenshotPath,
          scenarioGoal: scenario.goal,
          scenarioExpect: scenario.expect,
          userGuidance: humanGuidance.instruction || undefined,
          interactiveElements: obs.interactiveElements,
          recentActions,
          recentSignals: collectedSignals,
        });

        // C. Check finish condition for this scenario
        if (decision.action.type === 'finish') {
          const finishStep = stepsRepo.create({
            id: crypto.randomUUID(),
            runId,
            scenarioId: scenario.id,
            stepNumber: globalStepNumber,
            action: decision.action,
            thought: decision.thought,
            screenshotPath: storage.getStepScreenshotRelative(runId, globalStepNumber),
            ariaSnapshot: obs.ariaSnapshot,
            durationMs: 0,
          });
          collectedSteps.push(finishStep);
          scenarioSteps.push(finishStep);

          eventBus.emitRunEvent({
            type: 'step:acted',
            runId,
            timestamp: new Date().toISOString(),
            data: { step: finishStep },
          });
          break;
        }

        // D. Act
        recentActions.push(decision.action);

        let preClickSnapshot = null;
        const isClick = decision.action.type === 'click' || decision.action.type === 'double_click';
        if (isClick) {
          preClickSnapshot = await deadClickDetector.capturePreClick(page);
        }

        const actionResult = await executeAction(page, decision.action);

        // Post-action dead click evaluation
        if (isClick && preClickSnapshot && 'selector' in decision.action) {
          const deadSig = await deadClickDetector.evaluatePostClick(
            page,
            preClickSnapshot,
            decision.action.selector,
            networkDetector.getRequestCount()
          );
          if (deadSig) {
            const saved = signalsRepo.create(deadSig);
            collectedSignals.push(saved);
            scenarioSignals.push(saved);
            eventBus.emitRunEvent({
              type: 'signal:detected',
              runId,
              timestamp: new Date().toISOString(),
              data: { signal: saved },
            });
          }
        }

        // Collect post-action console / network signals
        const postSignals = [...consoleDetector.flush(), ...networkDetector.flush()];
        for (const sig of postSignals) {
          const saved = signalsRepo.create(sig);
          collectedSignals.push(saved);
          scenarioSignals.push(saved);
          eventBus.emitRunEvent({
            type: 'signal:detected',
            runId,
            timestamp: new Date().toISOString(),
            data: { signal: saved },
          });
        }

        // If action failed, record error signal
        if (!actionResult.success && actionResult.error) {
          const actionErrSignal = signalsRepo.create({
            id: crypto.randomUUID(),
            runId,
            stepNumber: globalStepNumber,
            type: 'console_error',
            message: `Action '${decision.action.type}' failed: ${actionResult.error}`,
            data: { action: decision.action, error: actionResult.error },
          });
          collectedSignals.push(actionErrSignal);
          scenarioSignals.push(actionErrSignal);
          eventBus.emitRunEvent({
            type: 'signal:detected',
            runId,
            timestamp: new Date().toISOString(),
            data: { signal: actionErrSignal },
          });
        }

        // E. Persist Step bound to scenarioId
        const step = stepsRepo.create({
          id: crypto.randomUUID(),
          runId,
          scenarioId: scenario.id,
          stepNumber: globalStepNumber,
          action: decision.action,
          thought: decision.thought,
          screenshotPath: storage.getStepScreenshotRelative(runId, globalStepNumber),
          ariaSnapshot: obs.ariaSnapshot,
          durationMs: actionResult.durationMs,
        });
        step.signals = postSignals;
        collectedSteps.push(step);
        scenarioSteps.push(step);

        runsRepo.updateProgress(runId, globalStepNumber, collectedSignals.length);

        eventBus.emitRunEvent({
          type: 'step:acted',
          runId,
          timestamp: new Date().toISOString(),
          data: { step },
        });

        eventBus.emitRunEvent({
          type: 'run:progress',
          runId,
          timestamp: new Date().toISOString(),
          data: {
            currentStep: globalStepNumber,
            maxSteps: maxTotalSteps,
            status: 'running',
            message: `Step ${globalStepNumber}/${maxTotalSteps} (${scenario.title}): ${decision.thought}`,
          },
        });

        await page.waitForTimeout(300);
      }

      // Evaluate Scenario Verdict (passed, failed, or inconclusive based on signals & expect criteria)
      const lastStepScreenshot = storage.getStepScreenshotPath(runId, globalStepNumber);
      const evalResult = await evaluateScenarioVerdict(
        scenario,
        scenarioSignals,
        scenarioSteps,
        lastStepScreenshot,
        { page: page || undefined, network: networkRecorder.snapshot() }
      );

      scenariosRepo.updateStatus(scenario.id, evalResult.status, evalResult.verdict, evalResult.checks);
      sessionManager.setCurrentScenarioId(runId, null);

      eventBus.emitRunEvent({
        type: 'scenario:updated',
        runId,
        timestamp: new Date().toISOString(),
        data: { scenario: scenariosRepo.getById(scenario.id) },
      });
    }

    // 5. Wrap up & Report Generation
    const findings = await ReportBuilder.buildFindings(runId, collectedSignals, collectedSteps);
    if (!sessionManager.isCancelled(runId)) {
      regressionLedger.reconcileRun(runId, findings);
    }
    for (const f of findings) {
      eventBus.emitRunEvent({
        type: 'finding:created',
        runId,
        timestamp: new Date().toISOString(),
        data: { finding: f },
      });
    }

    // Generate Playwright regression spec, one test per executable scenario
    exportRegressionSpec(
      runId,
      run.url,
      collectedSteps,
      findings,
      run.viewport,
      scenariosRepo.listByRunId(runId)
    );

    // Stop tracing and save trace.zip
    const tracePath = storage.getTracePath(runId);
    await context.tracing.stop({ path: tracePath }).catch(() => {});

    // Mark run as completed or cancelled
    if (sessionManager.isCancelled(runId)) {
      runsRepo.updateStatus(runId, 'cancelled');
    } else {
      runsRepo.updateStatus(runId, 'completed');
    }
    const updatedRun = runsRepo.getById(runId)!;

    eventBus.emitRunEvent({
      type: 'run:completed',
      runId,
      timestamp: new Date().toISOString(),
      data: {
        run: updatedRun,
        totalSteps: collectedSteps.length,
        totalSignals: collectedSignals.length,
        totalFindings: findings.length,
      },
    });
  } catch (err: any) {
    console.error(`[AgentLoop] Fatal error during run ${runId}:`, err);
    runsRepo.updateStatus(runId, 'failed', err?.message || String(err));
    eventBus.emitRunEvent({
      type: 'run:failed',
      runId,
      timestamp: new Date().toISOString(),
      data: { runId, error: err?.message || String(err) },
    });
    throw err;
  } finally {
    sessionManager.unregister(runId);
    if (cdp) {
      await cdp.send('Page.stopScreencast').catch(() => {});
      await cdp.detach().catch(() => {});
    }
    streamManager.endStream(runId);
    const recordedVideo = page?.video();
    if (context) await context.close().catch(() => {});
    if (recordedVideo) {
      await recordedVideo.saveAs(storage.getVideoPath(runId)).catch(() => {});
    }
    if (browser) await browser.close().catch(() => {});
  }
}

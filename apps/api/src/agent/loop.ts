import type { AgentAction, AgentPhase, Scenario, Signal, Step } from '@gremlin/shared';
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
import { buildEvidenceExcelXml, generateEvidencePdf } from '../report/evidenceReport';
import { regressionLedger } from '../report/ledger';
import { exportRegressionSpec } from '../report/exportSpec';
import { executeAction } from './act';
import { buildPerMenuScenarios, crawlDiscoveredMenus, inspectLiveAppStructure, inspectPageFeaturesQuick } from './appAnalyzer';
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
import { detectLoginWall, ensureAuthenticated, isLoggedIn, performLogin, performLogout } from './auth';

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
    const userAgent = isMobile
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 GremlinMobileAgent/1.0'
      : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) GremlinAutonomousAgent/1.0';

    const attachScreencast = async (targetContext: BrowserContext, targetPage: Page): Promise<CDPSession | null> => {
      try {
        const session = await targetContext.newCDPSession(targetPage);
        await session.send('Page.startScreencast', {
          format: 'jpeg',
          quality: 75,
          maxWidth: viewportWidth,
          maxHeight: viewportHeight,
          everyNthFrame: 1,
        });
        session.on('Page.screencastFrame', async ({ data, sessionId }) => {
          streamManager.broadcastFrame(runId, data);
          await session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
        });
        return session;
      } catch (screencastErr) {
        console.warn('[AgentLoop] CDP Screencast failed to start:', screencastErr);
        return null;
      }
    };

    const detachScreencast = async (session: CDPSession | null) => {
      if (!session) return;
      await session.send('Page.stopScreencast').catch(() => {});
      await session.detach().catch(() => {});
    };

    // Helper to broadcast live 3-phase agent status to the frontend UI
    const emitPhase = (
      phase: AgentPhase,
      title: string,
      detail?: string,
      extra?: {
        phaseNumber?: 1 | 2 | 3;
        url?: string;
        menus?: string[];
        testMode?: 'negative' | 'positive' | 'mixed';
        recording?: boolean;
        featureIndex?: number;
        featureTotal?: number;
        featureName?: string;
      }
    ) => {
      eventBus.emitRunEvent({
        type: 'agent:phase',
        runId,
        timestamp: new Date().toISOString(),
        data: {
          phase,
          phaseNumber: extra?.phaseNumber,
          title,
          detail,
          url: extra?.url || page?.url(),
          menus: extra?.menus,
          testMode: extra?.testMode,
          recording: extra?.recording,
          featureIndex: extra?.featureIndex,
          featureTotal: extra?.featureTotal,
          featureName: extra?.featureName,
        },
      });
      eventBus.emitRunEvent({
        type: 'run:progress',
        runId,
        timestamp: new Date().toISOString(),
        data: {
          currentStep: collectedSteps.length,
          maxSteps: maxTotalSteps,
          status: 'running',
          message: detail ? `${title} — ${detail}` : title,
        },
      });
    };

    // =========================================================================
    // FASE 1: DISCOVERY & PLANNING (TANPA REKAMAN VIDEO)
    // 1. Login -> 2. Analisa & Deteksi Seluruh Fitur -> 3. Logout -> 4. AI Planning Fase 2
    // =========================================================================
    let baseAppUrl = run.url;
    let isAuthenticatedSession = false;
    let discoveryContext: BrowserContext | null = null;
    let discoveryCdp: CDPSession | null = null;

    // Capture upfront credentials & prompt before Phase 1 context closes
    const upfrontCreds = sessionManager.getCredentials(runId);
    const savedUserPrompt = sessionManager.getUserPrompt(runId);

    try {
      discoveryContext = await browser.newContext({
        viewport: { width: viewportWidth, height: viewportHeight },
        isMobile,
        hasTouch: isMobile,
        userAgent, // NO recordVideo in Phase 1!
      });
      const discoveryPage = await discoveryContext.newPage();
      sessionManager.register(runId, discoveryPage, discoveryContext, Boolean(run.autoApprove), upfrontCreds);
      if (savedUserPrompt) sessionManager.setUserPrompt(runId, savedUserPrompt);
      await injectVirtualCursor(discoveryPage);
      discoveryCdp = await attachScreencast(discoveryContext, discoveryPage);

      // 1.1 Login (Discovery, tanpa rekaman)
      if (upfrontCreds && upfrontCreds.username) {
        emitPhase(
          'phase1_login',
          'Fase 1.1: Login Discovery (Tanpa Rekaman)',
          `Masuk sebagai ${upfrontCreds.username} untuk memetakan seluruh fitur aplikasi...`,
          { phaseNumber: 1, url: run.url, recording: false }
        );
        console.log(`[AgentLoop] [Fase 1.1] 🔐 Discovery Login for '${upfrontCreds.username}' (no video recording)...`);
        const authRes = await ensureAuthenticated(discoveryPage, run.url, upfrontCreds, { runNegativeFirst: false });
        if (authRes.success) {
          isAuthenticatedSession = true;
          baseAppUrl = authRes.finalUrl || discoveryPage.url();
          console.log(`[AgentLoop] [Fase 1.1] ✅ Discovery login berhasil! Halaman aktif: ${baseAppUrl}`);
        } else {
          console.warn(`[AgentLoop] [Fase 1.1] ⚠️ Discovery login belum berhasil: ${authRes.message}`);
          await discoveryPage.goto(run.url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
          baseAppUrl = discoveryPage.url();
        }
      } else {
        emitPhase(
          'phase1_login',
          'Fase 1.1: Membuka Target (Tanpa Rekaman)',
          `Mengakses ${run.url} untuk analisa awal...`,
          { phaseNumber: 1, url: run.url, recording: false }
        );
        await discoveryPage.goto(run.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await discoveryPage.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
        baseAppUrl = discoveryPage.url();
        isAuthenticatedSession = await isLoggedIn(discoveryPage);
      }

      try {
        discoveredRoutes.add(new URL(baseAppUrl).pathname);
      } catch {}

      // 1.2 Analisa & Deteksi Seluruh Fitur yang Ada (+ Fast Multi-Page Crawl tanpa rekaman)
      emitPhase(
        'phase1_analyze',
        'Fase 1.2: Analisa & Deteksi Seluruh Fitur',
        `Memindai sidebar, navbar, tab, link internal, form, dan tombol aksi nyata pada ${baseAppUrl}...`,
        { phaseNumber: 1, url: baseAppUrl, recording: false }
      );
      console.log(`[AgentLoop] [Fase 1.2] 🔍 Analyzing live app features on ${baseAppUrl}...`);
      const appMap = await inspectLiveAppStructure(discoveryPage);
      console.log(
        `[AgentLoop] [Fase 1.2] ✅ Initial scan found ${appMap.menus.length} menu/link(s): ${appMap.menus.map((m) => m.label).join(', ') || 'Single View'}`
      );

      if (appMap.menus.length > 0) {
        await crawlDiscoveredMenus(discoveryPage, appMap, (menuLabel, idx, total, summary) => {
          emitPhase(
            'phase1_analyze',
            `Fase 1.2: Memindai Fitur [${idx}/${total}] — ${menuLabel}`,
            summary,
            {
              phaseNumber: 1,
              url: discoveryPage.url(),
              menus: appMap.menus.map((m) => m.label),
              recording: false,
            }
          );
          console.log(`[AgentLoop] [Fase 1.2] 🧭 Crawled [${idx}/${total}] "${menuLabel}": ${summary}`);
        });
      }

      // 1.3 Logout (Clean State sebelum Fase 2)
      if (isAuthenticatedSession || upfrontCreds) {
        emitPhase(
          'phase1_logout',
          'Fase 1.3: Logout (Reset Sesi)',
          'Keluar dari aplikasi agar Fase 2 dimulai dari kondisi bersih (Login -> Fitur -> Logout)...',
          {
            phaseNumber: 1,
            url: discoveryPage.url(),
            menus: appMap.menus.map((m) => m.label),
            recording: false,
          }
        );
        const logoutRes = await performLogout(discoveryPage);
        console.log(`[AgentLoop] [Fase 1.3] 🚪 ${logoutRes.message}`);
      }

      // Close Phase 1 Discovery context (no video saved)
      await detachScreencast(discoveryCdp);
      discoveryCdp = null;
      await discoveryContext.close().catch(() => {});
      discoveryContext = null;

      // 1.4 AI Mencerna Seluruh Path untuk Planning ke Fase 2 & Laporan
      emitPhase(
        'phase1_plan',
        'Fase 1.4: AI Mencerna Path & Menyusun Plan Fase 2',
        `Menganalisis ${appMap.menus.length} menu terdeteksi untuk membuat daftar skenario uji terisolasi...`,
        {
          phaseNumber: 1,
          url: baseAppUrl,
          menus: appMap.menus.map((m) => m.label),
          recording: false,
        }
      );

      try {
        const existingPending = scenariosRepo.listByRunId(runId).filter((s) => s.status === 'pending');
        if (existingPending.length > 0) {
          for (const stale of existingPending) {
            scenariosRepo.delete(stale.id);
            eventBus.emitRunEvent({
              type: 'scenario:deleted',
              runId,
              timestamp: new Date().toISOString(),
              data: { scenarioId: stale.id },
            });
          }
        }

        const { testPlan, scenarios: plannedMenuScenarios, discoveredMenuLabels } = await buildPerMenuScenarios({
          runId,
          appMap,
          userPrompt: savedUserPrompt,
          authenticated: Boolean(upfrontCreds || isAuthenticatedSession),
          viewport: run.viewport,
          personaId: run.personaId,
          startIdx: 0,
        });

        const savedMenuScenarios = scenariosRepo.bulkCreate(plannedMenuScenarios);
        for (const sc of savedMenuScenarios) {
          eventBus.emitRunEvent({
            type: 'scenario:created',
            runId,
            timestamp: new Date().toISOString(),
            data: { scenario: sc },
          });
        }

        testPlan.scenarios = savedMenuScenarios;
        testPlan.phases = [
          'Fase 1: Discovery (Login -> Analisa Fitur -> Logout -> AI Planning, Tanpa Rekaman)',
          `Fase 2: Eksekusi Terekam (${savedMenuScenarios.length} fitur: Login -> Test Fitur -> Logout)`,
          'Fase 3: Export Laporan (Excel, PDF, Video)',
        ];
        runsRepo.updateTestPlan(runId, testPlan);

        const menuPreview =
          discoveredMenuLabels.length > 0
            ? `Ditemukan ${discoveredMenuLabels.length} menu (${discoveredMenuLabels.slice(0, 6).join(', ')})`
            : `Halaman (${appMap.title || appMap.pathname}) dipetakan`;

        emitPhase(
          'phase1_plan',
          'Fase 1 Selesai — Plan Fase 2 Siap',
          `${menuPreview}. Disusun ${savedMenuScenarios.length} fitur untuk diuji dengan siklus Login -> Fitur -> Logout.`,
          { phaseNumber: 1, url: baseAppUrl, menus: discoveredMenuLabels, recording: false }
        );

        eventBus.emitRunEvent({
          type: 'test_plan:ready',
          runId,
          timestamp: new Date().toISOString(),
          data: { testPlan, scenarios: savedMenuScenarios },
        });
      } catch (planErr) {
        console.warn('[AgentLoop] [Fase 1.4] AI Menu Planning error:', planErr);
      }
    } catch (err: any) {
      console.warn('[AgentLoop] Phase 1 Discovery failed:', err?.message || err);
      await detachScreencast(discoveryCdp).catch(() => {});
      if (discoveryContext) await discoveryContext.close().catch(() => {});
    }

    // Optional User Review / Approval Gate before starting Phase 2 Recording
    if (!run.autoApprove) {
      runsRepo.updateStatus(runId, 'planning');
      eventBus.emitRunEvent({
        type: 'run:planning',
        runId,
        timestamp: new Date().toISOString(),
        data: { runId, message: 'Menunggu persetujuan rencana Fase 2 dari QA Engineer...' },
      });
      await sessionManager.waitForApproval(runId);
    }

    if (sessionManager.isCancelled(runId)) {
      console.log(`[AgentLoop] Run ${runId} was cancelled before Phase 2.`);
      return;
    }

    // =========================================================================
    // FASE 2: EKSEKUSI TERISOLASI & TEREKAM (RECORDING ACTIVE!)
    // Looping: Login -> Uji Fitur -> Logout -> Rekap
    // =========================================================================
    context = await browser.newContext({
      viewport: { width: viewportWidth, height: viewportHeight },
      isMobile,
      hasTouch: isMobile,
      recordVideo: {
        dir: storage.getVideoDir(runId),
        size: { width: viewportWidth, height: viewportHeight },
      },
      userAgent,
    });

    page = await context.newPage();

    const networkRecorder = new NetworkRecorder();
    networkRecorder.attach(page);

    sessionManager.register(runId, page, context, true, upfrontCreds);
    if (savedUserPrompt) sessionManager.setUserPrompt(runId, savedUserPrompt);

    await injectVirtualCursor(page);
    cdp = await attachScreencast(context, page);

    // Initialize Detectors for Phase 2 Recorded Execution
    const consoleDetector = new ConsoleDetector(runId);
    const networkDetector = new NetworkDetector(runId);
    const deadClickDetector = new DeadClickDetector(runId);
    const stuckDetector = new StuckDetector(runId);

    consoleDetector.attach(page);
    networkDetector.attach(page);

    await context.tracing.start({ screenshots: true, snapshots: true }).catch(() => {});

    // Reset execution start time at the beginning of Phase 2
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
    let autoSubDiscoveriesCreated = 0;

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
      const scenarioNeedsAuth = scenario.authMode === 'requires' || scenario.needsAuth || Boolean(upfrontCreds);
      const scenarioIsNegativeLogin = scenario.authMode === 'tests_login';

      // Fase 2.1: LOGIN (Wajib Login bersih di awal setiap fitur dalam loop terekam)
      if (scenarioNeedsAuth && !scenarioIsNegativeLogin) {
        const credsNow = sessionManager.getCredentials(runId) || upfrontCreds;
        if (credsNow && credsNow.username) {
          emitPhase(
            'phase2_login',
            `Fase 2.1 [REC]: Login — Fitur ${scenarioIndex}/${allScenarios.length}`,
            `Masuk sebagai ${credsNow.username} sebelum menguji "${scenario.title}"...`,
            {
              phaseNumber: 2,
              url: run.url,
              recording: true,
              featureIndex: scenarioIndex,
              featureTotal: allScenarios.length,
              featureName: scenario.title,
            }
          );
          console.log(`[AgentLoop] [Fase 2.1] 🔐 [REC] Login for feature ${scenarioIndex}/${allScenarios.length}: '${scenario.title}'...`);
          const authRes = await ensureAuthenticated(page, run.url, credsNow, { runNegativeFirst: false });
          if (authRes.success) {
            await sessionManager.saveStorageState(runId);
            baseAppUrl = authRes.finalUrl || page.url();
            await injectVirtualCursor(page);
            recentUrls.push(page.url());
          } else {
            console.warn(`[AgentLoop] [Fase 2.1] ⚠️ Login failed for '${scenario.title}': ${authRes.message}`);
            scenariosRepo.updateStatus(
              scenario.id,
              'blocked',
              `Gagal login sebelum menguji fitur: ${authRes.message}`
            );
            eventBus.emitRunEvent({
              type: 'scenario:updated',
              runId,
              timestamp: new Date().toISOString(),
              data: { scenario: scenariosRepo.getById(scenario.id) },
            });
            continue;
          }
        } else {
          await page.goto(baseAppUrl, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
          await injectVirtualCursor(page);
        }
      } else {
        await page.goto(baseAppUrl, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
        await injectVirtualCursor(page);
      }

      // Reset the per-scenario network ledger right before feature testing
      networkRecorder.reset();

      // Activate scenario
      scenariosRepo.updateStatus(scenario.id, 'running');
      sessionManager.setCurrentScenarioId(runId, scenario.id);

      // Navigate directly to the feature's URL if specified in scenario.goal
      const goalPathMatch = scenario.goal.match(/URL\s+["'](\/[^"'\s]+)["']/i);
      if (goalPathMatch?.[1]) {
        try {
          const targetMenuUrl = new URL(goalPathMatch[1], baseAppUrl).toString();
          if (page.url() !== targetMenuUrl) {
            await page.goto(targetMenuUrl, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
            await page.waitForLoadState('networkidle', { timeout: 3500 }).catch(() => {});
            await injectVirtualCursor(page);
            recentUrls.push(page.url());
            discoveredRoutes.add(new URL(page.url()).pathname);
          }
        } catch {}
      }

      // Quick per-page feature analysis right as we enter the feature
      const quickPageFeatures = await inspectPageFeaturesQuick(page);
      const scenarioTestMode: 'negative_then_positive' | 'positive_only' = quickPageFeatures.hasFormOrCreateAction
        ? 'negative_then_positive'
        : 'positive_only';

      // Fase 2.2: UJI FITUR (Terekam)
      emitPhase(
        'phase2_test',
        `Fase 2.2 [REC]: Uji Fitur ${scenarioIndex}/${allScenarios.length} — ${scenario.title}`,
        quickPageFeatures.summaryText,
        {
          phaseNumber: 2,
          url: page.url(),
          testMode: quickPageFeatures.hasFormOrCreateAction ? 'mixed' : 'positive',
          recording: true,
          featureIndex: scenarioIndex,
          featureTotal: allScenarios.length,
          featureName: scenario.title,
        }
      );

      eventBus.emitRunEvent({
        type: 'scenario:updated',
        runId,
        timestamp: new Date().toISOString(),
        data: { scenario: scenariosRepo.getById(scenario.id) },
      });

      const scenarioSignals: Signal[] = [];
      const scenarioSteps: Step[] = [];
      const scenarioMaxSteps = Math.min(scenario.maxSteps || 8, maxTotalSteps - globalStepNumber);
      let lastObservedUrl = '';
      let activePageFeatureSummary = quickPageFeatures.summaryText;
      let activeTestMode: 'negative_then_positive' | 'positive_only' = scenarioTestMode;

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

        // Dynamic Sub-Route Discovery: When navigating into a deeper sub-page inside a menu,
        // quickly analyze its features and notify the user in the UI
        try {
          const currentPath = new URL(obs.url).pathname;
          const isAuthPath = /\/(login|signin|logout|signout|auth|register)\b/i.test(currentPath);
          if (currentPath !== '/' && !isAuthPath && !discoveredRoutes.has(currentPath)) {
            discoveredRoutes.add(currentPath);
            const subFeatures = await inspectPageFeaturesQuick(page);
            activePageFeatureSummary = subFeatures.summaryText;
            activeTestMode = subFeatures.hasFormOrCreateAction ? 'negative_then_positive' : 'positive_only';

            const shouldAutoEnable = autoSubDiscoveriesCreated < 2;
            if (shouldAutoEnable) autoSubDiscoveriesCreated++;

            const existingCount = scenariosRepo.listByRunId(runId).length;
            const dynamicScenario = scenariosRepo.create({
              id: crypto.randomUUID(),
              runId,
              idx: existingCount,
              title: `[Sub-Fitur: ${currentPath}] ${subFeatures.hasFormOrCreateAction ? 'Uji Form (Negative + Positive)' : 'Verifikasi Sub-Halaman'}`,
              goal: subFeatures.hasFormOrCreateAction
                ? `Navigasi ke URL "${currentPath}". Jalankan 1x [Negative] validasi form lalu 1x [Positive] alur utama pada sub-halaman ini (${subFeatures.summaryText}).`
                : `Navigasi ke URL "${currentPath}". Jalankan [Positive] verifikasi seluruh konten, tab, dan interaksi pada sub-halaman ini tanpa error 404/500.`,
              personaId: run.personaId,
              viewport: run.viewport,
              needsAuth: isAuthenticatedSession,
              authMode: isAuthenticatedSession ? 'requires' : 'none',
              risk: 'low',
              maxSteps: 5,
              expect: ['Sub-halaman terbuka dan berfungsi tanpa HTTP 500', 'Tidak ada console error'],
              source: 'ai',
              enabled: shouldAutoEnable,
              status: 'pending',
              createdAt: new Date().toISOString(),
            });

            emitPhase(
              'sub_discovery',
              `Sub-Discovery: ${currentPath}`,
              `Menemukan halaman baru (${subFeatures.summaryText}) — ${shouldAutoEnable ? 'ditambahkan ke antrean uji.' : 'tercatat di daftar skenario.'}`,
              { url: obs.url, testMode: subFeatures.hasFormOrCreateAction ? 'mixed' : 'positive' }
            );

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
        const shouldUseVision =
          sStep === 1 ||
          obs.url !== lastObservedUrl ||
          /visual|responsive|layout|contrast|overlap|ui/i.test(scenario.goal);
        lastObservedUrl = obs.url;

        const decision = await decideNextAction({
          url: obs.url,
          title: obs.title,
          personaId: scenario.personaId || run.personaId,
          stepNumber: sStep,
          maxSteps: scenarioMaxSteps,
          screenshotPath: obs.screenshotPath,
          useVision: shouldUseVision,
          authenticatedUsername: sessionManager.getCredentials(runId)?.username,
          pageFeatureHint: activePageFeatureSummary,
          testMode: activeTestMode,
          scenarioGoal: scenario.goal,
          scenarioExpect: scenario.expect,
          userGuidance: humanGuidance.instruction || undefined,
          interactiveElements: obs.interactiveElements,
          recentActions,
          recentSignals: collectedSignals,
        });

        const batchActions = (
          decision.actions && decision.actions.length > 0 ? decision.actions : [decision.action]
        ).slice(0, 5);

        let scenarioDone = false;
        for (let bIdx = 0; bIdx < batchActions.length; bIdx++) {
          const currentAction = batchActions[bIdx];
          if (!currentAction) {
            scenarioDone = true;
            break;
          }

          if (bIdx > 0) {
            if (sStep >= scenarioMaxSteps || globalStepNumber >= maxTotalSteps || sessionManager.isCancelled(runId)) {
              break;
            }
            sStep++;
            globalStepNumber++;

            const batchGuardrail = Guardrails.evaluate({
              currentStep: globalStepNumber,
              maxSteps: maxTotalSteps,
              startTime: executionStartTime,
              timeoutMs,
              recentActions,
              recentUrls,
            });
            if (batchGuardrail.shouldStop) {
              console.log(`[AgentLoop] Guardrail stopped scenario: ${batchGuardrail.reason}`);
              scenarioDone = true;
              break;
            }

            consoleDetector.setStep(globalStepNumber);
            networkDetector.setStep(globalStepNumber);
            deadClickDetector.setStep(globalStepNumber);
            stuckDetector.setStep(globalStepNumber);
          }

          // C. Check finish condition for this scenario
          if (currentAction.type === 'finish') {
            const finishStep = stepsRepo.create({
              id: crypto.randomUUID(),
              runId,
              scenarioId: scenario.id,
              stepNumber: globalStepNumber,
              action: currentAction,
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
            scenarioDone = true;
            break;
          }

          // D. Act
          recentActions.push(currentAction);

          let preClickSnapshot = null;
          const isClick = currentAction.type === 'click' || currentAction.type === 'double_click';
          if (isClick) {
            preClickSnapshot = await deadClickDetector.capturePreClick(page);
          }

          const actionResult = await executeAction(page, currentAction);

          // Capture screenshot for batched follow-up steps so Time-Travel inspection stays complete
          if (bIdx > 0) {
            try {
              await page.screenshot({ path: storage.getStepScreenshotPath(runId, globalStepNumber) });
            } catch {}
          }

          // Post-action dead click evaluation
          if (isClick && preClickSnapshot && 'selector' in currentAction) {
            const deadSig = await deadClickDetector.evaluatePostClick(
              page,
              preClickSnapshot,
              currentAction.selector,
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
              message: `Action '${currentAction.type}' failed: ${actionResult.error}`,
              data: { action: currentAction, error: actionResult.error },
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

          // E. Persist Step bound to scenarioId (skip cleanly if run was deleted or cancelled mid-step)
          if (sessionManager.isCancelled(runId)) {
            scenarioDone = true;
            break;
          }
          const step = stepsRepo.create({
            id: crypto.randomUUID(),
            runId,
            scenarioId: scenario.id,
            stepNumber: globalStepNumber,
            action: currentAction,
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

          // Break batch early if URL navigated or action failed so we re-observe the new state
          if (!actionResult.success || page.url() !== obs.url) {
            break;
          }

          if (bIdx < batchActions.length - 1) {
            await page.waitForTimeout(150);
          }
        }

        if (scenarioDone) {
          break;
        }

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

      // Fase 2.3: LOGOUT setelah setiap fitur selesai diuji (siklus terisolasi: Login -> Fitur -> Logout)
      if (!sessionManager.isCancelled(runId) && (upfrontCreds || (await isLoggedIn(page)))) {
        emitPhase(
          'phase2_logout',
          `Fase 2.3 [REC]: Logout — Selesai Fitur ${scenarioIndex}/${allScenarios.length}`,
          `Keluar dari sesi setelah menguji "${scenario.title}" sebelum lanjut ke fitur berikutnya...`,
          {
            phaseNumber: 2,
            url: page.url(),
            recording: true,
            featureIndex: scenarioIndex,
            featureTotal: allScenarios.length,
            featureName: scenario.title,
          }
        );
        const logoutAfter = await performLogout(page);
        console.log(`[AgentLoop] [Fase 2.3] 🚪 [REC] Logout after '${scenario.title}': ${logoutAfter.message}`);
      }
    }

    // Fase 2.4: REKAP Hasil Eksekusi & Finalisasi Rekaman Video Fase 2
    emitPhase(
      'phase2_recap',
      'Fase 2.4: Rekap Hasil & Finalisasi Video',
      `Merekap ${collectedSteps.length} langkah aksi, ${collectedSignals.length} sinyal detektor, dan menyimpan rekaman video Fase 2...`,
      { phaseNumber: 2, recording: false }
    );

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

    const finalScenarios = scenariosRepo.listByRunId(runId);

    // Generate Playwright regression spec, one test per executable scenario
    exportRegressionSpec(
      runId,
      run.url,
      collectedSteps,
      findings,
      run.viewport,
      finalScenarios
    );

    // Stop tracing and close Phase 2 recorded context NOW so video.webm is finalized before Phase 3
    const tracePath = storage.getTracePath(runId);
    await context.tracing.stop({ path: tracePath }).catch(() => {});

    await detachScreencast(cdp);
    cdp = null;
    const recordedVideo = page?.video();
    await context.close().catch(() => {});
    context = null;
    page = null;
    if (recordedVideo) {
      await recordedVideo.saveAs(storage.getVideoPath(runId)).catch(() => {});
    }

    // Mark run status before exporting final reports
    if (sessionManager.isCancelled(runId)) {
      runsRepo.updateStatus(runId, 'cancelled');
    } else {
      runsRepo.updateStatus(runId, 'completed');
    }
    const updatedRun = runsRepo.getById(runId);

    // =========================================================================
    // FASE 3: EXPORT LAPORAN LENGKAP (EXCEL, PDF, VIDEO)
    // =========================================================================
    if (updatedRun && !sessionManager.isCancelled(runId)) {
      emitPhase(
        'phase3_report',
        'Fase 3: Membuat Laporan Excel, PDF & Video',
        'Menghasilkan file laporan Excel (.xls), dokumen PDF (.pdf), dan memverifikasi bukti Video (.webm)...',
        { phaseNumber: 3, recording: false }
      );

      try {
        const excelXml = buildEvidenceExcelXml(updatedRun, finalScenarios, findings, collectedSteps);
        storage.saveExcelReport(runId, excelXml);
        console.log(`[AgentLoop] [Fase 3] 📊 Excel report generated: ${storage.getExcelReportPath(runId)}`);
      } catch (excelErr) {
        console.warn('[AgentLoop] [Fase 3] Excel generation failed:', excelErr);
      }

      try {
        await generateEvidencePdf(
          updatedRun,
          finalScenarios,
          findings,
          collectedSteps,
          storage.getPdfReportPath(runId),
          browser
        );
        console.log(`[AgentLoop] [Fase 3] 📄 PDF report generated: ${storage.getPdfReportPath(runId)}`);
      } catch (pdfErr) {
        console.warn('[AgentLoop] [Fase 3] PDF generation failed:', pdfErr);
      }
    }

    if (updatedRun) {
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
    }
  } catch (err: any) {
    console.error(`[AgentLoop] Fatal error during run ${runId}:`, err);
    if (runsRepo.getById(runId)) {
      runsRepo.updateStatus(runId, 'failed', err?.message || String(err));
      eventBus.emitRunEvent({
        type: 'run:failed',
        runId,
        timestamp: new Date().toISOString(),
        data: { runId, error: err?.message || String(err) },
      });
    }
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

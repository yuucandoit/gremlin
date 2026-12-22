import type { CreateRunRequest, Scenario } from '@gremlin/shared';
import { Elysia, t } from 'elysia';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findingsRepo } from '../db/repo/findings';
import { runsRepo } from '../db/repo/runs';
import { scenariosRepo } from '../db/repo/scenarios';
import { signalsRepo } from '../db/repo/signals';
import { stepsRepo } from '../db/repo/steps';
import { eventBus } from '../lib/events';
import { runQueue } from '../lib/queue';
import { storage } from '../lib/storage';
import { streamManager } from '../lib/stream';
import { sessionManager } from '../lib/session';
import { manualSessionManager } from '../manual/session';
import { parseScenarioFromPrompt } from '../agent/recon';
import { extractCredentialsFromText, redactCredentialsFromText } from '../agent/auth';
import { regressionLedger } from '../report/ledger';
import { requireAuth } from '../middleware/requireAuth';

export const runsRoutes = new Elysia({ prefix: '/runs' })
  // List all runs
  .get('/', () => {
    return runsRepo.list();
  })

  // Delete all runs from history
  .delete('/', ({ headers, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const count = runsRepo.clearAll();
    storage.clearAllRunsDir();
    return { success: true, count, message: `Cleared ${count} run(s) from history.` };
  })

  // Create a new run
  .post(
    '/',
    async ({ headers, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const { url, personaId, maxSteps, timeoutMs, viewport, autoApprove } = body as CreateRunRequest;

      if (!url) {
        set.status = 400;
        return { error: 'Target URL is required' };
      }

      const id = crypto.randomUUID();
      const predefined = (body as any).predefinedScenarios;
      const effectiveMaxSteps = maxSteps || 20;
      const scenarioCount = Array.isArray(predefined) ? predefined.filter((s: any) => s.enabled !== false).length : 1;
      const effectiveTimeoutMs =
        timeoutMs || Math.max(180000, Math.min(600000, Math.max(effectiveMaxSteps, scenarioCount * 6) * 12000));

      const run = runsRepo.create({
        id,
        url,
        mode: 'auto',
        personaId: personaId || 'gremlin',
        maxSteps: effectiveMaxSteps,
        timeoutMs: effectiveTimeoutMs,
        viewport: viewport || 'desktop',
        autoApprove: autoApprove ?? false,
      });

      const rawUserPrompt = typeof (body as any).prompt === 'string' ? (body as any).prompt : '';
      if (rawUserPrompt.trim()) {
        sessionManager.setUserPrompt(id, redactCredentialsFromText(rawUserPrompt));
      }

      if ((body as any).auth?.username) {
        sessionManager.setCredentials(id, {
          username: (body as any).auth.username,
          password: (body as any).auth.password || '',
          loginUrl: (body as any).auth.loginUrl,
        });
      } else {
        // 1. Auto-detect credentials written directly inside prompt or predefined scenarios
        const rawPromptText = [
          (body as any).prompt || '',
          ...((body as any).predefinedScenarios || []).map((s: any) => `${s.title || ''} ${s.goal || ''}`),
        ].join(' ');
        const extracted = extractCredentialsFromText(rawPromptText);
        if (extracted) {
          sessionManager.setCredentials(id, extracted);
        } else if (process.env.TEST_AUTH_USERNAME && process.env.TEST_AUTH_PASSWORD) {
          // 2. Fallback to default test login credentials configured in .env
          sessionManager.setCredentials(id, {
            username: process.env.TEST_AUTH_USERNAME,
            password: process.env.TEST_AUTH_PASSWORD,
            loginUrl: process.env.TEST_AUTH_LOGIN_URL || undefined,
          });
        }
      }

      // Seed predefined scenarios from One-Prompt Mode if provided
      if (Array.isArray(predefined) && predefined.length > 0) {
        predefined
          .filter((item: any) => item.enabled !== false)
          .forEach((item: any, idx: number) => {
            const rawGoal = item.goal || item.title || 'Execute generated task';
            const stepPlanText =
              Array.isArray(item.stepByStep) && item.stepByStep.length > 0
                ? `\n\nLangkah Step-by-Step:\n${item.stepByStep
                    .map((s: string, i: number) => `${i + 1}. ${s}`)
                    .join('\n')}`
                : '';
            scenariosRepo.create({
              id: crypto.randomUUID(),
              runId: id,
              idx,
              title: redactCredentialsFromText(item.title || `Task #${idx + 1}`),
              goal: redactCredentialsFromText(`${rawGoal}${stepPlanText}`),
              personaId: item.personaId || personaId || 'gremlin',
              viewport: item.viewport || viewport || 'desktop',
              needsAuth: Boolean(item.needsAuth),
              authMode: item.needsAuth ? 'requires' : 'none',
              risk: item.risk || 'low',
              maxSteps: item.maxSteps || 8,
              expect: Array.isArray(item.expect) ? item.expect : [],
              source: 'user',
              enabled: true,
              status: 'pending',
              createdAt: new Date().toISOString(),
            });
          });
      }

      // Enqueue the run for background execution
      runQueue.enqueue(id);

      set.status = 201;
      return run;
    },
    {
      body: t.Object({
        url: t.String(),
        prompt: t.Optional(t.String()),
        personaId: t.Optional(t.String()),
        maxSteps: t.Optional(t.Number()),
        timeoutMs: t.Optional(t.Number()),
        chaosMode: t.Optional(t.Boolean()),
        autoApprove: t.Optional(t.Boolean()),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('mobile')])),
        auth: t.Optional(
          t.Object({
            username: t.String(),
            password: t.Optional(t.String()),
            loginUrl: t.Optional(t.String()),
          })
        ),
        predefinedScenarios: t.Optional(t.Array(t.Any())),
      }),
    }
  )

  // Get run detail with steps, findings, and scenarios
  .get('/:id', ({ params: { id }, set }) => {
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }

    const steps = stepsRepo.listByRunId(id);
    const signals = signalsRepo.listByRunId(id);
    const findings = findingsRepo.listByRunId(id);
    const scenarios = scenariosRepo.listByRunId(id);
    const coverage = scenariosRepo.getCoverage(id);

    return {
      run,
      steps,
      signals,
      findings,
      scenarios,
      coverage,
      regression: regressionLedger.getRunDiff(id),
    };
  })

  // Delete a specific run and its artifacts
  .delete('/:id', ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }

    if (run.status === 'running' || run.status === 'queued' || run.status === 'paused') {
      sessionManager.cancel(id);
    }
    sessionManager.unregister(id);
    if (run.mode === 'manual') {
      manualSessionManager.close(id).catch(() => {});
    }

    const deleted = runsRepo.delete(id);
    storage.deleteRunDir(id);

    return { success: deleted, message: 'Run and associated artifacts deleted successfully' };
  })

  // Cancel an active run
  .post('/:id/cancel', ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }

    sessionManager.cancel(id);
    if (run.mode === 'manual') {
      manualSessionManager.close(id).catch(() => {});
    }
    return { success: true, message: 'Run cancelled' };
  })

  // Pause active run (Gremlin Playground Mode)
  .post('/:id/pause', ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const success = sessionManager.pause(id);
    if (!success) {
      set.status = 400;
      return { error: 'Unable to pause run (not active or already paused)' };
    }
    return { success: true, status: 'paused', message: 'Gremlin Playground active. Manual takeover enabled.' };
  })

  // Resume paused run
  .post('/:id/resume', ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const success = sessionManager.resume(id);
    if (!success) {
      set.status = 400;
      return { error: 'Unable to resume run (not paused)' };
    }
    return { success: true, status: 'running', message: 'Autonomous agent resumed.' };
  })

  // Approve planning phase to trigger scenario execution
  .post('/:id/approve', ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const success = sessionManager.approve(id);
    if (!success) {
      set.status = 400;
      return { error: 'Unable to approve run (not in active planning mode)' };
    }
    return { success: true, message: 'Test plan approved. Executing scenarios.' };
  })

  // Auto-fill and submit login credentials
  .post(
    '/:id/auth-login',
    async ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const { emailOrUsername, password, submitSelector } = body as {
        emailOrUsername: string;
        password: string;
        submitSelector?: string;
      };

      if (!emailOrUsername || !password) {
        set.status = 400;
        return { error: 'Email/Username dan Password diperlukan' };
      }

      try {
        const result = await sessionManager.submitAuthCredentials(id, emailOrUsername, password, submitSelector);
        if (!result.success) {
          set.status = 401;
        }
        return result;
      } catch (err: any) {
        set.status = 500;
        return { error: err?.message || String(err) };
      }
    },
    {
      body: t.Object({
        emailOrUsername: t.String(),
        password: t.String(),
        submitSelector: t.Optional(t.String()),
      }),
    }
  )

  // Dismiss auth prompt to continue testing unauthenticated
  .post('/:id/auth-dismiss', ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    sessionManager.dismissAuth(id);
    return { success: true, message: 'Auth prompt dismissed' };
  })

  // Check auth status
  .get('/:id/auth-status', async ({ params: { id } }) => {
    const hasAuth = await sessionManager.hasAuth(id);
    const session = sessionManager.getSession(id);
    return {
      hasAuth,
      authRequired: session?.authRequired ?? false,
      authInfo: session?.authInfo ?? null,
    };
  })

  // List scenarios and coverage
  .get('/:id/scenarios', ({ params: { id }, set }) => {
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }
    const scenarios = scenariosRepo.listByRunId(id);
    const coverage = scenariosRepo.getCoverage(id);
    return { scenarios, coverage };
  })

  // Add custom scenario (via prompt or structured payload)
  .post(
    '/:id/scenarios',
    async ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const run = runsRepo.getById(id);
      if (!run) {
        set.status = 404;
        return { error: 'Run not found' };
      }

      const existing = scenariosRepo.listByRunId(id);
      let scenario: Scenario;

      if ((body as any).prompt) {
        scenario = await parseScenarioFromPrompt((body as any).prompt, id, existing.length);
      } else {
        const b = body as any;
        scenario = scenariosRepo.create({
          id: crypto.randomUUID(),
          runId: id,
          idx: existing.length,
          title: b.title || 'Custom Test Scenario',
          goal: b.goal || b.title || 'Execute targeted test action',
          personaId: b.personaId || 'gremlin',
          viewport: b.viewport || 'desktop',
          needsAuth: Boolean(b.needsAuth),
          risk: b.risk || 'low',
          maxSteps: b.maxSteps || 8,
          expect: Array.isArray(b.expect) && b.expect.length > 0 ? b.expect : ['Tidak terjadi crash', 'Halaman stabil'],
          source: (b.source as any) || 'user',
          enabled: b.enabled !== undefined ? Boolean(b.enabled) : b.risk !== 'high',
          status: 'pending',
          verdict: null,
          createdAt: new Date().toISOString(),
        });
      }

      eventBus.emitRunEvent({
        type: 'scenario:created',
        runId: id,
        timestamp: new Date().toISOString(),
        data: { scenario },
      });

      set.status = 201;
      return scenario;
    },
    {
      body: t.Object({
        prompt: t.Optional(t.String()),
        title: t.Optional(t.String()),
        goal: t.Optional(t.String()),
        personaId: t.Optional(t.String()),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('mobile')])),
        needsAuth: t.Optional(t.Boolean()),
        risk: t.Optional(t.Union([t.Literal('low'), t.Literal('medium'), t.Literal('high')])),
        maxSteps: t.Optional(t.Number()),
        expect: t.Optional(t.Array(t.String())),
        enabled: t.Optional(t.Boolean()),
        source: t.Optional(t.String()),
      }),
    }
  )

  // Update scenario (edit, enable/disable)
  .put(
    '/:id/scenarios/:scenarioId',
    ({ headers, params: { id, scenarioId }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const updated = scenariosRepo.update(scenarioId, body as any);
      if (!updated) {
        set.status = 404;
        return { error: 'Scenario not found' };
      }

      eventBus.emitRunEvent({
        type: 'scenario:updated',
        runId: id,
        timestamp: new Date().toISOString(),
        data: { scenario: updated },
      });

      return updated;
    },
    {
      body: t.Object({
        title: t.Optional(t.String()),
        goal: t.Optional(t.String()),
        personaId: t.Optional(t.String()),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('mobile')])),
        needsAuth: t.Optional(t.Boolean()),
        risk: t.Optional(t.Union([t.Literal('low'), t.Literal('medium'), t.Literal('high')])),
        maxSteps: t.Optional(t.Number()),
        expect: t.Optional(t.Array(t.String())),
        enabled: t.Optional(t.Boolean()),
        status: t.Optional(t.String()),
        verdict: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    }
  )

  // Delete scenario
  .delete('/:id/scenarios/:scenarioId', ({ headers, params: { id, scenarioId }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const deleted = scenariosRepo.delete(scenarioId);
    if (!deleted) {
      set.status = 404;
      return { error: 'Scenario not found' };
    }

    eventBus.emitRunEvent({
      type: 'scenario:deleted',
      runId: id,
      timestamp: new Date().toISOString(),
      data: { scenarioId },
    });

    return { success: true, message: 'Scenario deleted' };
  })

  // Reorder scenarios
  .post(
    '/:id/scenarios/reorder',
    ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const { scenarioIds } = body as { scenarioIds: string[] };
      const updated = scenariosRepo.reorder(id, scenarioIds);
      return { success: true, scenarios: updated };
    },
    {
      body: t.Object({
        scenarioIds: t.Array(t.String()),
      }),
    }
  )

  // Manual interactive input in Playground
  .post(
    '/:id/input',
    async ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      try {
        const step = await sessionManager.sendInput(id, body as any);
        return { success: true, step };
      } catch (err: any) {
        set.status = 400;
        return { error: err?.message || String(err) };
      }
    },
    {
      body: t.Object({
        type: t.Union([
          t.Literal('click'),
          t.Literal('double_click'),
          t.Literal('type'),
          t.Literal('press_key'),
          t.Literal('scroll'),
        ]),
        x: t.Optional(t.Number()),
        y: t.Optional(t.Number()),
        selector: t.Optional(t.String()),
        text: t.Optional(t.String()),
        key: t.Optional(t.String()),
        deltaX: t.Optional(t.Number()),
        deltaY: t.Optional(t.Number()),
      }),
    }
  )

  // Inspect element under coordinate
  .post(
    '/:id/inspect',
    async ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const { x, y } = body as { x: number; y: number };
      const result = await sessionManager.inspectAt(id, x, y);
      if (!result) {
        set.status = 404;
        return { error: 'No element detected at coordinates' };
      }
      return result;
    },
    {
      body: t.Object({
        x: t.Number(),
        y: t.Number(),
      }),
    }
  )

  // Submit steering guidance prompt
  .post(
    '/:id/instruct',
    ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const { instruction, targetSelector } = body as { instruction: string; targetSelector?: string };
      sessionManager.setGuidance(id, instruction, targetSelector);
      return { success: true, message: 'Steering instruction received by Gremlin AI' };
    },
    {
      body: t.Object({
        instruction: t.String(),
        targetSelector: t.Optional(t.String()),
      }),
    }
  )

  // Live MJPEG Chromium stream
  .get('/:id/stream', ({ params: { id }, set }) => {
    set.headers['Content-Type'] = 'multipart/x-mixed-replace; boundary=--frame';
    set.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    set.headers['Connection'] = 'keep-alive';
    set.headers['Pragma'] = 'no-cache';
    set.headers['Access-Control-Allow-Origin'] = '*';

    let cleanup: (() => void) | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        cleanup = streamManager.registerClient(id, controller);
      },
      cancel() {
        if (cleanup) cleanup();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'multipart/x-mixed-replace; boundary=--frame',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Connection': 'keep-alive',
        'Pragma': 'no-cache',
      },
    });
  })

  // Single latest snapshot frame or fallback screenshot
  .get('/:id/stream/frame', ({ params: { id }, set }) => {
    const frame = streamManager.getLatestFrame(id);
    if (frame) {
      set.headers['Content-Type'] = 'image/jpeg';
      set.headers['Cache-Control'] = 'no-cache';
      return new Response(frame);
    }

    // Fallback to the latest step screenshot if exists
    const steps = stepsRepo.listByRunId(id);
    const lastStep = [...steps].reverse().find((s) => s.screenshotPath);
    if (lastStep?.screenshotPath) {
      const filePath = join(storage.getRunDir(id), lastStep.screenshotPath);
      if (existsSync(filePath)) {
        set.headers['Content-Type'] = 'image/png';
        return Bun.file(filePath);
      }
    }

    // Return high-tech loading SVG placeholder while Chromium finishes navigation
    const placeholderSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800" fill="#090d16">
      <rect width="1280" height="800" fill="#0b1120"/>
      <circle cx="640" cy="350" r="48" fill="#1e293b" stroke="#334155" stroke-width="2"/>
      <text x="640" y="362" font-family="-apple-system, sans-serif" font-size="36" text-anchor="middle" fill="#38bdf8"></text>
      <text x="640" y="440" font-family="-apple-system, sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="#f8fafc">Menghubungkan ke Sesi Chromium Playwright...</text>
      <text x="640" y="475" font-family="-apple-system, sans-serif" font-size="13" text-anchor="middle" fill="#94a3b8">Screencast viewport live akan muncul otomatis setelah browser selesai memuat halaman.</text>
    </svg>`;
    set.headers['Content-Type'] = 'image/svg+xml';
    set.headers['Cache-Control'] = 'no-cache, no-store';
    return new Response(placeholderSvg);
  })

  // Active stream status info
  .get('/:id/stream/status', ({ params: { id } }) => {
    const run = runsRepo.getById(id);
    const hasFrame = !!streamManager.getLatestFrame(id);
    return {
      runId: id,
      isRunning: run?.status === 'running',
      currentUrl: streamManager.getCurrentUrl(id) || run?.url,
      hasFrame,
    };
  })

  // Serve run artifacts (screenshots, regression spec)
  .get('/:id/artifacts/*', ({ params, set }) => {
    const runId = params.id;
    const wildcard = (params as any)['*'] as string;
    const filePath = join(storage.getRunDir(runId), wildcard);

    if (!existsSync(filePath)) {
      set.status = 404;
      return 'Artifact not found';
    }

    if (filePath.endsWith('.png')) {
      set.headers['Content-Type'] = 'image/png';
    } else if (filePath.endsWith('.svg')) {
      set.headers['Content-Type'] = 'image/svg+xml';
    } else if (filePath.endsWith('.ts') || filePath.endsWith('.js')) {
      set.headers['Content-Type'] = 'text/plain; charset=utf-8';
    } else if (filePath.endsWith('.zip')) {
      set.headers['Content-Type'] = 'application/zip';
    }

    return Bun.file(filePath);
  });

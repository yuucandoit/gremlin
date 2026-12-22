import type {
  AgentAction,
  ManualActionRequest,
  ManualActionResult,
  ManualSessionSummary,
  Run,
  Signal,
  Step,
} from '@gremlin/shared';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Page } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { ConsoleDetector } from '../agent/detectors/console';
import { DeadClickDetector, type PreClickSnapshot } from '../agent/detectors/deadClick';
import { NetworkDetector } from '../agent/detectors/network';
import { injectVirtualCursor } from '../agent/cursor';
import { findingsRepo } from '../db/repo/findings';
import { runsRepo } from '../db/repo/runs';
import { signalsRepo } from '../db/repo/signals';
import { stepsRepo } from '../db/repo/steps';
import { eventBus } from '../lib/events';
import { sessionManager } from '../lib/session';
import { storage } from '../lib/storage';
import { streamManager } from '../lib/stream';
import { ReportBuilder } from '../report/builder';
import { regressionLedger } from '../report/ledger';
import { exportRegressionSpec } from '../report/exportSpec';

type Viewport = 'desktop' | 'tablet' | 'mobile';

interface ManualSessionState {
  runId: string;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  cdp: CDPSession | null;
  consoleDetector: ConsoleDetector;
  networkDetector: NetworkDetector;
  deadClickDetector: DeadClickDetector;
  stepCount: number;
  busy: boolean;
  finishing: boolean;
  targetUrl: string;
  viewport: Viewport;
}

function viewportSize(viewport: Viewport): { width: number; height: number } {
  if (viewport === 'mobile') return { width: 390, height: 844 };
  if (viewport === 'tablet') return { width: 768, height: 1024 };
  return { width: 1280, height: 800 };
}

function describeAction(action: AgentAction, success: boolean, error?: string | null): string {
  let text = '[Manual Step] ';
  switch (action.type) {
    case 'click':
      text += `Klik elemen '${action.selector}'`;
      break;
    case 'double_click':
      text += `Double-click elemen '${action.selector}'`;
      break;
    case 'type':
      text += `Mengetik "${action.text}" ke '${action.selector}'`;
      break;
    case 'press_key':
      text += `Menekan tombol '${action.key}'`;
      break;
    case 'scroll':
      text += `Scroll ${action.direction} sebesar ${action.amount ?? 400}px`;
      break;
    case 'hover':
      text += `Hover elemen '${action.selector}'`;
      break;
    case 'select':
      text += `Memilih opsi '${action.value}' pada '${action.selector}'`;
      break;
    case 'navigate':
      text += `Navigasi ke ${action.url}`;
      break;
    case 'wait':
      text += `Menunggu ${action.ms}ms`;
      break;
    case 'finish':
      text += `Selesai: ${action.reason}`;
      break;
    default:
      text += `Aksi ${(action as any).type}`;
  }

  if (!success) {
    text += ` — ❌ Gagal: ${error || 'Aksi tidak dapat dieksekusi'}`;
  }

  return text;
}

class ManualSessionManager {
  private sessions = new Map<string, ManualSessionState>();

  isActive(runId: string): boolean {
    return this.sessions.has(runId);
  }

  async start(runId: string, url: string, viewport: Viewport = 'desktop'): Promise<void> {
    let browser: Browser | null = null;
    let context: BrowserContext | null = null;
    let state: ManualSessionState | null = null;

    try {
      browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });

      const size = viewportSize(viewport);
      const isMobile = viewport === 'mobile';

      context = await browser.newContext({
        viewport: size,
        isMobile,
        hasTouch: isMobile || viewport === 'tablet',
        recordVideo: {
          dir: storage.getVideoDir(runId),
          size,
        },
        userAgent: isMobile
          ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 GremlinManual/1.0'
          : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) GremlinManual/1.0',
      });

      await context.tracing.start({ screenshots: true, snapshots: true });

      const page = await context.newPage();
      sessionManager.register(runId, page, context, true, null, 'manual');
      await injectVirtualCursor(page);

      const consoleDetector = new ConsoleDetector(runId);
      const networkDetector = new NetworkDetector(runId);
      const deadClickDetector = new DeadClickDetector(runId);
      consoleDetector.attach(page);
      networkDetector.attach(page);

      let cdp: CDPSession | null = null;
      try {
        cdp = await context.newCDPSession(page);
        await cdp.send('Page.startScreencast', {
          format: 'jpeg',
          quality: 78,
          maxWidth: size.width,
          maxHeight: size.height,
          everyNthFrame: 1,
        });
        cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
          streamManager.broadcastFrame(runId, data);
          await cdp?.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
        });
      } catch (err) {
        console.warn('[ManualSession] CDP screencast failed to start:', err);
      }

      state = {
        runId,
        browser,
        context,
        page,
        cdp,
        consoleDetector,
        networkDetector,
        deadClickDetector,
        stepCount: 0,
        busy: false,
        finishing: false,
        targetUrl: url,
        viewport,
      };
      this.sessions.set(runId, state);

      // Step #1 is the initial navigation into the target application.
      state.stepCount = 1;
      consoleDetector.setStep(1);
      networkDetector.setStep(1);
      deadClickDetector.setStep(1);

      const navStart = Date.now();
      let navigationError: string | null = null;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(500);
        await injectVirtualCursor(page);
      } catch (err: any) {
        navigationError = err?.message || String(err);
      }

      const navSignals = this.saveSignals(runId, [
        ...consoleDetector.flush(),
        ...networkDetector.flush(),
      ]);
      if (navigationError) {
        const navSignal = signalsRepo.create({
          id: crypto.randomUUID(),
          runId,
          stepNumber: 1,
          type: 'network_error',
          message: `Manual navigation to ${url} failed: ${navigationError}`,
          data: { url, error: navigationError },
        });
        navSignals.push(navSignal);
        this.emitSignal(navSignal);
      }

      const currentUrl = page.url() || url;
      streamManager.setCurrentUrl(runId, currentUrl);

      const initialStep = await this.createStep(state, 1, { type: 'navigate', url: currentUrl }, {
        thought: navigationError
          ? `[Manual Step] ❌ Gagal membuka ${url}: ${navigationError}`
          : `[Manual Step] Membuka halaman target: ${currentUrl}`,
        durationMs: Date.now() - navStart,
        screenshot: true,
      });

      runsRepo.updateProgress(runId, 1, signalsRepo.countByRunId(runId));
      runsRepo.updateStatus(runId, 'running');

      const run = runsRepo.getById(runId);
      if (run) {
        eventBus.emitRunEvent({
          type: 'run:started',
          runId,
          timestamp: new Date().toISOString(),
          data: { run },
        });
        eventBus.emitRunEvent({
          type: 'run:progress',
          runId,
          timestamp: new Date().toISOString(),
          data: {
            currentStep: initialStep.stepNumber,
            maxSteps: 100,
            status: 'running',
            message: 'Sesi manual aktif. Layar Chromium siap menerima aksi Anda.',
          },
        });
      }
    } catch (err: any) {
      console.error(`[ManualSession] Failed to start manual session ${runId}:`, err);
      runsRepo.updateStatus(runId, 'failed', err?.message || String(err));
      eventBus.emitRunEvent({
        type: 'run:failed',
        runId,
        timestamp: new Date().toISOString(),
        data: { runId, error: err?.message || String(err) },
      });

      if (state) {
        await this.teardown(state);
      } else {
        sessionManager.unregister(runId);
        await context?.close().catch(() => {});
        await browser?.close().catch(() => {});
        streamManager.endStream(runId);
      }
    }
  }

  async performAction(runId: string, input: ManualActionRequest): Promise<ManualActionResult> {
    const state = this.sessions.get(runId);
    if (!state) {
      throw new Error('Sesi manual tidak aktif. Pastikan Chromium sudah siap atau mulai sesi baru.');
    }
    if (state.finishing) {
      throw new Error('Sesi manual sedang diselesaikan. Aksi baru tidak dapat dijalankan.');
    }
    if (state.busy) {
      throw new Error('Aksi sebelumnya masih dieksekusi. Tunggu sebentar lalu coba lagi.');
    }

    state.busy = true;

    try {
      const action = await this.buildAction(state, input);
      const stepNumber = state.stepCount + 1;
      state.stepCount = stepNumber;

      state.consoleDetector.setStep(stepNumber);
      state.networkDetector.setStep(stepNumber);
      state.deadClickDetector.setStep(stepNumber);

      const isClick = action.type === 'click' || action.type === 'double_click';
      let preClick: PreClickSnapshot | null = null;
      if (isClick) {
        preClick = await state.deadClickDetector.capturePreClick(state.page);
      }

      const actionStart = Date.now();
      let success = true;
      let error: string | null = null;

      try {
        await this.executeManualAction(state, input, action);
      } catch (err: any) {
        success = false;
        error = err?.message || String(err);
      }

      const collectedSignals: Signal[] = [];

      if (isClick && preClick && 'selector' in action) {
        const deadClick = await state.deadClickDetector.evaluatePostClick(
          state.page,
          preClick,
          action.selector,
          state.networkDetector.getRequestCount()
        );
        if (deadClick) collectedSignals.push(deadClick);
      }

      collectedSignals.push(
        ...state.consoleDetector.flush(),
        ...state.networkDetector.flush()
      );

      const savedSignals = this.saveSignals(runId, collectedSignals);
      for (const signal of savedSignals) {
        this.emitSignal(signal);
      }

      await state.page.waitForTimeout(120).catch(() => {});

      const step = await this.createStep(state, stepNumber, action, {
        thought: describeAction(action, success, error),
        durationMs: Date.now() - actionStart,
        screenshot: true,
      });

      streamManager.setCurrentUrl(runId, state.page.url() || state.targetUrl);

      runsRepo.updateProgress(runId, stepNumber, signalsRepo.countByRunId(runId));
      eventBus.emitRunEvent({
        type: 'run:progress',
        runId,
        timestamp: new Date().toISOString(),
        data: {
          currentStep: stepNumber,
          maxSteps: 100,
          status: 'running',
          message: describeAction(action, success, error),
        },
      });

      return {
        success,
        step,
        signals: savedSignals,
        error,
      };
    } finally {
      state.busy = false;
    }
  }

  async finish(runId: string): Promise<ManualSessionSummary | null> {
    const state = this.sessions.get(runId);
    const run = runsRepo.getById(runId);
    if (!run) return null;

    // Idempotent: if the session was already closed, return the persisted result.
    if (!state) {
      if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') {
        return this.buildSummary(run);
      }

      // The API process may have restarted while a manual run was marked as
      // running. Finalize from persisted steps/signals so the session is not
      // left in limbo forever.
      const allSteps = stepsRepo.listByRunId(runId);
      const allSignals = signalsRepo.listByRunId(runId);
      const findings = await ReportBuilder.buildFindings(runId, allSignals, allSteps);
      regressionLedger.reconcileRun(runId, findings);
      const regressionSpec = exportRegressionSpec(
        runId,
        run.url,
        allSteps,
        findings,
        run.viewport
      );

      runsRepo.updateStatus(runId, 'completed');
      runsRepo.updateProgress(runId, allSteps.length, allSignals.length);
      const updatedRun = runsRepo.getById(runId)!;

      for (const finding of findings) {
        eventBus.emitRunEvent({
          type: 'finding:created',
          runId,
          timestamp: new Date().toISOString(),
          data: { finding },
        });
      }
      eventBus.emitRunEvent({
        type: 'run:completed',
        runId,
        timestamp: new Date().toISOString(),
        data: {
          run: updatedRun,
          totalSteps: allSteps.length,
          totalSignals: allSignals.length,
          totalFindings: findings.length,
        },
      });

      return {
        run: updatedRun,
        steps: allSteps,
        signals: allSignals,
        findings,
        regressionSpec,
      };
    }

    if (state.finishing) {
      throw new Error('Sesi manual sedang dalam proses finalisasi.');
    }
    if (state.busy) {
      throw new Error('Masih ada aksi manual yang sedang dieksekusi. Tunggu hingga selesai lalu coba lagi.');
    }
    state.finishing = true;

    try {
      const allSteps = stepsRepo.listByRunId(runId);
      const allSignals = signalsRepo.listByRunId(runId);
      const findings = await ReportBuilder.buildFindings(runId, allSignals, allSteps);
      regressionLedger.reconcileRun(runId, findings);

      for (const finding of findings) {
        eventBus.emitRunEvent({
          type: 'finding:created',
          runId,
          timestamp: new Date().toISOString(),
          data: { finding },
        });
      }

      const regressionSpec = exportRegressionSpec(
        runId,
        state.targetUrl,
        allSteps,
        findings,
        state.viewport
      );

      await state.context.tracing
        .stop({ path: storage.getTracePath(runId) })
        .catch(() => {});

      await this.teardown(state);

      runsRepo.updateStatus(runId, 'completed');
      runsRepo.updateProgress(runId, state.stepCount, allSignals.length);

      const updatedRun = runsRepo.getById(runId)!;
      eventBus.emitRunEvent({
        type: 'run:completed',
        runId,
        timestamp: new Date().toISOString(),
        data: {
          run: updatedRun,
          totalSteps: allSteps.length,
          totalSignals: allSignals.length,
          totalFindings: findings.length,
        },
      });

      return {
        run: updatedRun,
        steps: allSteps,
        signals: allSignals,
        findings,
        regressionSpec,
      };
    } catch (err) {
      state.finishing = false;
      throw err;
    }
  }

  /**
   * Close the browser session without finalizing the report.
   * Used when a manual run is deleted or cancelled.
   */
  async close(runId: string): Promise<void> {
    const state = this.sessions.get(runId);
    if (!state) {
      sessionManager.unregister(runId);
      streamManager.endStream(runId);
      return;
    }
    await state.context.tracing.stop({ path: storage.getTracePath(runId) }).catch(() => {});
    await this.teardown(state);
  }

  private async buildAction(state: ManualSessionState, input: ManualActionRequest): Promise<AgentAction> {
    const page = state.page;
    const size = page.viewportSize() || viewportSize(state.viewport);

    switch (input.type) {
      case 'click':
      case 'double_click': {
        let selector = input.selector?.trim();
        if (!selector) {
          if (input.x === undefined || input.y === undefined) {
            throw new Error('Pilih elemen terlebih dahulu atau klik langsung pada layar Chromium.');
          }
          const px = input.x <= 1 ? Math.round(input.x * size.width) : Math.round(input.x);
          const py = input.y <= 1 ? Math.round(input.y * size.height) : Math.round(input.y);
          selector = await this.resolveSelectorAt(page, px, py);
        }
        return input.type === 'click'
          ? { type: 'click', selector }
          : { type: 'double_click', selector };
      }

      case 'type': {
        if (input.text === undefined || input.text === '') {
          throw new Error('Teks yang akan diketik tidak boleh kosong.');
        }
        return {
          type: 'type',
          selector: input.selector?.trim() || 'activeElement',
          text: input.text,
          clearFirst: input.clearFirst ?? true,
        };
      }

      case 'press_key': {
        if (!input.key?.trim()) {
          throw new Error('Nama tombol keyboard wajib diisi (contoh: Enter, Tab, Escape).');
        }
        return {
          type: 'press_key',
          key: input.key.trim(),
          selector: input.selector?.trim() || undefined,
        };
      }

      case 'scroll': {
        const deltaY = input.deltaY ?? 400;
        return {
          type: 'scroll',
          direction: deltaY < 0 ? 'up' : 'down',
          amount: Math.abs(deltaY) || 400,
        };
      }

      case 'hover': {
        const selector = input.selector?.trim();
        if (!selector) throw new Error('Selector elemen yang akan di-hover wajib diisi.');
        return { type: 'hover', selector };
      }

      case 'select': {
        const selector = input.selector?.trim();
        if (!selector) throw new Error('Selector dropdown wajib diisi.');
        if (!input.value?.trim()) throw new Error('Nilai opsi yang akan dipilih wajib diisi.');
        return { type: 'select', selector, value: input.value };
      }

      case 'navigate': {
        const url = input.url?.trim() || input.text?.trim();
        if (!url) throw new Error('URL tujuan navigasi wajib diisi.');
        return { type: 'navigate', url };
      }

      case 'wait': {
        const ms = Math.max(50, Math.min(input.ms ?? 1000, 30000));
        return { type: 'wait', ms };
      }

      default:
        throw new Error(`Tipe aksi manual '${(input as any).type}' tidak didukung.`);
    }
  }

  private async executeManualAction(
    state: ManualSessionState,
    input: ManualActionRequest,
    action: AgentAction
  ): Promise<void> {
    const { page } = state;
    const size = page.viewportSize() || viewportSize(state.viewport);

    switch (action.type) {
      case 'click':
      case 'double_click': {
        if (input.x !== undefined && input.y !== undefined && !input.selector) {
          const px = input.x <= 1 ? Math.round(input.x * size.width) : Math.round(input.x);
          const py = input.y <= 1 ? Math.round(input.y * size.height) : Math.round(input.y);
          await page.mouse.move(px, py, { steps: 4 });
          await page
            .evaluate(
              ({ x, y, isDouble }) => {
                const fn = (window as any).__gremlinShowClick;
                if (fn) fn(x, y, isDouble ? 'DOUBLE CLICK' : 'CLICK', isDouble);
              },
              { x: px, y: py, isDouble: action.type === 'double_click' }
            )
            .catch(() => {});
          await page.waitForTimeout(60);
          if (action.type === 'click') {
            await page.mouse.click(px, py);
          } else {
            await page.mouse.dblclick(px, py);
          }
          await page.waitForTimeout(150);
          return;
        }

        const selector = action.selector;
        if (selector === 'activeElement') {
          throw new Error('Elemen target tidak terdeteksi. Gunakan mode Inspect untuk memilih elemen.');
        }

        const el = page.locator(selector).first();
        await el.waitFor({ state: 'visible', timeout: 4000 });
        await el.scrollIntoViewIfNeeded().catch(() => {});
        const box = await el.boundingBox();
        if (box) {
          const x = Math.round(box.x + box.width / 2);
          const y = Math.round(box.y + box.height / 2);
          await page.mouse.move(x, y, { steps: 4 });
          await page
            .evaluate(
              ({ x, y, isDouble }) => {
                const fn = (window as any).__gremlinShowClick;
                if (fn) fn(x, y, isDouble ? 'DOUBLE CLICK' : 'CLICK', isDouble);
              },
              { x, y, isDouble: action.type === 'double_click' }
            )
            .catch(() => {});
          await page.waitForTimeout(60);
        }
        if (action.type === 'click') {
          await el.click({ timeout: 4000 });
        } else {
          await el.dblclick({ timeout: 4000, delay: 50 });
        }
        await page.waitForTimeout(150);
        return;
      }

      case 'type': {
        if (action.selector === 'activeElement') {
          await page.keyboard.type(action.text, { delay: 30 });
          await page.waitForTimeout(100);
          return;
        }

        const el = page.locator(action.selector).first();
        await el.waitFor({ state: 'visible', timeout: 4000 });
        await el.scrollIntoViewIfNeeded().catch(() => {});
        if (action.clearFirst) {
          await el.fill('');
        }
        await el.pressSequentially(action.text, { delay: 30 });
        await page.waitForTimeout(120);
        return;
      }

      case 'press_key': {
        if (action.selector) {
          const el = page.locator(action.selector).first();
          await el.waitFor({ state: 'visible', timeout: 4000 });
          await el.focus();
        }
        await page.keyboard.press(action.key);
        await page.waitForTimeout(120);
        return;
      }

      case 'scroll': {
        const deltaY = action.direction === 'up' ? -(action.amount ?? 400) : action.amount ?? 400;
        await page.mouse.wheel(input.deltaX || 0, deltaY);
        await page.waitForTimeout(300);
        return;
      }

      case 'hover': {
        const el = page.locator(action.selector).first();
        await el.waitFor({ state: 'visible', timeout: 4000 });
        await el.scrollIntoViewIfNeeded().catch(() => {});
        await el.hover();
        await page.waitForTimeout(200);
        return;
      }

      case 'select': {
        const el = page.locator(action.selector).first();
        await el.waitFor({ state: 'visible', timeout: 4000 });
        await el.scrollIntoViewIfNeeded().catch(() => {});
        await el.selectOption(action.value);
        await page.waitForTimeout(150);
        return;
      }

      case 'navigate': {
        await injectVirtualCursor(page).catch(() => {});
        await page.goto(action.url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(400);
        return;
      }

      case 'wait': {
        await page.waitForTimeout(action.ms);
        return;
      }

      default:
        throw new Error(`Eksekusi aksi '${(action as any).type}' tidak didukung.`);
    }
  }

  private async createStep(
    state: ManualSessionState,
    stepNumber: number,
    action: AgentAction,
    options: { thought: string; durationMs: number; screenshot?: boolean }
  ): Promise<Step> {
    const { runId, page } = state;
    const screenshotPath = storage.getStepScreenshotRelative(runId, stepNumber);

    if (options.screenshot !== false) {
      // Screenshots are best-effort; a navigating/closed page should not fail the step.
      await page
        .screenshot({
          path: storage.getStepScreenshotPath(runId, stepNumber),
          fullPage: false,
        })
        .catch(() => {});
    }

    const step = stepsRepo.create({
      id: crypto.randomUUID(),
      runId,
      scenarioId: null,
      stepNumber,
      actor: 'human',
      action,
      thought: options.thought,
      screenshotPath,
      durationMs: options.durationMs,
    });

    eventBus.emitRunEvent({
      type: 'step:acted',
      runId,
      timestamp: new Date().toISOString(),
      data: { step },
    });

    return step;
  }

  private saveSignals(runId: string, signals: Signal[]): Signal[] {
    const saved: Signal[] = [];
    for (const signal of signals) {
      try {
        saved.push(
          signalsRepo.create({
            id: signal.id || crypto.randomUUID(),
            runId,
            stepNumber: signal.stepNumber ?? null,
            type: signal.type,
            message: signal.message,
            data: signal.data,
          })
        );
      } catch (err) {
        console.warn('[ManualSession] Failed to persist signal:', err);
      }
    }
    return saved;
  }

  private emitSignal(signal: Signal): void {
    eventBus.emitRunEvent({
      type: 'signal:detected',
      runId: signal.runId,
      timestamp: new Date().toISOString(),
      data: { signal },
    });
  }

  private async resolveSelectorAt(page: Page, px: number, py: number): Promise<string> {
    const selector = await page
      .evaluate(
        ({ x, y }) => {
          const el = document.elementFromPoint(x, y) as HTMLElement | null;
          if (!el) return 'body';

          if (el.id) return `#${CSS.escape(el.id)}`;

          const testId = el.getAttribute('data-testid');
          if (testId) return `[data-testid="${testId.replace(/"/g, '\\"')}"]`;

          const name = el.getAttribute('name');
          if (name) {
            return `${el.tagName.toLowerCase()}[name="${name.replace(/"/g, '\\"')}"]`;
          }

          const parts: string[] = [];
          let node: HTMLElement | null = el;
          while (node && node.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
            let part = node.tagName.toLowerCase();
            const parent: HTMLElement | null = node.parentElement;
            if (!parent) {
              parts.unshift(part);
              break;
            }

            const siblings = Array.from(parent.children).filter(
              (child) => child.tagName === node!.tagName
            ) as HTMLElement[];
            if (siblings.length > 1) {
              part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
            }

            parts.unshift(part);
            const candidate = parts.join(' > ');
            if (document.querySelectorAll(candidate).length === 1) {
              return candidate;
            }

            node = parent;
          }

          return parts.join(' > ') || el.tagName.toLowerCase();
        },
        { x: px, y: py }
      )
      .catch(() => 'body');

    return selector || 'body';
  }

  private async buildSummary(run: Run): Promise<ManualSessionSummary> {
    const specPath = storage.getRegressionSpecPath(run.id);
    return {
      run,
      steps: stepsRepo.listByRunId(run.id),
      signals: signalsRepo.listByRunId(run.id),
      findings: findingsRepo.listByRunId(run.id),
      regressionSpec: existsSync(specPath) ? readFileSync(specPath, 'utf-8') : '',
    };
  }

  private async teardown(state: ManualSessionState): Promise<void> {
    if (state.cdp) {
      await state.cdp.send('Page.stopScreencast').catch(() => {});
      await state.cdp.detach().catch(() => {});
      state.cdp = null;
    }
    streamManager.endStream(state.runId);
    sessionManager.unregister(state.runId);
    await state.context.close().catch(() => {});
    await state.browser.close().catch(() => {});
    this.sessions.delete(state.runId);
  }
}

export const manualSessionManager = new ManualSessionManager();

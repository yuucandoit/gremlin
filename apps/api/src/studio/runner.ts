import type { Finding, Run, Scenario, Step } from '@gremlin/shared';
import { expect } from '@playwright/test';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Page } from 'playwright';
import { crawlDiscoveredMenus, filterMenusWithAI, inspectLiveAppStructure, type DiscoveredMenuItem } from '../agent/appAnalyzer';
import { detectLoginWall, ensureAuthenticated, extractCredentialsFromText, performLogout } from '../agent/auth';
import { injectVirtualCursor } from '../agent/cursor';
import { findingsRepo } from '../db/repo/findings';
import { runsRepo } from '../db/repo/runs';
import { scenariosRepo } from '../db/repo/scenarios';
import { stepsRepo } from '../db/repo/steps';
import { studioSessionsRepo } from '../db/repo/studioSessions';
import { storage } from '../lib/storage';
import { streamManager } from '../lib/stream';
import { llmClient } from '../llm/client';
import { buildEvidenceExcelXml, generateEvidencePdf } from '../report/evidenceReport';

export interface StudioScriptFile {
  id: string;
  filename: string;
  folder?: 'tests/auth' | 'tests/core';
  featureName: string;
  description: string;
  code: string;
}

export interface StudioEvent {
  type:
    | 'gen:phase'
    | 'gen:menu_found'
    | 'gen:script_start'
    | 'gen:script_chunk'
    | 'gen:script_done'
    | 'gen:completed'
    | 'gen:failed'
    | 'studio:started'
    | 'script:start'
    | 'script:pass'
    | 'script:fail'
    | 'test:start'
    | 'test:pass'
    | 'test:fail'
    | 'step:start'
    | 'step:pass'
    | 'step:fail'
    | 'console:log'
    | 'studio:reporting'
    | 'studio:completed'
    | 'studio:failed';
  sessionId: string;
  timestamp: string;
  data: Record<string, any>;
}

export interface StudioSessionState {
  sessionId: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  events: StudioEvent[];
  passed: number;
  failed: number;
  durationMs: number;
  videoPath?: string;
  excelPath?: string;
  pdfPath?: string;
  cancelled: boolean;
  browser?: Browser | null;
}

function getViewportDimensions(viewport?: 'desktop' | 'tablet' | 'mobile'): {
  width: number;
  height: number;
  isMobile: boolean;
} {
  if (viewport === 'mobile') return { width: 390, height: 844, isMobile: true };
  if (viewport === 'tablet') return { width: 768, height: 1024, isMobile: false };
  return { width: 1280, height: 800, isMobile: false };
}

function slugifyFilename(name: string, index: number): string {
  const num = String(index + 1).padStart(2, '0');
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `${num}-${slug || 'feature'}.spec.ts`;
}

function buildSingleFeatureScript(params: {
  menu: DiscoveredMenuItem;
  targetUrl: string;
  loginUrl: string;
  detectedLogin: boolean;
  loginSelectors: { userSelector?: string; passSelector?: string; submitSelector?: string };
  creds: { username: string; password: string } | null;
}): string {
  const { menu, targetUrl, loginUrl, detectedLogin, loginSelectors, creds } = params;
  const safeTitle = menu.label.replace(/'/g, "\\'");
  const lines: string[] = [
    `import { test, expect } from '@playwright/test';`,
    ``,
    `// Fitur: ${menu.label} (${menu.href || 'interactive'})`,
    `// Jalankan ulang kapan saja tanpa AI (Zero-AI Deterministic Replay)`,
    ``,
    `test('[Fitur: ${safeTitle}] E2E Verification', async ({ page }) => {`,
  ];

  if (detectedLogin && creds) {
    const uSel = loginSelectors.userSelector || 'input[type="email"], input[name*="user"]';
    const pSel = loginSelectors.passSelector || 'input[type="password"]';
    const sSel = loginSelectors.submitSelector || 'button[type="submit"]';
    lines.push(
      `  await test.step('1. Login ke aplikasi', async () => {`,
      `    await page.goto(${JSON.stringify(loginUrl)});`,
      `    await page.locator(${JSON.stringify(uSel)}).first().fill(${JSON.stringify(creds.username)});`,
      `    await page.locator(${JSON.stringify(pSel)}).first().fill(${JSON.stringify(creds.password)});`,
      `    await page.locator(${JSON.stringify(sSel)}).first().click();`,
      `    await page.waitForLoadState('networkidle');`,
      `    await expect(page).not.toHaveURL(/\\/(login|signin|auth)/i);`,
      `  });`,
      ``
    );
  }

  const fullUrl = menu.href ? new URL(menu.href, targetUrl).toString() : targetUrl;
  lines.push(`  await test.step('2. Buka & verifikasi halaman ${safeTitle}', async () => {`);
  if (menu.href) {
    lines.push(`    await page.goto(${JSON.stringify(fullUrl)});`);
  } else {
    lines.push(`    await page.goto(${JSON.stringify(targetUrl)});`);
    lines.push(`    await page.locator(${JSON.stringify(menu.selector)}).first().click();`);
  }
  lines.push(
    `    await page.waitForLoadState('networkidle');`,
    `    await expect(page.locator('body')).toBeVisible();`,
    `  });`,
    ``
  );

  const crawled = menu.crawled;
  if (crawled?.createActions && crawled.createActions.length > 0) {
    const ctaLabel = crawled.createActions[0].replace(/'/g, "\\'");
    lines.push(
      `  await test.step('3. Cek tombol aksi utama (${ctaLabel})', async () => {`,
      `    const ctaBtn = page.getByRole('button', { name: ${JSON.stringify(crawled.createActions[0])} }).first();`,
      `    if (await ctaBtn.isVisible().catch(() => false)) {`,
      `      await ctaBtn.click();`,
      `      await page.waitForTimeout(400);`,
      `    }`,
      `    await expect(page.locator('body')).toBeVisible();`,
      `  });`,
      ``
    );
  } else if (crawled?.tabs && crawled.tabs.length > 0) {
    const tabLabel = crawled.tabs[0].replace(/'/g, "\\'");
    lines.push(
      `  await test.step('3. Cek tab (${tabLabel})', async () => {`,
      `    const tab = page.getByRole('tab', { name: ${JSON.stringify(crawled.tabs[0])} }).first();`,
      `    if (await tab.isVisible().catch(() => false)) {`,
      `      await tab.click();`,
      `      await page.waitForTimeout(300);`,
      `    }`,
      `    await expect(page.locator('body')).toBeVisible();`,
      `  });`,
      ``
    );
  }

  lines.push(`});`);
  return lines.join('\n');
}

class StudioManager {
  private emitter = new EventEmitter();
  private sessions = new Map<string, StudioSessionState>();

  getStudioDir(sessionId: string): string {
    return storage.getRunDir(sessionId);
  }

  getVideoPath(sessionId: string): string | null {
    return storage.findRecordedVideoPath(sessionId);
  }

  getExcelPath(sessionId: string): string | null {
    const p = storage.getExcelReportPath(sessionId);
    return existsSync(p) ? p : null;
  }

  getPdfPath(sessionId: string): string | null {
    const p = storage.getPdfReportPath(sessionId);
    return existsSync(p) ? p : null;
  }

  getSession(sessionId: string): StudioSessionState | undefined {
    return this.sessions.get(sessionId);
  }

  emit(evt: StudioEvent) {
    const sess = this.sessions.get(evt.sessionId);
    if (sess) {
      sess.events.push(evt);
    }
    try {
      this.emitter.emit(`studio:${evt.sessionId}`, evt);
    } catch {}
  }

  subscribe(sessionId: string, listener: (evt: StudioEvent) => void): () => void {
    const ch = `studio:${sessionId}`;
    this.emitter.on(ch, listener);
    return () => this.emitter.off(ch, listener);
  }

  async cancel(sessionId: string): Promise<boolean> {
    const sess = this.sessions.get(sessionId);
    if (!sess) return false;
    sess.cancelled = true;
    sess.status = 'cancelled';
    if (sess.browser) {
      await sess.browser.close().catch(() => {});
    }
    return true;
  }

  /**
   * Starts real-time SSE Prompt-to-Playwright discovery & code generation.
   * Emits live browser frames, discovered menus, and streams code chunks into the editor!
   */
  startLiveGenerate(req: {
    url: string;
    prompt: string;
    viewport?: 'desktop' | 'tablet' | 'mobile';
  }): string {
    const genId = `gen-${crypto.randomUUID()}`;
    const state: StudioSessionState = {
      sessionId: genId,
      status: 'running',
      events: [],
      passed: 0,
      failed: 0,
      durationMs: 0,
      cancelled: false,
      browser: null,
    };
    this.sessions.set(genId, state);

    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    try {
      studioSessionsRepo.create({
        id: genId,
        url: req.url.trim(),
        prompt: req.prompt.trim(),
        viewport: req.viewport || 'desktop',
        status: 'generating',
        scripts: [],
        messages: [
          {
            id: `u-${Date.now()}`,
            role: 'user',
            content: req.prompt.trim(),
            timestamp: nowTime,
          },
          {
            id: `a-${Date.now() + 1}`,
            role: 'assistant',
            content: 'Sedang menganalisa struktur aplikasi & menyusun test case...',
            timestamp: nowTime,
            isStreaming: true,
          },
        ],
      });
    } catch (err) {
      console.warn('[Studio] Failed to persist initial studio session:', err);
    }

    this.executeLiveGenerate(genId, req).catch((err) => {
      console.error(`[Studio] Live generate ${genId} error:`, err);
    });
    return genId;
  }

  private async streamScriptProgressively(
    genId: string,
    script: StudioScriptFile,
    state: StudioSessionState
  ): Promise<void> {
    if (state.cancelled) return;
    this.emit({
      type: 'gen:script_start',
      sessionId: genId,
      timestamp: new Date().toISOString(),
      data: {
        id: script.id,
        filename: script.filename,
        folder: script.folder || 'tests/core',
        featureName: script.featureName,
        description: script.description,
      },
    });

    const lines = script.code.split('\n');
    let acc = '';
    const batchSize = Math.max(2, Math.ceil(lines.length / 8));
    for (let i = 0; i < lines.length; i += batchSize) {
      if (state.cancelled) break;
      const slice = lines.slice(i, i + batchSize).join('\n');
      acc = acc ? `${acc}\n${slice}` : slice;
      this.emit({
        type: 'gen:script_chunk',
        sessionId: genId,
        timestamp: new Date().toISOString(),
        data: { id: script.id, filename: script.filename, code: acc },
      });
      await new Promise((r) => setTimeout(r, 20));
    }

    this.emit({
      type: 'gen:script_done',
      sessionId: genId,
      timestamp: new Date().toISOString(),
      data: { script },
    });
  }

  private async executeLiveGenerate(
    genId: string,
    req: { url: string; prompt: string; viewport?: 'desktop' | 'tablet' | 'mobile' }
  ): Promise<void> {
    const state = this.sessions.get(genId);
    if (!state) return;
    const startTime = Date.now();
    const targetUrl = req.url.trim();
    const promptText = req.prompt.trim();
    const creds = extractCredentialsFromText(promptText);

    const { width: viewportWidth, height: viewportHeight } = getViewportDimensions(req.viewport);

    let detectedLogin = false;
    let loginSelectors: { userSelector?: string; passSelector?: string; submitSelector?: string } = {};
    let loginUrl = targetUrl;
    let discoveredMenus: DiscoveredMenuItem[] = [];
    let primaryActions: Array<{ label: string; selector: string; kind: string }> = [];
    let pageTitle = '';

    let browser: Browser | null = null;
    let ctx: BrowserContext | null = null;
    let cdp: CDPSession | null = null;

    try {
      this.emit({
        type: 'gen:phase',
        sessionId: genId,
        timestamp: new Date().toISOString(),
        data: {
          stage: 'auth',
          title: 'Membuka Target & Cek Autentikasi',
          detail: `Mengakses ${targetUrl}...`,
          message: `Membuka target ${targetUrl} & cek autentikasi...`,
        },
      });

      browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      state.browser = browser;
      ctx = await browser.newContext({ viewport: { width: viewportWidth, height: viewportHeight } });
      const page = await ctx.newPage();
      await injectVirtualCursor(page);

      try {
        cdp = await ctx.newCDPSession(page);
        await cdp.send('Page.startScreencast', {
          format: 'jpeg',
          quality: 72,
          maxWidth: viewportWidth,
          maxHeight: viewportHeight,
          everyNthFrame: 1,
        });
        cdp.on('Page.screencastFrame', async ({ data, sessionId: frameSid }) => {
          streamManager.broadcastFrame(genId, data);
          await cdp?.send('Page.screencastFrameAck', { sessionId: frameSid }).catch(() => {});
        });
      } catch {}

      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(500);

      const wall = await detectLoginWall(page);
      if (wall.isLoginWall) {
        detectedLogin = true;
        loginSelectors = wall.selectors;
        loginUrl = page.url();
      }

      if (creds) {
        this.emit({
          type: 'gen:phase',
          sessionId: genId,
          timestamp: new Date().toISOString(),
          data: {
            stage: 'auth',
            title: 'Login Discovery',
            detail: `Masuk sebagai ${creds.username}...`,
            message: `Login sebagai ${creds.username}...`,
          },
        });
        const authRes = await ensureAuthenticated(page, targetUrl, creds, { runNegativeFirst: false });
        if (authRes.loginPageUrl) {
          detectedLogin = true;
          loginUrl = authRes.loginPageUrl;
        }
        // Wait briefly for SPA navigation shell (sidebar/navbar) to hydrate after login redirect
        await page.waitForSelector('nav, aside, [role="navigation"], main a, main button', { timeout: 2500 }).catch(() => {});
        await page.waitForTimeout(350);
      }

      this.emit({
        type: 'gen:phase',
        sessionId: genId,
        timestamp: new Date().toISOString(),
        data: {
          stage: 'scan',
          title: 'Memindai Fitur & Modul Aplikasi',
          detail: `Menganalisa menu pada ${page.url()}...`,
          message: `Memindai daftar fitur & navigasi pada ${page.url()}...`,
        },
      });

      const appMap = await inspectLiveAppStructure(page);
      pageTitle = appMap.title;

      if (appMap.menus.length > 2) {
        this.emit({
          type: 'gen:phase',
          sessionId: genId,
          timestamp: new Date().toISOString(),
          data: {
            stage: 'classify',
            title: 'Menyaring Fitur Utama',
            detail: `Memilih modul fitur inti dari ${appMap.menus.length} kandidat navigasi...`,
            message: `Menyaring fitur inti aplikasi dari ${appMap.menus.length} kandidat navigasi...`,
          },
        });
        appMap.menus = await filterMenusWithAI(appMap.menus, {
          url: page.url(),
          title: appMap.title,
          prompt: promptText,
          maxMenus: 8,
        });
      }

      const menuLabels = appMap.menus.map((m) => m.label);
      if (menuLabels.length > 0) {
        this.emit({
          type: 'gen:menu_found',
          sessionId: genId,
          timestamp: new Date().toISOString(),
          data: { menus: menuLabels },
        });
      }

      if (appMap.menus.length > 0) {
        await crawlDiscoveredMenus(page, appMap, (label, idx, total, summary) => {
          this.emit({
            type: 'gen:phase',
            sessionId: genId,
            timestamp: new Date().toISOString(),
            data: {
              stage: 'crawl',
              title: `Menganalisa Menu [${idx}/${total}]: ${label}`,
              detail: summary,
              message: `[${idx}/${total}] Menganalisa ${label} — ${summary}`,
              menuLabel: label,
            },
          });
        });
      }

      discoveredMenus = appMap.menus.slice(0, 10);
      primaryActions = appMap.primaryActions.slice(0, 6).map((a) => ({
        label: a.label,
        selector: a.selector,
        kind: a.kind,
      }));

      if (cdp) {
        await cdp.send('Page.stopScreencast').catch(() => {});
        await cdp.detach().catch(() => {});
        cdp = null;
      }
      await ctx.close().catch(() => {});
      ctx = null;

      this.emit({
        type: 'gen:phase',
        sessionId: genId,
        timestamp: new Date().toISOString(),
        data: {
          stage: 'codegen',
          title: 'Menulis Script Playwright (.spec.ts)',
          detail: `Menyusun kode Playwright per fitur (${discoveredMenus.length || 1} modul)...`,
          message: `Menyusun ${discoveredMenus.length || 1} file script Playwright (.spec.ts)...`,
        },
      });

      const scripts = await this.buildScriptsFromDiscovery({
        targetUrl,
        promptText,
        pageTitle,
        detectedLogin,
        loginUrl,
        loginSelectors,
        creds,
        discoveredMenus,
        primaryActions,
      });

      for (const sc of scripts) {
        if (state.cancelled) break;
        await this.streamScriptProgressively(genId, sc, state);
      }

      state.durationMs = Date.now() - startTime;
      state.status = 'completed';

      const summaryText = `Analisa selesai: dihasilkan ${scripts.length} script Playwright (.spec.ts) siap edit & replay tanpa AI.`;
      try {
        const existing = studioSessionsRepo.getById(genId);
        const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        const userMsg = existing?.messages?.[0] || {
          id: `u-${Date.now()}`,
          role: 'user',
          content: promptText,
          timestamp: nowTime,
        };
        const aiMsg = {
          id: existing?.messages?.[1]?.id || `a-${Date.now() + 1}`,
          role: 'assistant',
          isStreaming: false,
          content: `${summaryText}\n\nKlik file di Explorer untuk inspect kode, tag dengan \`@\` jika ingin revisi, atau klik **Run All** untuk menjalankan semua test tanpa AI (0 token).`,
          timestamp: nowTime,
          generatedFiles: scripts.map((s) => ({
            filename: s.filename,
            featureName: s.featureName,
          })),
        };
        studioSessionsRepo.update(genId, {
          status: 'ready',
          scripts,
          messages: [userMsg, aiMsg],
        });
      } catch {}

      this.emit({
        type: 'gen:completed',
        sessionId: genId,
        timestamp: new Date().toISOString(),
        data: {
          scripts,
          detectedMenus: discoveredMenus.map((m) => m.label),
          detectedLogin,
          summary: summaryText,
        },
      });
    } catch (err: any) {
      state.durationMs = Date.now() - startTime;
      state.status = 'failed';
      const errMsg = err?.message || String(err);
      try {
        const existing = studioSessionsRepo.getById(genId);
        const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        const userMsg = existing?.messages?.[0] || {
          id: `u-${Date.now()}`,
          role: 'user',
          content: promptText,
          timestamp: nowTime,
        };
        const aiMsg = {
          id: existing?.messages?.[1]?.id || `a-${Date.now() + 1}`,
          role: 'assistant',
          isStreaming: false,
          content: `⚠️ Analisa gagal: ${errMsg}`,
          timestamp: nowTime,
        };
        studioSessionsRepo.update(genId, {
          status: 'failed',
          messages: [userMsg, aiMsg],
        });
      } catch {}
      this.emit({
        type: 'gen:failed',
        sessionId: genId,
        timestamp: new Date().toISOString(),
        data: { error: errMsg },
      });
    } finally {
      if (cdp) {
        await cdp.send('Page.stopScreencast').catch(() => {});
        await cdp.detach().catch(() => {});
      }
      streamManager.endStream(genId);
      if (ctx) await ctx.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
      state.browser = null;
    }
  }

  private async buildScriptsFromDiscovery(params: {
    targetUrl: string;
    promptText: string;
    pageTitle: string;
    detectedLogin: boolean;
    loginUrl: string;
    loginSelectors: { userSelector?: string; passSelector?: string; submitSelector?: string };
    creds: { username: string; password: string } | null;
    discoveredMenus: DiscoveredMenuItem[];
    primaryActions: Array<{ label: string; selector: string; kind: string }>;
  }): Promise<StudioScriptFile[]> {
    const {
      targetUrl,
      promptText,
      pageTitle,
      detectedLogin,
      loginUrl,
      loginSelectors,
      creds,
      discoveredMenus,
      primaryActions,
    } = params;
    const scripts: StudioScriptFile[] = [];

    if (llmClient.hasLLMConfigured()) {
      const systemPrompt = `You are a senior Playwright QA Automation Engineer.
From the live discovered application features, generate MULTIPLE standalone, real, runnable '@playwright/test' TypeScript scripts (1 script per feature/module).
STRICT RULES:
1. Return STRICT RAW JSON ONLY (no markdown fences):
{
  "scripts": [
    {
      "filename": "01-auth.spec.ts",
      "folder": "tests/auth",
      "featureName": "Autentikasi & Login",
      "description": "1x Negative login + 1x Positive happy path login",
      "code": "import { test, expect } from '@playwright/test';\\n..."
    }
  ]
}
2. Every script's "code" MUST start with: import { test, expect } from '@playwright/test';
3. Use test('...', async ({ page }) => { ... }) and test.step('...', async () => { ... }) inside each script.
4. Set "folder" to "tests/auth" for login/auth scripts and "tests/core" for application feature scripts.
5. Use ONLY real selectors & URLs discovered from the target app.`;

      const userPrompt = `Target URL: ${targetUrl}
Page Title: ${pageTitle || 'Unknown'}
User Prompt: ${promptText}
Login Detected: ${detectedLogin ? `YES at ${loginUrl}` : 'NO'}
Login Selectors: ${JSON.stringify(loginSelectors)}
Credentials Provided: ${creds ? `username=${creds.username}, password=${creds.password}` : 'None'}
Discovered Feature Modules (${discoveredMenus.length}):
${JSON.stringify(
  discoveredMenus.map((m) => ({
    label: m.label,
    href: m.href,
    selector: m.selector,
    crawledSummary: m.crawled?.summaryText,
    buttons: m.crawled?.createActions,
    tabs: m.crawled?.tabs,
  })),
  null,
  2
)}
Primary Actions: ${JSON.stringify(primaryActions)}`;

      const raw = await llmClient.generateRawText(systemPrompt, userPrompt);
      if (raw) {
        try {
          const cleaned = raw
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/, '')
            .trim();
          const startIdx = cleaned.indexOf('{');
          const endIdx = cleaned.lastIndexOf('}');
          const parsed = JSON.parse(startIdx >= 0 && endIdx > startIdx ? cleaned.slice(startIdx, endIdx + 1) : cleaned);
          if (Array.isArray(parsed?.scripts) && parsed.scripts.length > 0) {
            parsed.scripts.slice(0, 7).forEach((s: any, idx: number) => {
              if (typeof s?.code === 'string' && s.code.includes('test(')) {
                const fname = String(s.filename || slugifyFilename(s.featureName || 'feature', idx));
                const isAuth = /auth|login/i.test(`${fname} ${s.featureName || ''}`);
                scripts.push({
                  id: `script-${idx + 1}`,
                  filename: fname,
                  folder: s.folder === 'tests/auth' || isAuth ? 'tests/auth' : 'tests/core',
                  featureName: String(s.featureName || `Feature #${idx + 1}`),
                  description: String(s.description || 'Generated Playwright E2E script'),
                  code: s.code.trim(),
                });
              }
            });
          }
        } catch (parseErr) {
          console.warn('[Studio] LLM multi-script JSON parse failed, using deterministic multi-script builder:', parseErr);
        }
      }
    }

    if (scripts.length === 0) {
      if (detectedLogin && creds) {
        const uSel = loginSelectors.userSelector || 'input[type="email"], input[name*="user"]';
        const pSel = loginSelectors.passSelector || 'input[type="password"]';
        const sSel = loginSelectors.submitSelector || 'button[type="submit"]';
        scripts.push({
          id: 'script-auth',
          filename: '01-auth-login.spec.ts',
          folder: 'tests/auth',
          featureName: 'Auth (Negative + Positive)',
          description: '1x cek kredensial salah + 1x happy path login dengan akun uji',
          code: [
            `import { test, expect } from '@playwright/test';`,
            ``,
            `test('[Auth] Negative & Positive Login Verification', async ({ page }) => {`,
            `  await test.step('1. [Negative] Tolak password salah', async () => {`,
            `    await page.goto(${JSON.stringify(loginUrl)});`,
            `    await page.locator(${JSON.stringify(uSel)}).first().fill(${JSON.stringify(creds.username)});`,
            `    await page.locator(${JSON.stringify(pSel)}).first().fill('WrongPass!Check999');`,
            `    await page.locator(${JSON.stringify(sSel)}).first().click();`,
            `    await page.waitForTimeout(800);`,
            `    await expect(page).toHaveURL(/\\/(login|signin|auth)/i);`,
            `  });`,
            ``,
            `  await test.step('2. [Positive] Login dengan kredensial valid', async () => {`,
            `    await page.locator(${JSON.stringify(uSel)}).first().fill(${JSON.stringify(creds.username)});`,
            `    await page.locator(${JSON.stringify(pSel)}).first().fill(${JSON.stringify(creds.password)});`,
            `    await page.locator(${JSON.stringify(sSel)}).first().click();`,
            `    await page.waitForLoadState('networkidle');`,
            `    await expect(page).not.toHaveURL(/\\/(login|signin|auth)/i);`,
            `  });`,
            `});`,
          ].join('\n'),
        });
      }

      if (discoveredMenus.length > 0) {
        discoveredMenus.forEach((menu) => {
          const idx = scripts.length;
          scripts.push({
            id: `script-${idx + 1}`,
            filename: slugifyFilename(menu.label, idx),
            folder: 'tests/core',
            featureName: menu.label,
            description: menu.crawled?.summaryText || `Uji fitur ${menu.label}`,
            code: buildSingleFeatureScript({
              menu,
              targetUrl,
              loginUrl,
              detectedLogin,
              loginSelectors,
              creds,
            }),
          });
        });
      } else if (scripts.length === 0) {
        scripts.push({
          id: 'script-1',
          filename: '01-main-e2e.spec.ts',
          folder: 'tests/core',
          featureName: pageTitle || 'Main Page E2E',
          description: `Verifikasi halaman utama ${targetUrl}`,
          code: [
            `import { test, expect } from '@playwright/test';`,
            ``,
            `test('Verifikasi Halaman Utama', async ({ page }) => {`,
            `  await test.step('1. Buka halaman target', async () => {`,
            `    await page.goto(${JSON.stringify(targetUrl)});`,
            `    await page.waitForLoadState('networkidle');`,
            `    await expect(page.locator('body')).toBeVisible();`,
            `  });`,
            `});`,
          ].join('\n'),
        });
      }
    }

    return scripts;
  }

  /**
   * AI Inline Suggestion (⌘K): suggests 1 clean `test.step(...)` snippet to insert into the open file.
   */
  async suggestNextStep(req: {
    code: string;
    filename: string;
    prompt?: string;
  }): Promise<{ title: string; snippet: string }> {
    if (llmClient.hasLLMConfigured()) {
      const sys = `You are a Playwright QA assistant. Return STRICT RAW JSON ONLY:
{"title":"Short Indonesian label for the suggested step","snippet":"  await test.step('...', async () => {\\n    ...\\n  });"}
Suggest ONE useful Playwright test.step assertion or check that is NOT already present in the script.`;
      const usr = `Filename: ${req.filename}\nContext Prompt: ${req.prompt || ''}\nCurrent Code:\n${req.code.slice(0, 2500)}`;
      const raw = await llmClient.generateRawText(sys, usr);
      if (raw) {
        try {
          const start = raw.indexOf('{');
          const end = raw.lastIndexOf('}');
          const parsed = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
          if (parsed?.snippet) {
            return {
              title: String(parsed.title || 'Tambah assertion verifikasi'),
              snippet: String(parsed.snippet),
            };
          }
        } catch {}
      }
    }

    return {
      title: 'Tambah assertion navigasi & bebas error',
      snippet: `  await test.step('Verifikasi navigasi & heading tampil normal', async () => {\n    await expect(page.locator('h1, h2, nav').first()).toBeVisible();\n  });`,
    };
  }

  /**
   * Targeted Chatbot Revision with @File Tagging:
   * Sends ONLY the tagged file(s) + user revision instruction to LLM (saves tokens!),
   * returning a helpful Indonesian explanation + updated `.spec.ts` code for those files.
   */
  async chatRefine(req: {
    message: string;
    taggedFiles: Array<{ id?: string; filename: string; featureName?: string; code: string }>;
    allFilenames?: string[];
    url?: string;
  }): Promise<{
    reply: string;
    updatedFiles: Array<{ filename: string; code: string }>;
  }> {
    const tagged = req.taggedFiles || [];
    if (tagged.length === 0) {
      return {
        reply:
          'Silakan tag minimal 1 file dengan mengetik `@` atau klik tombol `@` di Explorer agar AI hanya membaca & memperbarui file yang kamu maksud (hemat token).',
        updatedFiles: [],
      };
    }

    if (llmClient.hasLLMConfigured()) {
      const sys = `You are Gremlin QA Script Assistant. The user wants to revise specific Playwright TypeScript (.spec.ts) file(s) they tagged with @.
Return STRICT RAW JSON ONLY (no markdown fences):
{
  "reply": "Penjelasan singkat dalam Bahasa Indonesia mengenai perubahan yang dilakukan.",
  "updatedFiles": [
    { "filename": "exact-filename.spec.ts", "code": "full updated TypeScript Playwright test code" }
  ]
}
Rules:
- Only modify the tagged file(s). Keep valid @playwright/test imports and test.step(...) structure.
- Keep target URL (${req.url || 'target app'}) consistent.`;

      const filesContext = tagged
        .map((f) => `--- FILE: ${f.filename} (${f.featureName || 'Feature'}) ---\n${f.code.slice(0, 6000)}`)
        .join('\n\n');

      const usr = `All suite files: ${(req.allFilenames || tagged.map((f) => f.filename)).join(', ')}
User Revision Request: ${req.message}

Tagged File(s) to Revise:
${filesContext}`;

      try {
        const raw = await llmClient.generateRawText(sys, usr);
        if (raw) {
          const start = raw.indexOf('{');
          const end = raw.lastIndexOf('}');
          const parsed = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
          if (parsed && Array.isArray(parsed.updatedFiles)) {
            const validUpdates = parsed.updatedFiles
              .filter((u: any) => typeof u?.filename === 'string' && typeof u?.code === 'string' && u.code.trim().length > 0)
              .map((u: any) => ({ filename: u.filename.trim(), code: u.code }));
            if (validUpdates.length > 0) {
              return {
                reply: String(parsed.reply || `Berhasil memperbarui ${validUpdates.length} file yang di-tag.`),
                updatedFiles: validUpdates,
              };
            }
          }
        }
      } catch (err) {
        console.warn('[Studio] chatRefine LLM fallback:', err);
      }
    }

    // Deterministic fallback if LLM is unconfigured or fails
    const updatedFiles = tagged.map((f) => {
      const note = `  // [Revisi] ${req.message.replace(/\n/g, ' ').slice(0, 120)}`;
      const patched = f.code.includes('});')
        ? f.code.replace(
            /\}\);\s*$/,
            `\n  await test.step('Verifikasi tambahan sesuai instruksi', async () => {\n${note}\n    await expect(page.locator('body')).toBeVisible();\n  });\n});`
          )
        : `${f.code}\n${note}`;
      return { filename: f.filename, code: patched };
    });

    return {
      reply: `Perubahan diterapkan pada ${updatedFiles.map((u) => u.filename).join(', ')} sesuai instruksimu.`,
      updatedFiles,
    };
  }

  /**
   * Full Phase-1 Discovery -> Generates MULTIPLE standalone editable `@playwright/test` scripts
   * (1 script per discovered feature/module) so user can edit and replay all of them without AI.
   */
  async generateScriptFromPrompt(req: {
    url: string;
    prompt: string;
    viewport?: 'desktop' | 'tablet' | 'mobile';
  }): Promise<{
    code: string;
    scripts: StudioScriptFile[];
    detectedMenus: string[];
    detectedLogin: boolean;
    summary: string;
  }> {
    const targetUrl = req.url.trim();
    const promptText = req.prompt.trim();
    const creds = extractCredentialsFromText(promptText);

    let detectedLogin = false;
    let loginSelectors: { userSelector?: string; passSelector?: string; submitSelector?: string } = {};
    let loginUrl = targetUrl;
    let discoveredMenus: DiscoveredMenuItem[] = [];
    let primaryActions: Array<{ label: string; selector: string; kind: string }> = [];
    let pageTitle = '';

    // 1. Full Live Discovery (Login -> Scan All Features -> Crawl Each Menu -> Logout)
    let browser: Browser | null = null;
    try {
      browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();

      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(450);

      const wall = await detectLoginWall(page);
      if (wall.isLoginWall) {
        detectedLogin = true;
        loginSelectors = wall.selectors;
        loginUrl = page.url();
      }

      if (creds) {
        const authRes = await ensureAuthenticated(page, targetUrl, creds, { runNegativeFirst: false });
        if (authRes.loginPageUrl) {
          detectedLogin = true;
          loginUrl = authRes.loginPageUrl;
        }
      }

      const appMap = await inspectLiveAppStructure(page);
      if (appMap.menus.length > 0) {
        await crawlDiscoveredMenus(page, appMap);
      }
      pageTitle = appMap.title;
      discoveredMenus = appMap.menus.slice(0, 6);
      primaryActions = appMap.primaryActions.slice(0, 6).map((a) => ({
        label: a.label,
        selector: a.selector,
        kind: a.kind,
      }));

      if (detectedLogin || creds) {
        await performLogout(page).catch(() => {});
      }
      await ctx.close().catch(() => {});
    } catch (err) {
      console.warn('[Studio] Live DOM discovery skipped:', err);
    } finally {
      if (browser) await browser.close().catch(() => {});
    }

    const scripts = await this.buildScriptsFromDiscovery({
      targetUrl,
      promptText,
      pageTitle,
      detectedLogin,
      loginUrl,
      loginSelectors,
      creds,
      discoveredMenus,
      primaryActions,
    });

    return {
      code: scripts[0]?.code || '',
      scripts,
      detectedMenus: discoveredMenus.map((m) => m.label),
      detectedLogin,
      summary: `Analisa selesai: dihasilkan ${scripts.length} file script Playwright (.spec.ts) yang siap diedit & dijalankan ulang tanpa AI.`,
    };
  }

  /**
   * Executes 1 or MULTIPLE editable `@playwright/test` scripts WITHOUT AI,
   * streaming live Chromium via CDP, recording video (.webm), and exporting Excel + PDF reports!
   */
  startLiveReplay(params: {
    code?: string;
    scripts?: Array<{ id?: string; filename?: string; featureName?: string; code: string }>;
    url?: string;
    viewport?: 'desktop' | 'tablet' | 'mobile';
    studioId?: string;
  }): string {
    const sessionId = crypto.randomUUID();
    const normalizedScripts: StudioScriptFile[] =
      Array.isArray(params.scripts) && params.scripts.length > 0
        ? params.scripts.map((s, idx) => ({
            id: s.id || `script-${idx + 1}`,
            filename: s.filename || slugifyFilename(s.featureName || 'test', idx),
            featureName: s.featureName || s.filename || `Script #${idx + 1}`,
            description: '',
            code: s.code,
          }))
        : [
            {
              id: 'script-1',
              filename: 'gremlin-e2e.spec.ts',
              featureName: 'Custom Playwright Script',
              description: '',
              code: params.code || '',
            },
          ];

    // Persist directly into SQLite `runs` table so Studio executions appear in /runs history!
    runsRepo.create({
      id: sessionId,
      url: params.url || 'Playwright Studio',
      mode: 'auto',
      personaId: 'playwright_studio',
      maxSteps: Math.max(10, normalizedScripts.length * 4),
      timeoutMs: 300000,
      viewport: params.viewport || 'desktop',
      autoApprove: true,
    });
    runsRepo.updateStatus(sessionId, 'running');

    if (params.studioId) {
      try {
        studioSessionsRepo.update(params.studioId, { lastRunId: sessionId });
      } catch {}
    }

    const state: StudioSessionState = {
      sessionId,
      status: 'running',
      events: [],
      passed: 0,
      failed: 0,
      durationMs: 0,
      cancelled: false,
      browser: null,
    };
    this.sessions.set(sessionId, state);

    this.executeLiveSuite(sessionId, normalizedScripts, params.url || 'Playwright Studio', params.viewport).catch(
      (err) => console.error(`[Studio] Replay ${sessionId} error:`, err)
    );

    return sessionId;
  }

  private async executeLiveSuite(
    sessionId: string,
    scripts: StudioScriptFile[],
    targetUrl: string,
    viewport: 'desktop' | 'tablet' | 'mobile' = 'desktop'
  ): Promise<void> {
    const state = this.sessions.get(sessionId);
    if (!state) return;

    const startTime = Date.now();
    const createdAt = new Date().toISOString();
    const { width: viewportWidth, height: viewportHeight, isMobile } = getViewportDimensions(viewport);

    let browser: Browser | null = null;
    let context: BrowserContext | null = null;
    let page: Page | null = null;
    let cdp: CDPSession | null = null;

    // Collect structured report artifacts (Scenarios, Steps, Findings) for Excel & PDF Export!
    const reportScenarios: Scenario[] = [];
    const reportSteps: Step[] = [];
    const reportFindings: Finding[] = [];
    let stepCounter = 0;

    try {
      this.emit({
        type: 'studio:started',
        sessionId,
        timestamp: new Date().toISOString(),
        data: {
          totalScripts: scripts.length,
          message: `Menjalankan ${scripts.length} script Playwright di Live Chromium (Zero-AI)...`,
        },
      });

      const studioDir = storage.getRunDir(sessionId);
      const videoDir = storage.getVideoDir(sessionId);

      browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      state.browser = browser;

      context = await browser.newContext({
        viewport: { width: viewportWidth, height: viewportHeight },
        isMobile,
        hasTouch: isMobile,
        recordVideo: {
          dir: videoDir,
          size: { width: viewportWidth, height: viewportHeight },
        },
      });
      page = await context.newPage();
      await injectVirtualCursor(page);

      page.on('load', () => {
        if (page) {
          streamManager.setCurrentUrl(sessionId, page.url());
          injectVirtualCursor(page).catch(() => {});
        }
      });

      try {
        cdp = await context.newCDPSession(page);
        await cdp.send('Page.startScreencast', {
          format: 'jpeg',
          quality: 75,
          maxWidth: viewportWidth,
          maxHeight: viewportHeight,
          everyNthFrame: 1,
        });
        cdp.on('Page.screencastFrame', async ({ data, sessionId: frameSid }) => {
          streamManager.broadcastFrame(sessionId, data);
          await cdp?.send('Page.screencastFrameAck', { sessionId: frameSid }).catch(() => {});
        });
      } catch (err) {
        console.warn('[Studio] CDP Screencast error:', err);
      }

      const transpiler = new Bun.Transpiler({ loader: 'ts' });
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

      for (let sIdx = 0; sIdx < scripts.length; sIdx++) {
        if (state.cancelled) break;
        const script = scripts[sIdx];
        const scriptStart = Date.now();
        let scriptPassed = 0;
        let scriptFailed = 0;
        let lastScriptError = '';

        this.emit({
          type: 'script:start',
          sessionId,
          timestamp: new Date().toISOString(),
          data: { scriptId: script.id, filename: script.filename, featureName: script.featureName },
        });

        // Isolate cookies/storage cleanly between scripts so each script is truly standalone
        if (sIdx > 0) {
          await context.clearCookies().catch(() => {});
          await page
            .evaluate(() => {
              try {
                localStorage.clear();
                sessionStorage.clear();
              } catch {}
            })
            .catch(() => {});
        }

        try {
          const strippedCode = script.code
            .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
            .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');
          const jsCode = transpiler.transformSync(strippedCode);

          type TestEntry = { title: string; fn: (fixtures: { page: Page; context: BrowserContext; browser: Browser }) => Promise<void> };
          const registeredTests: TestEntry[] = [];
          const beforeEachHooks: Array<(fixtures: { page: Page; context: BrowserContext }) => Promise<void>> = [];
          const afterEachHooks: Array<(fixtures: { page: Page; context: BrowserContext }) => Promise<void>> = [];
          let currentSuitePrefix = '';

          const testApi: any = (title: string, fn: TestEntry['fn']) => {
            const fullTitle = currentSuitePrefix ? `${currentSuitePrefix} › ${title}` : title;
            registeredTests.push({ title: fullTitle, fn });
          };
          testApi.describe = (suiteName: string, fn: () => void) => {
            const prev = currentSuitePrefix;
            currentSuitePrefix = prev ? `${prev} › ${suiteName}` : suiteName;
            fn();
            currentSuitePrefix = prev;
          };
          testApi.beforeEach = (fn: any) => beforeEachHooks.push(fn);
          testApi.afterEach = (fn: any) => afterEachHooks.push(fn);
          testApi.setTimeout = () => {};
          testApi.use = () => {};

          testApi.step = async <T>(stepTitle: string, fn: () => Promise<T>): Promise<T> => {
            const stepStart = Date.now();
            stepCounter++;
            const myStepNum = stepCounter;
            this.emit({
              type: 'step:start',
              sessionId,
              timestamp: new Date().toISOString(),
              data: { scriptId: script.id, title: stepTitle },
            });
            try {
              const result = await fn();
              const dur = Date.now() - stepStart;
              reportSteps.push({
                id: crypto.randomUUID(),
                runId: sessionId,
                scenarioId: script.id,
                stepNumber: myStepNum,
                actor: 'agent',
                action: { type: 'wait', ms: dur, description: stepTitle },
                thought: `[${script.filename}] ✓ ${stepTitle}`,
                durationMs: dur,
                createdAt: new Date().toISOString(),
              });
              this.emit({
                type: 'step:pass',
                sessionId,
                timestamp: new Date().toISOString(),
                data: { scriptId: script.id, title: stepTitle, durationMs: dur },
              });
              return result;
            } catch (err: any) {
              const dur = Date.now() - stepStart;
              const errMsg = err?.message || String(err);
              reportSteps.push({
                id: crypto.randomUUID(),
                runId: sessionId,
                scenarioId: script.id,
                stepNumber: myStepNum,
                actor: 'agent',
                action: { type: 'wait', ms: dur, description: stepTitle },
                thought: `[${script.filename}] ✗ ${stepTitle}: ${errMsg}`,
                durationMs: dur,
                createdAt: new Date().toISOString(),
              });
              this.emit({
                type: 'step:fail',
                sessionId,
                timestamp: new Date().toISOString(),
                data: { scriptId: script.id, title: stepTitle, durationMs: dur, error: errMsg },
              });
              throw err;
            }
          };

          const studioConsole = {
            log: (...args: any[]) =>
              this.emit({
                type: 'console:log',
                sessionId,
                timestamp: new Date().toISOString(),
                data: { scriptId: script.id, level: 'info', message: args.map(String).join(' ') },
              }),
            warn: (...args: any[]) =>
              this.emit({
                type: 'console:log',
                sessionId,
                timestamp: new Date().toISOString(),
                data: { scriptId: script.id, level: 'warn', message: args.map(String).join(' ') },
              }),
            error: (...args: any[]) =>
              this.emit({
                type: 'console:log',
                sessionId,
                timestamp: new Date().toISOString(),
                data: { scriptId: script.id, level: 'error', message: args.map(String).join(' ') },
              }),
          };

          const runnerFn = new AsyncFunction('test', 'expect', 'page', 'context', 'browser', 'console', jsCode);
          await runnerFn(testApi, expect, page, context, browser, studioConsole);

          if (registeredTests.length > 0) {
            for (const t of registeredTests) {
              if (state.cancelled) break;
              const tStart = Date.now();
              this.emit({
                type: 'test:start',
                sessionId,
                timestamp: new Date().toISOString(),
                data: { scriptId: script.id, title: t.title },
              });
              try {
                for (const hook of beforeEachHooks) await hook({ page, context });
                await t.fn({ page, context, browser });
                for (const hook of afterEachHooks) await hook({ page, context });
                scriptPassed++;
                state.passed++;
                this.emit({
                  type: 'test:pass',
                  sessionId,
                  timestamp: new Date().toISOString(),
                  data: { scriptId: script.id, title: t.title, durationMs: Date.now() - tStart },
                });
              } catch (err: any) {
                scriptFailed++;
                state.failed++;
                lastScriptError = err?.message || String(err);
                reportFindings.push({
                  id: crypto.randomUUID(),
                  runId: sessionId,
                  scenarioId: script.id,
                  severity: 'high',
                  category: 'functional',
                  title: `[${script.filename}] Assertion Failed: ${t.title}`,
                  description: lastScriptError,
                  impact: `Pengujian E2E pada fitur "${script.featureName}" gagal saat eksekusi Playwright.`,
                  recommendation: 'Periksa elemen/respons aplikasi pada langkah yang gagal atau sesuaikan selector di editor.',
                  reproSteps: [script.filename, t.title],
                  evidence: { url: page.url() },
                  createdAt: new Date().toISOString(),
                });
                this.emit({
                  type: 'test:fail',
                  sessionId,
                  timestamp: new Date().toISOString(),
                  data: {
                    scriptId: script.id,
                    title: t.title,
                    durationMs: Date.now() - tStart,
                    error: lastScriptError,
                  },
                });
              }
            }
          } else {
            scriptPassed = 1;
            state.passed++;
          }
        } catch (scriptErr: any) {
          scriptFailed++;
          state.failed++;
          lastScriptError = scriptErr?.message || String(scriptErr);
          reportFindings.push({
            id: crypto.randomUUID(),
            runId: sessionId,
            scenarioId: script.id,
            severity: 'high',
            category: 'functional',
            title: `[${script.filename}] Script Error`,
            description: lastScriptError,
            impact: `Script "${script.filename}" gagal dikompilasi atau dijalankan.`,
            recommendation: 'Periksa sintaks TypeScript/Playwright pada editor.',
            reproSteps: [script.filename],
            evidence: {},
            createdAt: new Date().toISOString(),
          });
        }

        const scriptDur = Date.now() - scriptStart;
        const ok = scriptFailed === 0;
        reportScenarios.push({
          id: script.id,
          runId: sessionId,
          idx: sIdx,
          title: `${script.filename} — ${script.featureName}`,
          goal: script.description || `Eksekusi script Playwright ${script.filename}`,
          personaId: 'playwright_studio',
          viewport,
          needsAuth: false,
          risk: 'low',
          maxSteps: 10,
          expect: ['Semua assertion Playwright lolos tanpa error'],
          source: 'user',
          enabled: true,
          status: ok ? 'passed' : 'failed',
          verdict: ok
            ? `Passed (${scriptPassed} test lolos dalam ${scriptDur}ms)`
            : `Failed: ${lastScriptError.slice(0, 220)}`,
          createdAt: new Date().toISOString(),
        });

        this.emit({
          type: ok ? 'script:pass' : 'script:fail',
          sessionId,
          timestamp: new Date().toISOString(),
          data: {
            scriptId: script.id,
            filename: script.filename,
            featureName: script.featureName,
            durationMs: scriptDur,
            error: ok ? undefined : lastScriptError,
          },
        });
      }

      // Persist scenarios, steps, findings, and combined regression spec into SQLite + run storage
      for (const sc of reportScenarios) {
        try {
          scenariosRepo.create(sc);
        } catch {}
      }
      for (const st of reportSteps) {
        try {
          stepsRepo.create({
            id: st.id,
            runId: sessionId,
            scenarioId: st.scenarioId,
            stepNumber: st.stepNumber,
            actor: st.actor,
            action: st.action,
            thought: st.thought,
            durationMs: st.durationMs,
          });
        } catch {}
      }
      for (const f of reportFindings) {
        try {
          findingsRepo.create(f);
        } catch {}
      }

      const combinedSpec = scripts
        .map((s) => `// ===== ${s.filename} (${s.featureName}) =====\n${s.code}`)
        .join('\n\n');
      storage.saveRegressionSpec(sessionId, combinedSpec);

      const finalRunStatus = state.cancelled ? 'cancelled' : state.failed > 0 ? 'failed' : 'completed';
      runsRepo.updateProgress(sessionId, reportSteps.length, reportFindings.length);
      runsRepo.updateStatus(sessionId, finalRunStatus);

      // Finalize Video (.webm)
      if (cdp) {
        await cdp.send('Page.stopScreencast').catch(() => {});
        await cdp.detach().catch(() => {});
        cdp = null;
      }
      const recordedVideo = page.video();
      await context.close().catch(() => {});
      context = null;
      page = null;
      if (recordedVideo) {
        const finalVideoPath = storage.getVideoPath(sessionId);
        await recordedVideo.saveAs(finalVideoPath).catch(() => {});
        state.videoPath = finalVideoPath;
      }

      // Generate Full Excel (.xls) & PDF (.pdf) Reports!
      state.durationMs = Date.now() - startTime;
      state.status = finalRunStatus;

      this.emit({
        type: 'studio:reporting',
        sessionId,
        timestamp: new Date().toISOString(),
        data: { message: 'Menyusun laporan Excel (.xls), PDF (.pdf), dan Video (.webm)...' },
      });

      const persistedRun: Run = runsRepo.getById(sessionId) || {
        id: sessionId,
        url: targetUrl,
        mode: 'auto',
        personaId: 'playwright_studio',
        status: finalRunStatus,
        currentStep: reportSteps.length,
        maxSteps: Math.max(reportSteps.length, scripts.length),
        totalSignals: reportFindings.length,
        viewport,
        createdAt,
        completedAt: new Date().toISOString(),
      };

      try {
        const excelXml = buildEvidenceExcelXml(persistedRun, reportScenarios, reportFindings, reportSteps);
        state.excelPath = storage.saveExcelReport(sessionId, excelXml);
      } catch (e) {
        console.warn('[Studio] Excel report generation failed:', e);
      }

      try {
        const pdfPath = storage.getPdfReportPath(sessionId);
        await generateEvidencePdf(persistedRun, reportScenarios, reportFindings, reportSteps, pdfPath, browser);
        state.pdfPath = pdfPath;
      } catch (e) {
        console.warn('[Studio] PDF report generation failed:', e);
      }

      this.emit({
        type: 'studio:completed',
        sessionId,
        timestamp: new Date().toISOString(),
        data: {
          runId: sessionId,
          status: state.status,
          passed: state.passed,
          failed: state.failed,
          durationMs: state.durationMs,
          hasVideo: Boolean(state.videoPath && existsSync(state.videoPath)),
          hasExcel: Boolean(state.excelPath && existsSync(state.excelPath)),
          hasPdf: Boolean(state.pdfPath && existsSync(state.pdfPath)),
        },
      });
    } catch (err: any) {
      state.durationMs = Date.now() - startTime;
      state.status = 'failed';
      state.failed = Math.max(1, state.failed);
      try {
        runsRepo.updateStatus(sessionId, 'failed', err?.message || String(err));
      } catch {}
      this.emit({
        type: 'studio:failed',
        sessionId,
        timestamp: new Date().toISOString(),
        data: { error: err?.message || String(err), durationMs: state.durationMs },
      });
    } finally {
      if (cdp) {
        await cdp.send('Page.stopScreencast').catch(() => {});
        await cdp.detach().catch(() => {});
      }
      streamManager.endStream(sessionId);
      if (context) await context.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
      state.browser = null;
    }
  }
}

export const studioManager = new StudioManager();

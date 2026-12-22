import { describe, expect, it } from 'bun:test';
import { crawlDiscoveredMenus, type AppStructureMap } from '../src/agent/appAnalyzer';
import { runMigrations } from '../src/db/migrate';
import { studioSessionsRepo } from '../src/db/repo/studioSessions';
import { studioRoutes } from '../src/routes/studio';

runMigrations();

describe('Studio routes (Chatbot & @File Tagging)', () => {
  it('returns helpful prompt when chat-refine is called with no tagged files', async () => {
    const req = new Request('http://localhost/studio/chat-refine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Tambah validasi form kosong',
        taggedFiles: [],
        allFilenames: ['01-main-e2e.spec.ts'],
      }),
    });

    const res = await studioRoutes.handle(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { reply: string; updatedFiles: any[] };
    expect(data.updatedFiles).toEqual([]);
    expect(data.reply).toContain('@');
  });

  it('revises only the tagged file(s) via chat-refine', async () => {
    const req = new Request('http://localhost/studio/chat-refine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Pastikan tombol submit terlihat',
        url: 'http://localhost:3002',
        allFilenames: ['01-auth-login.spec.ts', '02-projects.spec.ts'],
        taggedFiles: [
          {
            id: 'script-2',
            filename: '02-projects.spec.ts',
            featureName: 'Projects',
            code: `import { test, expect } from '@playwright/test';\ntest('Projects', async ({ page }) => {\n  await page.goto('http://localhost:3002/projects');\n});`,
          },
        ],
      }),
    });

    const res = await studioRoutes.handle(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      reply: string;
      updatedFiles: Array<{ filename: string; code: string }>;
    };
    expect(data.updatedFiles.length).toBe(1);
    expect(data.updatedFiles[0].filename).toBe('02-projects.spec.ts');
    expect(data.updatedFiles[0].code).toContain('test(');
  });

  it('returns 404 instead of 500 when stream frame is not yet available', async () => {
    const req = new Request('http://localhost/studio/non-existent-id/stream/frame');
    const res = await studioRoutes.handle(req);
    expect(res.status).toBe(404);
  });

  it('persists and retrieves studio sessions for unique URL /studio/[id] history', async () => {
    const id = `gen-test-${Date.now()}`;
    studioSessionsRepo.create({
      id,
      url: 'http://localhost:3002',
      prompt: 'Test login and dashboard',
      viewport: 'desktop',
      status: 'ready',
      scripts: [{ id: 's1', filename: '01-main.spec.ts', featureName: 'Main', description: '', code: 'test()' }],
      messages: [{ id: 'm1', role: 'user', content: 'Test login', timestamp: '14:00' }],
    });

    const getRes = await studioRoutes.handle(new Request(`http://localhost/studio/sessions/${id}`));
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as any;
    expect(fetched.id).toBe(id);
    expect(fetched.scripts.length).toBe(1);

    const listRes = await studioRoutes.handle(new Request('http://localhost/studio/sessions'));
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as any[];
    expect(list.some((item) => item.id === id)).toBe(true);
  });

  it('skips slow/stuck menu via perMenuTimeoutMs without losing remaining menus', async () => {
    const fakePage: any = {
      url: () => 'http://localhost:3002/dashboard',
      title: async () => 'Fast Page',
      goto: async (target: string) => {
        if (target.includes('/slow')) {
          await new Promise((r) => setTimeout(r, 400));
        }
        return { status: () => 200 };
      },
      waitForTimeout: async () => {},
      evaluate: async () => ({
        formsCount: 1,
        editableInputs: 2,
        createActions: ['Tambah'],
        tabs: [],
        hasTableOrList: true,
        hasSearch: false,
      }),
    };

    const appMap: AppStructureMap = {
      url: 'http://localhost:3002/dashboard',
      origin: 'http://localhost:3002',
      title: 'App',
      isLoginPage: false,
      menus: [
        { label: 'Slow Feature', href: '/slow', selector: 'a[href="/slow"]', source: 'sidebar' },
        { label: 'Fast Feature', href: '/fast', selector: 'a[href="/fast"]', source: 'sidebar' },
      ],
      sampleItems: [],
      primaryActions: [],
      formsCount: 0,
      inputsCount: 0,
      tablesOrListsCount: 0,
      hasSearch: false,
      pageSummary: '',
    };

    const progress: string[] = [];
    const result = await crawlDiscoveredMenus(
      fakePage,
      appMap,
      (label, _idx, _total, summary) => progress.push(`${label}:${summary}`),
      { perMenuTimeoutMs: 150, totalBudgetMs: 2000, maxMenus: 10 }
    );

    expect(result.menus.length).toBe(2);
    expect(result.menus.some((m) => m.label === 'Fast Feature' && m.crawled)).toBe(true);
    expect(progress.some((p) => p.includes('Slow Feature') && p.includes('lambat'))).toBe(true);
  });
});

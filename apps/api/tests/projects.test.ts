import { describe, expect, it } from 'bun:test';
import { resolveLocatorWithHealing } from '../src/agent/healing';
import { buildPerMenuScenarios, isDataRecordHref } from '../src/agent/appAnalyzer';
import { generateOnePromptTasks } from '../src/agent/onePromptGenerator';
import { runMigrations } from '../src/db/migrate';
import {
  datasetsRepo,
  envProfilesRepo,
  parseCsvRows,
  projectsRepo,
  testCasesRepo,
  testObjectsRepo,
  testSuitesRepo,
} from '../src/db/repo/projects';
import { interpolateAction, interpolateTemplate } from '../src/lib/dataRunner';
import { compileTestCaseToPlaywright, parsePlaywrightCodeToSteps } from '../src/report/codeSync';
import { buildEvidenceExcelXml, buildEvidenceHtml, buildEvidenceMarkdown } from '../src/report/evidenceReport';
import { exportRegressionSpec } from '../src/report/exportSpec';

runMigrations();

describe('Plan 1: Katalon-Style Hierarchy, Self-Healing, Dual-Mode & Data-Driven', () => {
  it('should manage Project -> EnvProfile -> TestObject -> Dataset -> TestCase -> TestSuite lifecycle', () => {
    const project = projectsRepo.create({
      name: `Test Project ${Date.now()}`,
      baseUrl: 'http://localhost:3002',
      description: 'Unit test project',
    });

    // Default env profile auto-created
    const profiles = envProfilesRepo.listByProject(project.id);
    expect(profiles.length).toBe(1);
    expect(profiles[0].isDefault).toBe(true);

    // Add staging profile
    const staging = envProfilesRepo.create({
      projectId: project.id,
      name: 'staging',
      baseUrl: 'https://staging.glitchmart.local',
      variables: { COUPON: 'DISCOUNT99' },
    });
    expect(staging.variables.COUPON).toBe('DISCOUNT99');

    // Add Object Repository entry
    const obj = testObjectsRepo.create({
      projectId: project.id,
      name: 'btn_checkout',
      primarySelector: '#old-checkout-btn',
      fallbackSelectors: ['#btn-checkout-submit', 'button:has-text("Place Order")'],
      attributes: { tagName: 'button', text: 'Place Order' },
    });
    expect(obj.fallbackSelectors.length).toBe(2);

    // Add CSV Dataset
    const ds = datasetsRepo.create({
      projectId: project.id,
      name: 'Checkout Users CSV',
      format: 'csv',
      rawContent: 'email,coupon\nalice@example.com,SAVE10\nbob@example.com,DISCOUNT99',
    });
    expect(ds.rows.length).toBe(2);
    expect(ds.rows[1].coupon).toBe('DISCOUNT99');

    // Add Test Case bound to Dataset
    const tc = testCasesRepo.create({
      projectId: project.id,
      title: 'Checkout Flow',
      datasetId: ds.id,
      steps: [
        {
          id: 's1',
          order: 1,
          action: { type: 'click', selector: '#old-checkout-btn' },
          objectId: obj.id,
        },
      ],
    });
    expect(tc.steps.length).toBe(1);

    // Add Test Suite
    const suite = testSuitesRepo.create({
      projectId: project.id,
      name: 'Smoke Suite',
      envProfileId: staging.id,
      testCaseIds: [tc.id],
    });
    expect(suite.testCaseIds).toEqual([tc.id]);

    // Cascade delete project
    expect(projectsRepo.delete(project.id)).toBe(true);
    expect(projectsRepo.getById(project.id)).toBeNull();
    expect(testCasesRepo.getById(tc.id)).toBeNull();
    expect(testSuitesRepo.getById(suite.id)).toBeNull();
  });

  it('should compile Dual-Mode Step Table with Object Repository & extended E2E actions into Playwright code', () => {
    const code = compileTestCaseToPlaywright(
      {
        title: 'Advanced E2E Flow',
        steps: [
          {
            id: '1',
            order: 1,
            objectId: 'obj-1',
            action: { type: 'click', selector: '#raw' },
          },
          {
            id: '2',
            order: 2,
            action: { type: 'upload_file', selector: 'input[type="file"]', filePath: './receipt.pdf' },
          },
          {
            id: '3',
            order: 3,
            action: { type: 'handle_dialog', response: 'accept' },
          },
          {
            id: '4',
            order: 4,
            action: {
              type: 'iframe_action',
              frameSelector: 'iframe#payment',
              innerAction: 'type',
              selector: '#card',
              text: '4242',
            },
          },
          {
            id: '5',
            order: 5,
            action: { type: 'drag_and_drop', sourceSelector: '#item-1', targetSelector: '#cart-zone' },
            assertion: 'Order Confirmed',
          },
        ],
      },
      'http://localhost:3002',
      [
        {
          id: 'obj-1',
          projectId: 'p1',
          name: 'btn_buy',
          primarySelector: '#btn-buy-now',
          fallbackSelectors: [],
          attributes: {},
        },
      ]
    );

    expect(code).toContain(`page.locator("#btn-buy-now").first().click()`);
    expect(code).toContain(`setInputFiles("./receipt.pdf")`);
    expect(code).toContain(`page.once('dialog'`);
    expect(code).toContain(`frameLocator("iframe#payment")`);
    expect(code).toContain(`dragAndDrop("#item-1", "#cart-zone")`);
    expect(code).toContain(`toContainText("Order Confirmed")`);
  });

  it('should self-heal a broken primary selector using fallback selector and persist to DB', async () => {
    const project = projectsRepo.create({
      name: `Heal Test ${Date.now()}`,
      baseUrl: 'http://localhost:3002',
    });
    const obj = testObjectsRepo.create({
      projectId: project.id,
      name: 'btn_submit',
      primarySelector: '#broken-id',
      fallbackSelectors: ['#working-id'],
    });

    const mockPage = {
      locator: (sel: string) => ({
        first: () => ({
          waitFor: async () => {
            if (sel === '#working-id') return;
            throw new Error(`Selector ${sel} not visible`);
          },
        }),
      }),
    } as any;

    const { healResult } = await resolveLocatorWithHealing(mockPage, '#broken-id', {
      objectId: obj.id,
      timeoutMs: 100,
    });

    expect(healResult.healed).toBe(true);
    expect(healResult.usedSelector).toBe('#working-id');
    expect(healResult.strategy).toBe('fallback');

    const updatedObj = testObjectsRepo.getById(obj.id)!;
    expect(updatedObj.primarySelector).toBe('#working-id');
    expect(updatedObj.fallbackSelectors).toContain('#broken-id');
    expect(updatedObj.lastHealedAt).not.toBeNull();

    // Verify self-healing audit log was persisted
    const healLogs = testObjectsRepo.listHealLogs(project.id);
    expect(healLogs.length).toBe(1);
    expect(healLogs[0].originalSelector).toBe('#broken-id');
    expect(healLogs[0].newSelector).toBe('#working-id');
    expect(healLogs[0].strategy).toBe('fallback');

    projectsRepo.delete(project.id);
  });

  it('should interpolate Data-Driven CSV/Env variables cleanly', () => {
    const rows = parseCsvRows('name,email\n"Budi, Jr",budi@test.com');
    expect(rows[0].name).toBe('Budi, Jr');
    expect(rows[0].email).toBe('budi@test.com');

    const str = interpolateTemplate(
      '{{env.BASE_URL}}/users?email={{row.email}}&name={{name}}',
      { BASE_URL: 'https://app.test' },
      rows[0]
    );
    expect(str).toBe('https://app.test/users?email=budi@test.com&name=Budi, Jr');

    const action = interpolateAction(
      {
        id: 'st-1',
        order: 1,
        action: { type: 'type', selector: '#email', text: '' },
        value: '{{row.email}}',
      },
      {},
      rows[0]
    );
    expect((action as any).text).toBe('budi@test.com');
  });

  it('should generate full structured QA tasks from One-Prompt Mode by test type', async () => {
    const e2ePlan = await generateOnePromptTasks({
      url: 'http://localhost:3002',
      prompt: 'Test login dan checkout keranjang dengan kupon DISCOUNT99',
      testType: 'functional_e2e',
    });

    expect(e2ePlan.tasks.length).toBeGreaterThanOrEqual(3);
    expect(e2ePlan.testType).toBe('functional_e2e');
    expect(e2ePlan.tasks.some((t) => t.category.includes('E2E'))).toBe(true);
    expect(e2ePlan.tasks.some((t) => t.needsAuth)).toBe(true);

    const fullPlan = await generateOnePromptTasks({
      url: 'http://localhost:3002',
      prompt: 'Audit menyeluruh aplikasi GlitchMart',
      testType: 'full_suite',
    });

    expect(fullPlan.tasks.length).toBeGreaterThanOrEqual(7);
  });

  it('should build HTML and Markdown test evidence reports with tested scenarios list', () => {
    const mockRun: any = {
      id: 'run-evidence-1234',
      url: 'http://localhost:3002',
      personaId: 'gremlin',
      viewport: 'desktop',
      status: 'completed',
      createdAt: '2026-12-11T15:00:00Z',
    };
    const mockScenarios: any[] = [
      {
        id: 'sc-1',
        title: 'Checkout Flow E2E',
        goal: 'Uji checkout sampai sukses',
        risk: 'medium',
        status: 'failed',
        verdict: 'HTTP 500 pada kupon DISCOUNT99',
        expect: ['Tidak ada HTTP 500'],
      },
    ];
    const mockFindings: any[] = [
      {
        id: 'f-1',
        title: 'HTTP 500 Coupon Crash',
        severity: 'CRITICAL',
        category: 'network',
        description: 'Server crash saat kupon DISCOUNT99 dipakai',
        firstDetectedStep: 3,
        reproductionSteps: ['Masukkan DISCOUNT99', 'Klik Apply'],
        suggestedFix: 'Tambahkan null check di /api/coupon',
      },
    ];
    const mockSteps: any[] = [
      {
        stepNumber: 1,
        action: { type: 'click', selector: '#btn-checkout' },
        thought: 'Klik tombol checkout',
        durationMs: 120,
      },
    ];

    const md = buildEvidenceMarkdown(mockRun, mockScenarios, mockFindings, mockSteps);
    expect(md).toContain('Checkout Flow E2E');
    expect(md).toContain('HTTP 500 Coupon Crash');
    expect(md).toContain('#btn-checkout');
    expect(md).toContain('AI Decision Engine');
    expect(md).toContain('Deterministic CheckSpec');

    const html = buildEvidenceHtml(mockRun, mockScenarios, mockFindings, mockSteps);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Checkout Flow E2E');
    expect(html).toContain('HTTP 500 Coupon Crash');
    expect(html).toContain('Deterministic CheckSpec');
  });

  it('should safely escape quotes and support extended E2E actions in exportRegressionSpec', () => {
    const runId = `spec-escape-${Date.now()}`;
    const spec = exportRegressionSpec(
      runId,
      'http://localhost:3002',
      [
        {
          id: 'st-1',
          runId,
          stepNumber: 1,
          actor: 'agent',
          action: { type: 'click', selector: `button:has-text("It's Free")` },
          thought: 'Click button with apostrophe',
          durationMs: 100,
          createdAt: new Date().toISOString(),
        },
        {
          id: 'st-2',
          runId,
          stepNumber: 2,
          actor: 'agent',
          action: { type: 'upload_file', selector: 'input[type="file"]', filePath: './demo.pdf' },
          thought: 'Upload receipt',
          durationMs: 100,
          createdAt: new Date().toISOString(),
        },
        {
          id: 'st-3',
          runId,
          stepNumber: 3,
          actor: 'agent',
          action: { type: 'drag_and_drop', sourceSelector: '#a', targetSelector: '#b' },
          thought: 'Drag card',
          durationMs: 100,
          createdAt: new Date().toISOString(),
        },
      ],
      []
    );

    expect(spec).toContain(`page.locator("button:has-text(\\"It's Free\\")").first().click()`);
    expect(spec).toContain(`setInputFiles("./demo.pdf")`);
    expect(spec).toContain(`dragAndDrop("#a", "#b")`);
    expect(spec).not.toContain('Unsupported action');
  });

  it('should round-trip Playwright code to Step Table while flagging custom unparsed lines', () => {
    const sampleCode = `
import { test, expect } from '@playwright/test';
test('Complex E2E', async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.locator("#btn-buy").first().click();
  await page.locator('input[type="file"]').first().setInputFiles("./doc.pdf");
  await page.frameLocator("iframe#pay").locator("#card").first().fill("4242");
  await page.dragAndDrop("#src", "#dst");
  const customCheck = await page.evaluate(() => window.location.href);
});
`;
    const parsed = parsePlaywrightCodeToSteps(sampleCode);
    expect(parsed.steps.length).toBe(4);
    expect(parsed.steps[0].action.type).toBe('click');
    expect(parsed.steps[1].action.type).toBe('upload_file');
    expect(parsed.steps[2].action.type).toBe('iframe_action');
    expect(parsed.steps[3].action.type).toBe('drag_and_drop');
    expect(parsed.unparsedLines.length).toBe(1);
    expect(parsed.unparsedLines[0]).toContain('customCheck');
  });

  it('should not generate invalid/dummy login test steps when inline credentials are provided', async () => {
    const plan = await generateOnePromptTasks({
      url: 'https://protask.rexensoft.com/login',
      prompt: 'Uji login dan semua fitur board kanban. email: qa@rexensoft.com password: secret123',
      testType: 'functional',
      language: 'id',
    });

    expect(plan.detectedCredentials?.username).toBe('qa@rexensoft.com');
    const authTask = plan.tasks.find((t) => t.category === 'Authentication & Session E2E');
    expect(authTask).toBeDefined();
    expect(authTask!.goal).not.toContain('kredensial salah');
    expect(authTask!.goal).toContain('qa@rexensoft.com');
    expect(authTask!.stepByStep.join(' ')).not.toContain('tidak valid');
  });

  it('should build concrete per-menu scenarios from discovered live app structure without redundant login tasks', async () => {
    const result = await buildPerMenuScenarios({
      runId: 'run-menu-test',
      authenticated: true,
      viewport: 'desktop',
      personaId: 'gremlin',
      startIdx: 2,
      userPrompt: 'Uji seluruh menu dan fitur board kanban pada protask.rexensoft.com',
      appMap: {
        url: 'https://protask.rexensoft.com/dashboard',
        origin: 'https://protask.rexensoft.com',
        pathname: '/dashboard',
        title: 'ProTask Dashboard',
        headings: ['Dashboard', 'Active Projects'],
        menus: [
          { label: 'Dashboard', href: '/dashboard', selector: 'a[href="/dashboard"]', source: 'sidebar', isCurrent: true },
          { label: 'Projects', href: '/projects', selector: 'a[href="/projects"]', source: 'sidebar', isCurrent: false },
          { label: 'Board', href: '/board', selector: 'a[href="/board"]', source: 'sidebar', isCurrent: false },
          { label: 'Settings', href: '/settings', selector: 'a[href="/settings"]', source: 'sidebar', isCurrent: false },
        ],
        primaryActions: [{ label: '+ New Project', selector: 'button:has-text("+ New Project")', kind: 'create' }],
        formsCount: 0,
        inputsCount: 1,
        tablesOrListsCount: 1,
        hasSearch: true,
        pageSummary: 'Dashboard showing active projects and tasks',
      },
    });

    expect(result.discoveredMenuLabels).toEqual(['Dashboard', 'Projects', 'Board', 'Settings']);
    expect(result.scenarios.length).toBeGreaterThanOrEqual(3);
    // Should not generate redundant login scenarios when already authenticated
    for (const sc of result.scenarios) {
      expect(sc.title.toLowerCase()).not.toContain('login');
      expect(sc.needsAuth).toBe(true);
    }
    expect(result.testPlan.phases.some((p) => p.includes('Deep App Analysis'))).toBe(true);
  });

  it('should build a 4-sheet Excel SpreadsheetML workbook for Phase 3 reporting', () => {
    const excelXml = buildEvidenceExcelXml(
      {
        id: 'run-xls-001',
        url: 'https://protask.rexensoft.com',
        mode: 'auto',
        personaId: 'gremlin',
        status: 'completed',
        currentStep: 4,
        maxSteps: 10,
        totalSignals: 0,
        viewport: 'desktop',
        createdAt: '2026-12-14T17:00:00Z',
        completedAt: '2026-12-14T17:01:00Z',
      },
      [
        {
          id: 'sc-1',
          runId: 'run-xls-001',
          idx: 0,
          title: '[Menu: Projects] Uji Fitur',
          goal: 'Uji create project',
          personaId: 'gremlin',
          viewport: 'desktop',
          needsAuth: true,
          risk: 'low',
          maxSteps: 6,
          expect: ['Project tersimpan'],
          source: 'ai',
          enabled: true,
          status: 'passed',
          verdict: 'Passed',
          createdAt: '2026-12-14T17:00:00Z',
        },
      ],
      [],
      []
    );

    expect(excelXml).toContain('<?mso-application progid="Excel.Sheet"?>');
    expect(excelXml).toContain('<Worksheet ss:Name="Ringkasan">');
    expect(excelXml).toContain('<Worksheet ss:Name="Skenario &amp; Fitur">');
    expect(excelXml).toContain('<Worksheet ss:Name="Temuan Bug">');
    expect(excelXml).toContain('<Worksheet ss:Name="Log Langkah">');
    expect(excelXml).toContain('[Menu: Projects] Uji Fitur');
  });

  it('should distinguish top-level feature routes (fitur) from individual data record URLs (isi fitur)', () => {
    // Top-level features (fitur / modul) -> false
    expect(isDataRecordHref('/dashboard')).toBe(false);
    expect(isDataRecordHref('/projects')).toBe(false);
    expect(isDataRecordHref('/tasks')).toBe(false);
    expect(isDataRecordHref('/settings/profile')).toBe(false);

    // Individual data records (isi fitur) -> true
    expect(isDataRecordHref('/projects/42')).toBe(true);
    expect(isDataRecordHref('/tasks/550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isDataRecordHref('/projects/cm4x91a8b0001xyz')).toBe(true);
    expect(isDataRecordHref('/projects/website-redesign-123')).toBe(true);
    expect(isDataRecordHref('/tasks?id=99')).toBe(true);
  });
});

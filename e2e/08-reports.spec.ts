import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate, seedTestCase, seedBug, seedDiscoveryPage } from './helpers';

test.describe('Reports & KPI Page', () => {

  test.beforeEach(async ({ page }) => {
    // Seed some test data to generate KPI
    await seedTestCase(page, { id: 'RPT-TC-001', scenario: 'Login test', refRequirement: 'PRD-FR01', status: 'Pass', approval: 'Approved', automationStatus: 'Automated' });
    await seedTestCase(page, { id: 'RPT-TC-002', scenario: 'Checkout test', refRequirement: 'PRD-FR04', status: 'Fail', approval: 'Approved' });
    await seedTestCase(page, { id: 'RPT-TC-003', scenario: 'Cart test', refRequirement: 'PRD-FR01', status: 'Pass', approval: 'Approved' });
    await seedBug(page, { id: 'RPT-BUG-001', title: 'Checkout bug', severity: 'Critical', priority: 'P1', status: 'Open', agingDays: 2 });
    await seedDiscoveryPage(page, { path: '/home', label: 'Home', elements: 20, status: 'mapped' });
    await ensureAuthAndNavigate(page, '/reports');
  });

  test('Page renders with correct title', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Reports & KPI' })).toBeVisible();
    await expect(page.getByText('SOP §15')).toBeVisible();
  });

  test('Export PDF button is present', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Export PDF' })).toBeVisible();
  });

  test('Three tabs are visible', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'KPI Metrics' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Quality Gates' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Traceability Matrix' })).toBeVisible();
  });

  test('KPI Metrics tab shows ring charts and metrics table', async ({ page }) => {
    // Ring charts
    const rings = page.locator('.ring-chart');
    expect(await rings.count()).toBeGreaterThanOrEqual(1);

    // Status chips in table
    await expect(page.locator('.chip:text-is("On Target")').first()).toBeVisible();
  });

  test('Quality Gates tab shows gate checklist', async ({ page }) => {
    await page.getByRole('button', { name: 'Quality Gates' }).click();

    await expect(page.getByText('Quality Gate Checklist (SOP §16)')).toBeVisible();
    await expect(page.locator('td:text-is("G1 — Discovery Ready")')).toBeVisible();
    await expect(page.locator('td:text-is("G2 — Test Design Ready")')).toBeVisible();
    await expect(page.locator('td:text-is("G3 — Automation Ready")')).toBeVisible();
    await expect(page.locator('td:text-is("G4 — Execution Ready")')).toBeVisible();
    await expect(page.locator('td:text-is("G5 — Release Gate")')).toBeVisible();
    await expect(page.locator('td:text-is("G6 — Maintenance Ready")')).toBeVisible();

    // At least pending gates should exist
    await expect(page.locator('.gate-pending').first()).toBeVisible();
  });

  test('Traceability Matrix tab shows requirement mapping', async ({ page }) => {
    await page.getByRole('button', { name: 'Traceability Matrix' }).click();

    // Table headers
    await expect(page.locator('th:text-is("Requirement")')).toBeVisible();
    await expect(page.locator('th:text-is("Test Cases")')).toBeVisible();
    await expect(page.locator('th:text-is("Coverage")')).toBeVisible();

    // Seeded requirement
    await expect(page.locator('td:text-is("PRD-FR01")')).toBeVisible();
    await expect(page.locator('td:text-is("PRD-FR04")')).toBeVisible();

    // Summary cards
    await expect(page.getByText('Total Requirements')).toBeVisible();
    await expect(page.getByText('Avg Coverage')).toBeVisible();
  });

  test('Progress bars in traceability show coverage', async ({ page }) => {
    await page.getByRole('button', { name: 'Traceability Matrix' }).click();
    const progressBars = page.locator('.progress-bar');
    expect(await progressBars.count()).toBeGreaterThanOrEqual(1);
  });
});

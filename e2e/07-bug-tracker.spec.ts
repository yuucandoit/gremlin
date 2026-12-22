import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate, seedBug } from './helpers';

const MOCK_BUGS = [
  {
    id: 'BUG-2026-041',
    title: 'Kalkulasi diskon kupon ganda salah — total tidak terpotong sesuai aturan stackable',
    module: 'Checkout / Diskon',
    severity: 'Critical',
    priority: 'P1',
    status: 'Open',
    environment: 'Staging v2.4.1-rc3',
    browser: 'Chrome 120 / Desktop',
    reportedBy: 'Playwright CI (Auto)',
    reportedDate: '2026-12-17',
    assignedTo: 'Tim Backend',
    stepsToReproduce: '1. Login. 2. Tambah 2 item promo ke keranjang.',
    expectedBehavior: 'Total = Rp180.000',
    actualBehavior: 'Total = Rp200.000',
    evidence: 'trace-pay-014.zip',
    relatedTestCase: 'WEB-PAY-014',
    rootCause: 'Kupon kedua tidak di-apply di backend.',
    agingDays: 1,
    tags: ['checkout', 'coupon', 'regression'],
    notes: 'Impact: revenue leakage.',
  },
  {
    id: 'BUG-2026-038',
    title: 'Dead click pada tombol Tambah ke Keranjang di halaman product detail mobile view',
    module: 'Product Detail',
    severity: 'Major',
    priority: 'P2',
    status: 'In Progress',
    reportedBy: 'Gremlin Chaos Agent',
    assignedTo: 'Dani (Frontend)',
    agingDays: 3,
    tags: ['mobile', 'dead-click', 'ux'],
  },
  {
    id: 'BUG-2026-035',
    title: 'HTTP 500 pada endpoint /api/cart saat item stok habis dihapus dari keranjang',
    module: 'Cart / API',
    severity: 'Major',
    priority: 'P2',
    status: 'Fixed',
    retestResult: 'Pass',
    agingDays: 0,
    tags: ['api', 'cart', '500-error'],
  },
  {
    id: 'BUG-2026-029',
    title: 'Typo label Konfirmsi pada halaman checkout',
    module: 'Checkout / UI',
    severity: 'Trivial',
    priority: 'P4',
    status: 'Closed',
    agingDays: 0,
    tags: ['ui', 'typo'],
  },
];

test.describe('Bug Tracker Page (25-field SOP §8.2)', () => {

  test.beforeEach(async ({ page }) => {
    // Seed bugs via API
    for (const bug of MOCK_BUGS) {
      await seedBug(page, bug);
    }
    await ensureAuthAndNavigate(page, '/bugs');
  });

  test('Page renders with correct title', async ({ page }) => {
    await expect(page.getByText('Bug Tracker — 25 Field')).toBeVisible();
    await expect(page.getByText('SOP §8.2')).toBeVisible();
  });

  test('Log Bug button is present', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Log Bug Baru' })).toBeVisible();
  });

  test('Search input works', async ({ page }) => {
    const search = page.locator('input[placeholder*="Cari ID"]');
    await expect(search).toBeVisible();
    await search.fill('BUG-2026-041');
    await page.waitForTimeout(500);
    await expect(page.locator('td:text-is("BUG-2026-041")')).toBeVisible();
  });

  test('Status filter buttons are present', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'All' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'In Progress' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fixed', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verified' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Closed' })).toBeVisible();
  });

  test('Status filter works', async ({ page }) => {
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    await page.waitForTimeout(500);
    await expect(page.locator('td:text-is("BUG-2026-041")')).toBeVisible();
    await expect(page.locator('td:text-is("BUG-2026-029")')).not.toBeVisible();
  });

  test('Master table shows correct columns', async ({ page }) => {
    await expect(page.locator('th:text-is("ID")')).toBeVisible();
    await expect(page.locator('th:text-is("Title")')).toBeVisible();
    await expect(page.locator('th:text-is("Severity")')).toBeVisible();
    await expect(page.locator('th:text-is("Priority")')).toBeVisible();
    await expect(page.locator('th:text-is("Status")')).toBeVisible();
    await expect(page.locator('th:text-is("Aging")')).toBeVisible();
  });

  test('All seeded bugs are displayed', async ({ page }) => {
    await expect(page.locator('td:text-is("BUG-2026-041")')).toBeVisible();
    await expect(page.locator('td:text-is("BUG-2026-038")')).toBeVisible();
    await expect(page.locator('td:text-is("BUG-2026-035")')).toBeVisible();
    await expect(page.locator('td:text-is("BUG-2026-029")')).toBeVisible();
  });

  test('Clicking bug shows 25-field details', async ({ page }) => {
    await page.locator('td:text-is("BUG-2026-038")').click();

    const detail = page.locator('.detail-panel');
    await expect(detail).toBeVisible();
    await expect(detail.getByText('BUG-2026-038')).toBeVisible();
    await expect(detail.locator('.dval:text-is("Product Detail")')).toBeVisible();
    await expect(detail.locator('.dval:text-is("Gremlin Chaos Agent")')).toBeVisible();
    await expect(detail.locator('.dval:text-is("Dani (Frontend)")')).toBeVisible();
  });

  test('Detail panel shows all 25-field sections', async ({ page }) => {
    await page.locator('td:text-is("BUG-2026-041")').click();
    const detail = page.locator('.detail-panel');
    const expectedLabels = [
      '#3 Modul / Fitur', '#4 Bug Type', '#11 Environment',
      '#12 Device / Browser', '#15 Reported By', '#2 Tanggal Ditemukan',
      '#16 Assigned To',
      'Steps to Repro', 'Expected', 'Actual', 'Evidence', 'Related TC',
      '#19 Catatan Dev', 'Fix Description', '#18 Tanggal Fix',
      '#22 Hasil Retest', '#20 Tanggal Retest', '#21 Retest By',
      '#24 Build Ditemukan', '#25 Build Fix',
      'Triage Category', 'Tags', 'Notes',
    ];
    for (const label of expectedLabels) {
      await expect(detail.locator(`.dlabel:text-is("${label}")`)).toBeVisible();
    }
  });

  test('Aging badge shows for old bugs', async ({ page }) => {
    await page.locator('td:text-is("BUG-2026-038")').click();
    await expect(page.locator('.detail-panel').getByText('3d aging')).toBeVisible();
  });

  test('Tags are displayed as chips', async ({ page }) => {
    await page.locator('td:text-is("BUG-2026-041")').click();
    const detail = page.locator('.detail-panel');
    await expect(detail.locator('.chip:text-is("checkout")')).toBeVisible();
    await expect(detail.locator('.chip:text-is("coupon")')).toBeVisible();
    await expect(detail.locator('.chip:text-is("regression")')).toBeVisible();
  });

  test('Action buttons show based on status', async ({ page }) => {
    const detail = page.locator('.detail-panel');

    // Open bug - Assign & Start button
    await page.locator('td:text-is("BUG-2026-041")').click();
    await expect(detail.getByRole('button', { name: 'Assign & Start' })).toBeVisible();

    // Fixed bug - Verify & Close buttons (now split into Verify + Close)
    await page.locator('td:text-is("BUG-2026-035")').click();
    await expect(detail.getByRole('button', { name: /Verify/ })).toBeVisible();
    await expect(detail.getByRole('button', { name: /Close/ })).toBeVisible();
  });

  test('Severity chips have correct colors', async ({ page }) => {
    await expect(page.locator('.chip-critical').first()).toBeVisible();
    await expect(page.locator('.chip-major').first()).toBeVisible();
  });
});

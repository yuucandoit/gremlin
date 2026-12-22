import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate, seedTestCase } from './helpers';

const MOCK_TC = [
  {
    id: 'WEB-AUTH-001',
    scenario: 'Tolak login dengan kata sandi tidak valid dan tampilkan pesan error aman.',
    module: 'Autentikasi / Login',
    refRequirement: 'PRD-FR01 / AC-01.3',
    scopeType: 'Software',
    testType: 'Negative',
    priority: 'High',
    precondition: 'Akun sintetis aktif; user belum terautentikasi.',
    steps: '1. Isi email valid. 2. Isi kata sandi salah. 3. Klik Masuk.',
    testData: 'email: test@demo.com, password: wrongpassword',
    expectedResult: 'Sistem menolak akses dengan HTTP 401.',
    actualResult: 'Sesuai expected result.',
    status: 'Pass',
    approval: 'Approved',
    tester: 'Playwright CI',
    executionDate: '2026-12-17',
    evidence: 'shot-auth-001.png',
    relatedBugId: '—',
    relatedTestCases: 'WEB-AUTH-002',
    automationStatus: 'Automated',
    notes: 'Approved oleh QA Software Lead.',
  },
  {
    id: 'WEB-PAY-014',
    scenario: 'Kalkulasi diskon kupon ganda saat checkout pada keranjang promo.',
    module: 'Checkout / Diskon',
    refRequirement: 'PRD-FR04 / AC-04.1',
    priority: 'High',
    status: 'Fail',
    approval: 'Approved',
    relatedBugId: 'BUG-2026-041',
  },
  {
    id: 'WEB-PAY-019',
    scenario: 'Validasi refund parsial.',
    module: 'Pembayaran / Refund',
    priority: 'High',
    status: 'Not Run',
    approval: 'Draft',
  },
  {
    id: 'HYB-POS-004',
    scenario: 'Batas retry cetak struk EDC.',
    module: 'Perangkat POS / Struk',
    priority: 'Medium',
    status: 'Blocked',
    approval: 'Review',
  },
];

test.describe('Test Cases Page (21-field SOP §8.1)', () => {

  test.beforeEach(async ({ page }) => {
    // Seed test data via API
    for (const tc of MOCK_TC) {
      await seedTestCase(page, tc);
    }
    await ensureAuthAndNavigate(page, '/test-cases');
  });

  test('Page renders with correct title', async ({ page }) => {
    await expect(page.getByText('Test Cases — 21 Field')).toBeVisible();
    await expect(page.getByText('SOP §8.1')).toBeVisible();
  });

  test('Add button is present', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Tambah Test Case' })).toBeVisible();
  });

  test('Search input is functional', async ({ page }) => {
    const search = page.locator('input[placeholder*="Cari ID"]');
    await expect(search).toBeVisible();
    await search.fill('WEB-AUTH');
    await page.waitForTimeout(500);
    await expect(page.locator('td:text-is("WEB-AUTH-001")')).toBeVisible();
    await expect(page.locator('td:text-is("HYB-POS-004")')).not.toBeVisible();
  });

  test('Filter buttons are present and work', async ({ page }) => {
    // Filter bar buttons — scope to avoid conflict with detail panel action buttons
    const filterBar = page.locator('.flex.items-center.gap-1').first();
    await expect(filterBar.getByRole('button', { name: 'All' })).toBeVisible();
    await expect(filterBar.getByRole('button', { name: 'Pass', exact: true })).toBeVisible();
    await expect(filterBar.getByRole('button', { name: 'Fail', exact: true })).toBeVisible();
    await expect(filterBar.getByRole('button', { name: 'Not Run' })).toBeVisible();
    await expect(filterBar.getByRole('button', { name: 'Blocked' })).toBeVisible();

    await filterBar.getByRole('button', { name: 'Fail', exact: true }).click();
    await page.waitForTimeout(500);
    await expect(page.locator('td:text-is("WEB-PAY-014")')).toBeVisible();
    await expect(page.locator('td:text-is("WEB-AUTH-001")')).not.toBeVisible();
  });

  test('Master table shows all columns', async ({ page }) => {
    await expect(page.locator('th:text-is("ID")')).toBeVisible();
    await expect(page.locator('th:text-is("Skenario")')).toBeVisible();
    await expect(page.locator('th:text-is("Modul")')).toBeVisible();
    await expect(page.locator('th:text-is("Priority")')).toBeVisible();
    await expect(page.locator('th:text-is("Status")')).toBeVisible();
    await expect(page.locator('th:text-is("Approval")')).toBeVisible();
  });

  test('Seeded test cases are displayed', async ({ page }) => {
    await expect(page.locator('td:text-is("WEB-AUTH-001")')).toBeVisible();
    await expect(page.locator('td:text-is("WEB-PAY-014")')).toBeVisible();
    await expect(page.locator('td:text-is("WEB-PAY-019")')).toBeVisible();
    await expect(page.locator('td:text-is("HYB-POS-004")')).toBeVisible();
  });

  test('Clicking a test case shows detail panel', async ({ page }) => {
    await page.locator('td:text-is("WEB-PAY-014")').click();

    const detail = page.locator('.detail-panel');
    await expect(detail).toBeVisible();
    await expect(detail.getByText('WEB-PAY-014')).toBeVisible();
    await expect(detail.getByText('Checkout / Diskon')).toBeVisible();
    await expect(detail.getByText('PRD-FR04')).toBeVisible();
    await expect(detail.getByText('BUG-2026-041')).toBeVisible();
  });

  test('Detail panel shows all 21-field labels', async ({ page }) => {
    // Click first TC to ensure detail panel is open
    await page.locator('td:text-is("WEB-AUTH-001")').click();
    const detail = page.locator('.detail-panel');
    const expectedLabels = [
      '#8 Skenario', '#2 Modul', '#3 Fitur', '#4 Ref Requirement',
      '#5 Scope', '#6 Related TC', '#7 Relation Type',
      '#9 Test Type', '#10 Priority',
      '#11 Precondition', '#12 Test Data', '#13 Steps',
      '#14 Expected Result', '#15 Actual Result',
      '#17 Evidence', '#18 Bug ID', '#19 Tester',
      '#20 Tanggal Test', '#21 Notes', 'Automation',
    ];
    for (const label of expectedLabels) {
      await expect(detail.locator(`.dlabel:text-is("${label}")`)).toBeVisible();
    }
  });

  test('Approval workflow - Submit for Review', async ({ page }) => {
    await page.locator('td:text-is("WEB-PAY-019")').click();
    await expect(page.locator('.detail-panel').getByRole('button', { name: 'Submit for Review' })).toBeVisible();
  });

  test('Approval workflow - Approve', async ({ page }) => {
    await page.locator('td:text-is("HYB-POS-004")').click();
    await expect(page.locator('.detail-panel').getByRole('button', { name: 'Approve' })).toBeVisible();
  });

  test('Selected row has selected styling', async ({ page }) => {
    await page.locator('td:text-is("WEB-AUTH-001")').click();
    const row = page.locator('tr:has(td:text-is("WEB-AUTH-001"))');
    await expect(row).toHaveClass(/selected/);
  });

  test('Empty search shows message', async ({ page }) => {
    const search = page.locator('input[placeholder*="Cari ID"]');
    await search.fill('NONEXISTENT');
    await page.waitForTimeout(500);
    await expect(page.getByText('Tidak ada test case')).toBeVisible();
  });
});

import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate } from './helpers';

test.describe('Scope & Authorization Page', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/scope');
  });

  test('Page renders with correct title', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Scope & Authorization' })).toBeVisible();
    await expect(page.getByText('SOP §5')).toBeVisible();
  });

  test('Important alert banner is shown', async ({ page }) => {
    await expect(page.getByText('Penting')).toBeVisible();
    await expect(page.getByText('Setiap sesi pengujian')).toBeVisible();
  });

  test('Form fields are present and fillable', async ({ page }) => {
    // Project Name
    const projectName = page.locator('input[placeholder="GlitchMart E-Commerce"]');
    await expect(projectName).toBeVisible();
    await projectName.fill('Test Project');
    await expect(projectName).toHaveValue('Test Project');

    // Version
    const version = page.locator('input[placeholder="v2.4.1-rc3"]');
    await expect(version).toBeVisible();
    await version.fill('v1.0.0');
    await expect(version).toHaveValue('v1.0.0');

    // Environment select
    const envSelect = page.locator('select').first();
    await expect(envSelect).toBeVisible();
    await envSelect.selectOption('staging');
    await expect(envSelect).toHaveValue('staging');

    // Tester
    const tester = page.locator('input[placeholder="Nama QA Lead"]');
    await expect(tester).toBeVisible();
    await tester.fill('QA Engineer');

    // Approver
    const approver = page.locator('input[placeholder="Project Manager / Tech Lead"]');
    await expect(approver).toBeVisible();
  });

  test('Environment select has all options', async ({ page }) => {
    const envSelect = page.locator('select').first();
    const options = await envSelect.locator('option').allTextContents();
    expect(options).toContain('Development');
    expect(options).toContain('Staging');
    expect(options).toContain('Pre-Production');
    expect(options).toContain('Production (Read-Only)');
  });

  test('Test type toggle buttons work', async ({ page }) => {
    // Find test type buttons
    const functionalBtn = page.getByRole('button', { name: 'Functional E2E' });
    await expect(functionalBtn).toBeVisible();

    // API Testing button - should toggle on click
    const apiBtn = page.getByRole('button', { name: 'API Testing' });
    await expect(apiBtn).toBeVisible();
    await apiBtn.click();
    // Should now be active (class contains gremlin)
    await expect(apiBtn).toHaveClass(/gremlin/);
  });

  test('Textarea fields accept text', async ({ page }) => {
    const scopeDesc = page.locator('textarea[placeholder*="Deskripsi modul"]');
    await expect(scopeDesc).toBeVisible();
    await scopeDesc.fill('Testing checkout dan payment flow');
    await expect(scopeDesc).toHaveValue('Testing checkout dan payment flow');

    const forbidden = page.locator('textarea[placeholder*="Pembayaran nyata"]');
    await expect(forbidden).toBeVisible();
    await forbidden.fill('No real payments');
  });

  test('File upload area is visible', async ({ page }) => {
    await expect(page.getByText('Upload dokumen persetujuan')).toBeVisible();
  });

  test('Action buttons are present', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Simpan Draft' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Setujui & Mulai Discovery' })).toBeVisible();
  });

  test('Date inputs accept dates', async ({ page }) => {
    const dateInputs = page.locator('input[type="date"]');
    const count = await dateInputs.count();
    expect(count).toBe(2); // start date + end date
  });
});

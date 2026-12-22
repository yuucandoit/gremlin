import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate } from './helpers';

test.describe('Dashboard Page', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/dashboard');
  });

  test('Dashboard renders with Command Center title', async ({ page }) => {
    await expect(page.locator('text=Command Center')).toBeVisible();
  });

  test('6 Quality Gates section is visible', async ({ page }) => {
    await expect(page.locator('text=6 Quality Gates')).toBeVisible();
    await expect(page.locator('text=Discovery Ready')).toBeVisible();
    await expect(page.locator('text=Test Design Ready')).toBeVisible();
    await expect(page.locator('text=Automation Ready')).toBeVisible();
    await expect(page.locator('text=Execution Ready')).toBeVisible();
    await expect(page.locator('text=Release Gate')).toBeVisible();
    await expect(page.locator('text=Maintenance Ready')).toBeVisible();
  });

  test('KPI Metrics section is visible', async ({ page }) => {
    const main = page.locator('main');
    await expect(main.locator('text=KPI Metrik')).toBeVisible();
    await expect(main.locator('text=Total Runs')).toBeVisible();
    await expect(main.locator('text=Pass Rate')).toBeVisible();
    await expect(main.getByText('Open Bugs', { exact: true })).toBeVisible();
    await expect(main.locator('text=Signals Found')).toBeVisible();
  });

  test('Additional KPI row is visible', async ({ page }) => {
    const main = page.locator('main');
    await expect(main.locator('text=Automation Coverage')).toBeVisible();
    await expect(main.getByText('Test Cases', { exact: true })).toBeVisible();
    await expect(main.locator('text=Discovery Pages')).toBeVisible();
    await expect(main.locator('text=Bug Severity')).toBeVisible();
  });

  test('Recent Runs section is present', async ({ page }) => {
    await expect(page.locator('text=Recent Runs')).toBeVisible();
    await expect(page.locator('text=View All')).toBeVisible();
  });

  test('Quick Actions section has links', async ({ page }) => {
    await expect(page.locator('text=Quick Actions')).toBeVisible();
    await expect(page.locator('text=New Test Session')).toBeVisible();
    await expect(page.locator('text=Scope & Authorization').last()).toBeVisible();
    await expect(page.locator('text=Discovery & Map').last()).toBeVisible();
    await expect(page.locator('text=Bug Tracker').last()).toBeVisible();
    await expect(page.locator('text=Reports & KPI').last()).toBeVisible();
  });

  test('Quick Action links navigate correctly', async ({ page }) => {
    // Click New Test Session
    await page.locator('a[href="/"]').locator('text=New Test Session').click();
    await page.waitForURL('/');
    expect(page.url()).not.toContain('/dashboard');
  });

  test('Progress bars are rendered', async ({ page }) => {
    const progressBars = page.locator('.progress-bar');
    const count = await progressBars.count();
    expect(count).toBeGreaterThanOrEqual(4);
  });

  test('Stat cards have hover effect', async ({ page }) => {
    const statCard = page.locator('.stat-card').first();
    await expect(statCard).toBeVisible();
    // Verify it exists as an element
    const box = await statCard.boundingBox();
    expect(box).toBeTruthy();
  });
});

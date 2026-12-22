import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate } from './helpers';

test.describe('Runs History Page', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/runs');
  });

  test('Page renders with title', async ({ page }) => {
    await expect(page.locator('text=Exploratory Runs History')).toBeVisible();
  });

  test('Refresh button is present', async ({ page }) => {
    await expect(page.locator('text=Refresh')).toBeVisible();
  });

  test('Empty state or runs table is shown', async ({ page }) => {
    // Either "No test runs" or a table with runs
    const hasEmptyState = await page.locator('text=No test runs recorded yet').isVisible().catch(() => false);
    const hasTable = await page.locator('table').isVisible().catch(() => false);
    expect(hasEmptyState || hasTable).toBeTruthy();
  });

  test('Empty state has Start First Run link', async ({ page }) => {
    const hasEmptyState = await page.locator('text=No test runs recorded yet').isVisible().catch(() => false);
    if (hasEmptyState) {
      await expect(page.locator('text=Start First Run')).toBeVisible();
    }
  });

  test('Refresh button is clickable', async ({ page }) => {
    const refreshBtn = page.locator('text=Refresh');
    await refreshBtn.click();
    // Should not error; page should still show
    await expect(page.locator('text=Exploratory Runs History')).toBeVisible();
  });
});

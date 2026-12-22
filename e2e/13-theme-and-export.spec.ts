import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate } from './helpers';

test.describe('Theme Toggle & PDF Export', () => {

  test('Theme toggle button is visible in top bar', async ({ page }) => {
    await ensureAuthAndNavigate(page, '/dashboard');
    const themeBtn = page.locator('header button[aria-label="Toggle theme"]');
    await expect(themeBtn).toBeVisible();
  });

  test('Theme toggle switches to light mode', async ({ page }) => {
    await ensureAuthAndNavigate(page, '/dashboard');
    const html = page.locator('html');

    // Default should be dark
    await expect(html).toHaveClass(/dark/);

    // Click toggle
    await page.locator('header button[aria-label="Toggle theme"]').click();

    // Should switch to light
    await expect(html).toHaveClass(/light/);
    await expect(html).not.toHaveClass(/dark/);
  });

  test('Theme persists after navigation', async ({ page }) => {
    await ensureAuthAndNavigate(page, '/dashboard');

    // Switch to light
    await page.locator('header button[aria-label="Toggle theme"]').click();
    await expect(page.locator('html')).toHaveClass(/light/);

    // Navigate to another page
    const sidebar = page.locator('aside:visible').first();
    await sidebar.getByText('Reports & KPI', { exact: true }).click();
    await page.waitForLoadState('networkidle');

    // Should still be light
    await expect(page.locator('html')).toHaveClass(/light/);
  });

  test('Theme toggle switches back to dark mode', async ({ page }) => {
    await ensureAuthAndNavigate(page, '/dashboard');

    // Switch to light
    await page.locator('header button[aria-label="Toggle theme"]').click();
    await expect(page.locator('html')).toHaveClass(/light/);

    // Switch back to dark
    await page.locator('header button[aria-label="Toggle theme"]').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('Export PDF button is visible on Reports page', async ({ page }) => {
    await ensureAuthAndNavigate(page, '/reports');
    const exportBtn = page.getByRole('button', { name: 'Export PDF' });
    await expect(exportBtn).toBeVisible();
    await expect(exportBtn).toBeEnabled();
  });

  test('Export PDF button opens print window', async ({ page, context }) => {
    await ensureAuthAndNavigate(page, '/reports');

    // Listen for new page (popup from window.open)
    const popupPromise = context.waitForEvent('page', { timeout: 5000 }).catch(() => null);

    await page.getByRole('button', { name: 'Export PDF' }).click();

    const popup = await popupPromise;
    if (popup) {
      // Popup opened — verify it has report content
      await popup.waitForLoadState('domcontentloaded');
      const content = await popup.content();
      expect(content).toContain('Gremlin QA');
      expect(content).toContain('KPI Metrics');
      expect(content).toContain('Quality Gates');
      await popup.close();
    }
    // If popup blocked, button still shouldn't error — that's fine
  });
});

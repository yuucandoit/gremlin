import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate } from './helpers';

test.describe('New Test Page (Home)', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/');
  });

  test('Page renders with main heading', async ({ page }) => {
    await expect(page.getByText('Uji Web App dari')).toBeVisible();
    await expect(page.getByText('Satu Prompt')).toBeVisible();
  });

  test('One-Prompt badge is visible', async ({ page }) => {
    await expect(page.getByText('One-Prompt Autonomous QA')).toBeVisible();
  });

  test('Session configuration card is present', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Mulai Sesi Pengujian' })).toBeVisible();
  });

  test('RunForm component is loaded', async ({ page }) => {
    // RunForm is inside the card — verify the card description mentioning One-Prompt Generator
    await expect(page.getByText('Gunakan One-Prompt Generator')).toBeVisible();
  });

  test('Capability cards are shown', async ({ page }) => {
    await expect(page.getByText('Vision & ARIA Observe')).toBeVisible();
    await expect(page.getByText('Real-time Detectors')).toBeVisible();
    await expect(page.getByText('Playwright CI/CD Spec')).toBeVisible();
  });
});

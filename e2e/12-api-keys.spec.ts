import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate } from './helpers';

test.describe('Open API & API Keys Page', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/api-keys');
  });

  test('Page renders with title', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Open API & API Keys' })).toBeVisible();
  });

  test('OpenAPI JSON link is present', async ({ page }) => {
    await expect(page.getByText('OpenAPI 3.0 JSON')).toBeVisible();
  });

  test('Generate API Key form is present', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Generate API Key Baru' })).toBeVisible();
    await expect(page.locator('input[placeholder*="Nama integrasi"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate API Key' })).toBeVisible();
  });

  test('Scope checkboxes are present', async ({ page }) => {
    // Scope items render in button containers — use the containing button text
    await expect(page.getByRole('button', { name: /tests:generate/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /runs:write/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /runs:read/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /reports:read/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /projects:read/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /projects:write/ })).toBeVisible();
  });

  test('API Key list section is present', async ({ page }) => {
    await expect(page.getByText('Daftar API Key')).toBeVisible();
  });

  test('Code snippet tabs are present', async ({ page }) => {
    await expect(page.getByText('Contoh Integrasi Bot Telegram')).toBeVisible();
    // Custom Tabs component — use button locators
    await expect(page.locator('button:text-is("cURL")')).toBeVisible();
    await expect(page.locator('button:text-is("Telegram Bot (JS/Bun)")')).toBeVisible();
    await expect(page.locator('button:text-is("Python Agent")')).toBeVisible();
  });

  test('Can generate and see an API key', async ({ page }) => {
    const keyName = `E2E Test Key ${Date.now()}`;

    await page.locator('input[placeholder*="Nama integrasi"]').fill(keyName);
    await page.getByRole('button', { name: 'Generate API Key' }).click();

    // Should show the newly created key banner
    await expect(page.getByText('API Key Berhasil Dibuat')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Salin API Key' })).toBeVisible();
  });
});

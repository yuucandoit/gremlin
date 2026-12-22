import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate, API_BASE } from './helpers';

test.describe('Projects Page', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/projects');
  });

  test('Page renders with title', async ({ page }) => {
    await expect(page.getByText('QA Projects & Test Suites')).toBeVisible();
  });

  test('Create project form is present', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Buat Project Baru' })).toBeVisible();
    await expect(page.locator('input[placeholder*="Nama Project"]')).toBeVisible();
    await expect(page.locator('input[placeholder="http://localhost:3002"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buat Project' })).toBeVisible();
  });

  test('Demo template button fills form', async ({ page }) => {
    await page.getByRole('button', { name: 'Isi Template Demo GlitchMart' }).click();
    await expect(page.locator('input[placeholder*="Nama Project"]')).toHaveValue('GlitchMart E-Commerce QA');
  });

  test('Can create and delete a project', async ({ page }) => {
    const projectName = `E2E Test Project ${Date.now()}`;

    // Fill form
    await page.locator('input[placeholder*="Nama Project"]').fill(projectName);
    await page.locator('input[placeholder="http://localhost:3002"]').fill('http://localhost:3002');

    // Submit
    await page.getByRole('button', { name: 'Buat Project' }).click();

    // Wait for project card to appear
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 10_000 });

    // Delete via API for reliability — find the project id via the workspace link
    const workspaceLink = page.locator(`a:has-text("Buka Workspace")`).first();
    const href = await workspaceLink.getAttribute('href');
    const projectId = href?.split('/projects/')[1];

    if (projectId) {
      // Delete via API
      await page.request.delete(`${API_BASE}/projects/${projectId}`);
      await page.reload();
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(projectName)).not.toBeVisible({ timeout: 5000 });
    }
  });
});

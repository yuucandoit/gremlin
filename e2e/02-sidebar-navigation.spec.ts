import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate, assertSidebarVisible, navigateViaSidebar, assertTopBarTitle } from './helpers';

test.describe('Sidebar Navigation & Layout', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/dashboard');
  });

  test('Sidebar is visible with brand and all nav sections', async ({ page }) => {
    await assertSidebarVisible(page);
    const sidebar = page.locator('aside').first();

    // Section titles
    await expect(sidebar.getByText('Overview', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Governance', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Testing', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Intelligence', { exact: true })).toBeVisible();

    // Nav items
    await expect(sidebar.getByText('Dashboard', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('New Test', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Scope & Izin', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Discovery & Map', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Test Cases', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Bug Tracker', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Runs', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Projects', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Reports & KPI', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Open API', { exact: true })).toBeVisible();
  });

  test('Top bar shows correct page title', async ({ page }) => {
    await assertTopBarTitle(page, 'Dashboard');
  });

  test('User info is displayed in sidebar footer', async ({ page }) => {
    const sidebar = page.locator('aside').first();
    await expect(sidebar.getByText('admin@gremlin.local')).toBeVisible();
  });

  test('Navigate to Dashboard via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Dashboard');
    await assertTopBarTitle(page, 'Dashboard');
    expect(page.url()).toContain('/dashboard');
  });

  test('Navigate to New Test via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'New Test');
    await assertTopBarTitle(page, 'New Test');
    // Should be on root /
    await page.waitForURL('/');
  });

  test('Navigate to Scope & Izin via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Scope & Izin');
    await assertTopBarTitle(page, 'Scope & Authorization');
    expect(page.url()).toContain('/scope');
  });

  test('Navigate to Discovery & Map via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Discovery & Map');
    await assertTopBarTitle(page, 'Discovery & Map');
    expect(page.url()).toContain('/discovery');
  });

  test('Navigate to Test Cases via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Test Cases');
    await assertTopBarTitle(page, 'Test Cases');
    expect(page.url()).toContain('/test-cases');
  });

  test('Navigate to Bug Tracker via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Bug Tracker');
    await assertTopBarTitle(page, 'Bug Tracker');
    expect(page.url()).toContain('/bugs');
  });

  test('Navigate to Runs via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Runs');
    await assertTopBarTitle(page, 'Runs');
    expect(page.url()).toContain('/runs');
  });

  test('Navigate to Projects via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Projects');
    await assertTopBarTitle(page, 'Projects');
    expect(page.url()).toContain('/projects');
  });

  test('Navigate to Reports & KPI via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Reports & KPI');
    await assertTopBarTitle(page, 'Reports & KPI');
    expect(page.url()).toContain('/reports');
  });

  test('Navigate to Open API via sidebar', async ({ page }) => {
    await navigateViaSidebar(page, 'Open API');
    await assertTopBarTitle(page, 'Open API');
    expect(page.url()).toContain('/api-keys');
  });

  test('Active sidebar item has active styling', async ({ page }) => {
    const sidebar = page.locator('aside').first();
    // Dashboard link with sidebar-item class (not the brand logo link)
    const dashboardItem = sidebar.locator('a.sidebar-item[href="/dashboard"]');
    await expect(dashboardItem).toHaveClass(/active/);
  });

  test('Sidebar collapse button works', async ({ page }) => {
    const sidebar = page.locator('aside').first();

    // Initially wide
    const widthBefore = await sidebar.evaluate((el) => el.getBoundingClientRect().width);
    expect(widthBefore).toBeGreaterThan(200);

    // Click collapse
    await sidebar.locator('button[title="Collapse sidebar"]').click();

    // Wait for transition
    await page.waitForTimeout(300);

    // Should be narrow now
    const widthAfter = await sidebar.evaluate((el) => el.getBoundingClientRect().width);
    expect(widthAfter).toBeLessThan(100);
  });
});

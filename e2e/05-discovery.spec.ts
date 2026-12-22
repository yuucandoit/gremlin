import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate, seedDiscoveryPage, getAuthToken, API_BASE } from './helpers';

const MOCK_PAGES = [
  { path: '/', label: 'Homepage', elements: 24, forms: 1, links: 12, status: 'mapped' },
  { path: '/login', label: 'Login Page', elements: 8, forms: 1, links: 3, status: 'mapped' },
  { path: '/products', label: 'Product Listing', elements: 56, forms: 0, links: 32, status: 'mapped' },
  { path: '/cart', label: 'Shopping Cart', elements: 18, forms: 1, links: 5, status: 'mapped' },
  { path: '/checkout', label: 'Checkout Flow', elements: 42, forms: 3, links: 4, status: 'mapped' },
  { path: '/admin', label: 'Admin Panel', elements: 0, forms: 0, links: 0, status: 'excluded' },
];

const MOCK_CHANGE = { path: '/checkout', changeType: 'modified', detail: '+2 form fields' };

test.describe('Discovery & Map Page', () => {

  test.beforeEach(async ({ page }) => {
    // Seed discovery pages
    for (const p of MOCK_PAGES) {
      await seedDiscoveryPage(page, p);
    }
    // Seed a change (needs auth)
    const token = await getAuthToken(page.request);
    await page.request.post(`${API_BASE}/scope/discovery/changes`, {
      data: MOCK_CHANGE,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
    await ensureAuthAndNavigate(page, '/discovery');
  });

  test('Page renders with correct title', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Discovery & Application Map' })).toBeVisible();
    await expect(page.getByText('SOP §6')).toBeVisible();
  });

  test('Three tabs are visible', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Scope Summary' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Application Map' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Change Detection' })).toBeVisible();
  });

  test('Application Map tab shows route table (default)', async ({ page }) => {
    const table = page.locator('table');
    await expect(table).toBeVisible();

    await expect(page.locator('th:text-is("Route / Path")')).toBeVisible();
    await expect(page.locator('th:text-is("Label")')).toBeVisible();
    await expect(page.locator('th:text-is("Elements")')).toBeVisible();
    await expect(page.locator('th:text-is("Status")')).toBeVisible();

    await expect(page.locator('td:text-is("/login")').first()).toBeVisible();
    await expect(page.locator('td:text-is("/products")').first()).toBeVisible();
    await expect(page.locator('td:text-is("/cart")').first()).toBeVisible();
    await expect(page.locator('td:text-is("/checkout")').first()).toBeVisible();
  });

  test('Scope Summary tab shows stats', async ({ page }) => {
    await page.getByRole('button', { name: 'Scope Summary' }).click();

    await expect(page.getByText('Discovery Summary')).toBeVisible();
    await expect(page.getByText('Pages Found')).toBeVisible();
    await expect(page.getByText('Total Elements')).toBeVisible();
    await expect(page.getByText('Forms Detected')).toBeVisible();
    await expect(page.getByText('Links Crawled')).toBeVisible();

    await expect(page.getByText('In-Scope Modules')).toBeVisible();
    await expect(page.getByText('Excluded')).toBeVisible();
  });

  test('Change Detection tab shows changes', async ({ page }) => {
    await page.getByRole('button', { name: 'Change Detection' }).click();
    await expect(page.locator('.chip:text-is("modified")').first()).toBeVisible();
  });

  test('Status chips show correct states', async ({ page }) => {
    const passChips = page.locator('.chip-pass:text-is("mapped")');
    expect(await passChips.count()).toBeGreaterThan(0);
  });
});

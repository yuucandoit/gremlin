import { test, expect } from '@playwright/test';
import { DEFAULT_EMAIL, DEFAULT_PASSWORD, loginViaUI } from './helpers';

test.describe('Authentication Flow', () => {

  test('Unauthenticated user is redirected to /login', async ({ page }) => {
    // Ensure no stale auth state
    await page.context().clearCookies();
    await page.goto('/login');
    await page.evaluate(() => localStorage.clear());

    await page.goto('/dashboard');
    await page.waitForURL(/\/login/, { timeout: 15_000 });
    expect(page.url()).toContain('/login');
  });

  test('Login page renders correctly', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    // Brand visible — h1 may be hidden on desktop (md:hidden), use the form card instead
    await expect(page.getByRole('heading', { name: 'Masuk ke Gremlin' })).toBeVisible();

    // Login form elements
    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.locator('button[type="submit"]').first()).toBeVisible();

    // Register tab — custom TabsTrigger component, find by text
    await expect(page.locator('button:text-is("Register")')).toBeVisible();
  });

  test('Login with wrong credentials shows error', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    await page.locator('#login-email').fill('wrong@test.com');
    await page.locator('#login-password').fill('wrongpassword');
    await page.locator('button[type="submit"]').first().click();

    // Should show error message
    await expect(page.getByText('salah')).toBeVisible({ timeout: 5000 });
    // Should stay on login page
    expect(page.url()).toContain('/login');
  });

  test('Successful login redirects away from /login', async ({ page }) => {
    await loginViaUI(page);
    // Should no longer be on /login
    expect(page.url()).not.toContain('/login');
  });

  test('"Isi Akun Default" button fills credentials', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    // Click the auto-fill button
    await page.getByRole('button', { name: 'Isi Akun Default' }).click();

    // Verify fields are filled
    await expect(page.locator('#login-email')).toHaveValue(DEFAULT_EMAIL);
    await expect(page.locator('#login-password')).toHaveValue(DEFAULT_PASSWORD);
  });

  test('Register new user, then login works', async ({ page }) => {
    const unique = `test_${Date.now()}@e2e.local`;

    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    // Switch to register tab — custom component, use text
    await page.locator('button:text-is("Register")').click();

    // Fill register form
    await page.locator('#reg-name').fill('E2E Test User');
    await page.locator('#reg-email').fill(unique);
    await page.locator('#reg-password').fill('testpass123');

    await page.locator('button[type="submit"]').first().click();

    // Should redirect away from login
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15_000 });
    expect(page.url()).not.toContain('/login');
  });
});

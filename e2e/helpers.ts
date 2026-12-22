import { type Page, expect } from '@playwright/test';

/* ═══════════════════════════════════════════
   Shared helpers for all E2E tests
   ═══════════════════════════════════════════ */

export const DEFAULT_EMAIL = 'admin@gremlin.local';
export const DEFAULT_PASSWORD = 'gremlin123';
export const API_BASE = process.env.API_URL || 'http://localhost:3001';

/**
 * Login via the web UI login form.
 * After success the page should navigate away from /login.
 */
export async function loginViaUI(page: Page, email = DEFAULT_EMAIL, password = DEFAULT_PASSWORD) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');

  // Fill credentials
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);

  // Click submit
  await page.locator('button[type="submit"]').first().click();

  // Wait for navigation away from /login
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15_000 });
}

/**
 * Login via API (faster, for tests that just need auth state).
 * Sets the token in localStorage before navigating.
 */
export async function loginViaAPI(page: Page, email = DEFAULT_EMAIL, password = DEFAULT_PASSWORD) {
  const res = await page.request.post(`${API_BASE}/auth/login`, {
    data: { email, password },
  });
  const data = await res.json();
  if (!res.ok()) throw new Error(`API login failed: ${JSON.stringify(data)}`);

  // Seed token into localStorage + cookie so AuthGate picks it up
  await page.goto('/login');
  await page.evaluate(
    ({ token }) => {
      localStorage.setItem('gremlin_auth_token', token);
      document.cookie = `gremlin_token=${encodeURIComponent(token)}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
    },
    { token: data.token }
  );
}

/**
 * Ensure we are authenticated and on the given path.
 */
export async function ensureAuthAndNavigate(page: Page, path: string) {
  await loginViaAPI(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

/**
 * Get the visible sidebar — works with responsive layout.
 * Desktop: `aside` with `md:flex`, Mobile: fixed aside when open.
 */
function getVisibleSidebar(page: Page) {
  // Target the desktop aside (first one, which has md:flex)
  return page.locator('aside:visible').first();
}

/**
 * Assert sidebar is visible and contains expected nav items.
 */
export async function assertSidebarVisible(page: Page) {
  const sidebar = getVisibleSidebar(page);
  await expect(sidebar).toBeVisible();
  await expect(sidebar.getByText('GREMLIN', { exact: true })).toBeVisible();
}

/**
 * Navigate via sidebar click.
 */
export async function navigateViaSidebar(page: Page, linkText: string) {
  const sidebar = getVisibleSidebar(page);
  await sidebar.getByText(linkText, { exact: true }).click();
  await page.waitForLoadState('networkidle');
}

/**
 * Assert page title shown in the top bar header.
 */
export async function assertTopBarTitle(page: Page, title: string) {
  const topBar = page.locator('header').first();
  await expect(topBar.getByText(title, { exact: true })).toBeVisible({ timeout: 5000 });
}

/* ═══════════════════════════════════════════
   Data Reset helpers – clean slate for E2E runs
   ═══════════════════════════════════════════ */

/**
 * Reset all scope-related data (test cases, bugs, discovery, scopes).
 * Only works when API runs with NODE_ENV=test.
 */
export async function resetScopeData(request: any) {
  const res = await request.post(`${API_BASE}/test/reset-scope-data`);
  if (!res.ok()) {
    console.warn('[resetScopeData] Failed:', await res.text());
  }
  return res;
}

/**
 * Reset ALL user-generated data (runs, projects, scope, api-keys, etc).
 * Keeps the default admin user intact.
 */
export async function resetAllData(request: any) {
  const res = await request.post(`${API_BASE}/test/reset-all`);
  if (!res.ok()) {
    console.warn('[resetAllData] Failed:', await res.text());
  }
  return res;
}

/* ═══════════════════════════════════════════
   Auth token helper for seeding
   ═══════════════════════════════════════════ */

/**
 * Get a valid auth token from the API login endpoint.
 * Caches after first call per test-worker (uses module-level variable).
 */
let _cachedToken: string | null = null;

export async function getAuthToken(request: any): Promise<string> {
  if (_cachedToken) return _cachedToken;
  const res = await request.post(`${API_BASE}/auth/login`, {
    data: { email: DEFAULT_EMAIL, password: DEFAULT_PASSWORD },
  });
  const body = await res.json();
  _cachedToken = body.token;
  return _cachedToken!;
}

function authHeader(token: string): Record<string, string> {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

/* ═══════════════════════════════════════════
   Seed helpers – create test data via API
   ═══════════════════════════════════════════ */

export async function seedTestCase(page: Page, data: Record<string, any>) {
  const token = await getAuthToken(page.request);
  const res = await page.request.post(`${API_BASE}/scope/test-cases`, {
    data,
    headers: authHeader(token),
  });
  return res.json();
}

export async function seedBug(page: Page, data: Record<string, any>) {
  const token = await getAuthToken(page.request);
  const res = await page.request.post(`${API_BASE}/scope/bugs`, {
    data,
    headers: authHeader(token),
  });
  return res.json();
}

export async function seedDiscoveryPage(page: Page, data: Record<string, any>) {
  const token = await getAuthToken(page.request);
  const res = await page.request.post(`${API_BASE}/scope/discovery/pages`, {
    data,
    headers: authHeader(token),
  });
  return res.json();
}

export async function seedScope(page: Page, data: Record<string, any>) {
  const token = await getAuthToken(page.request);
  const res = await page.request.post(`${API_BASE}/scope`, {
    data,
    headers: authHeader(token),
  });
  return res.json();
}

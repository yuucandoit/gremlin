import { test, expect } from '@playwright/test';
import { API_BASE, resetScopeData } from './helpers';

/**
 * Global setup: verify API is reachable, clean stale data, and seed default admin user.
 */
test.describe('Global Setup', () => {
  test('API health check', async ({ request }) => {
    const res = await request.get(`${API_BASE}/health`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('gremlin-api');
  });

  test('Reset scope data for clean E2E run', async ({ request }) => {
    const res = await resetScopeData(request);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.ok).toBe(true);
  });

  test('Default admin login via API succeeds', async ({ request }) => {
    const res = await request.post(`${API_BASE}/auth/login`, {
      data: {
        email: 'admin@gremlin.local',
        password: 'gremlin123',
      },
    });
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.token).toBeTruthy();
    expect(body.user.email).toBe('admin@gremlin.local');
  });
});

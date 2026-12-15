import { describe, expect, it } from 'bun:test';
import { runsRepo } from '../src/db/repo/runs';
import { scenariosRepo } from '../src/db/repo/scenarios';
import { sessionManager } from '../src/lib/session';
import { ensureAuthenticated, extractCredentialsFromText, performLogout, redactCredentialsFromText } from '../src/agent/auth';
import { generateOnePromptTasks } from '../src/agent/onePromptGenerator';
import { runMigrations } from '../src/db/migrate';
import { authSessionsRepo, usersRepo } from '../src/db/repo/users';
import { apiKeysRepo } from '../src/db/repo/apiKeys';

runMigrations();

describe('Interactive Authentication & Login Form Handling', () => {
  it('should trigger auth required and unblock scenarios upon login', async () => {
    const runId = `test-auth-${Date.now()}`;
    runsRepo.create({
      id: runId,
      url: 'http://localhost:3002/login',
      personaId: 'gremlin',
    });

    const scAuthId = crypto.randomUUID();
    const scenario = scenariosRepo.create({
      id: scAuthId,
      runId,
      idx: 0,
      title: 'Proteksi Rute Internal & Manajemen Sesi',
      goal: 'Akses halaman profil setelah login',
      needsAuth: true,
      risk: 'medium',
      maxSteps: 6,
      expect: ['Halaman profil terbuka'],
      source: 'template',
      enabled: true,
      status: 'blocked',
      verdict: 'Memerlukan otentikasi',
      createdAt: new Date().toISOString(),
    });

    expect(scenario.status).toBe('blocked');

    // 2. Mock page session
    let filledEmail = '';
    let filledPass = '';
    let clickedSubmit = false;

    const mockPage = {
      url: () => 'http://localhost:3002/login',
      $: async (selector: string) => {
        if (selector.includes('email') || selector.includes('user')) {
          return { fill: async (v: string) => { filledEmail = v; } };
        }
        if (selector.includes('password')) {
          return { fill: async (v: string) => { filledPass = v; } };
        }
        if (selector.includes('submit') || selector.includes('button')) {
          return { click: async () => { clickedSubmit = true; } };
        }
        return null;
      },
      evaluate: async () => null,
      waitForTimeout: async () => {},
      keyboard: { press: async () => {} },
    } as any;

    const mockContext = {
      cookies: async () => [{ name: 'auth_token', value: 'token-xyz' }],
      storageState: async () => ({ cookies: [], origins: [] }),
    } as any;

    sessionManager.register(runId, mockPage, mockContext, false);

    // 3. Trigger Auth Required
    sessionManager.triggerAuthRequired(runId, {
      url: 'http://localhost:3002/login',
      message: 'Form login terdeteksi pada /login',
    });

    const session = sessionManager.getSession(runId);
    expect(session?.authRequired).toBe(true);
    expect(session?.authInfo?.url).toBe('http://localhost:3002/login');

    // 4. Submit Credentials
    const result = await sessionManager.submitAuthCredentials(
      runId,
      'admin@glitchmart.com',
      'SuperSecret123!'
    );

    expect(result.success).toBe(true);
    expect(filledEmail).toBe('admin@glitchmart.com');
    expect(filledPass).toBe('SuperSecret123!');
    expect(clickedSubmit).toBe(true);

    // 5. Verify blocked scenarios have been unblocked!
    const updatedScenario = scenariosRepo.getById(scAuthId);
    expect(updatedScenario?.status).toBe('pending');
    expect(updatedScenario?.verdict).toBeNull();

    // 6. Verify auth status
    const hasAuth = await sessionManager.hasAuth(runId);
    expect(hasAuth).toBe(true);

    sessionManager.unregister(runId);
  });

  it('should support dismissing auth prompt when testing unauthenticated', () => {
    const runId = `test-dismiss-${Date.now()}`;
    runsRepo.create({ id: runId, url: 'http://localhost:3002/login', personaId: 'gremlin' });
    const mockPage = {} as any;
    const mockContext = { cookies: async () => [] } as any;

    sessionManager.register(runId, mockPage, mockContext, false);
    sessionManager.triggerAuthRequired(runId, { url: 'http://localhost:3002/login' });

    let s = sessionManager.getSession(runId);
    expect(s?.authRequired).toBe(true);

    sessionManager.dismissAuth(runId);

    s = sessionManager.getSession(runId);
    expect(s?.authRequired).toBe(false);
    expect(s?.authDismissed).toBe(true);

    sessionManager.unregister(runId);
  });

  it('should support pre-reconnaissance login when target link redirects to login page', async () => {
    const runId = `test-prerecon-${Date.now()}`;
    runsRepo.create({ id: runId, url: 'http://localhost:3002/dashboard', personaId: 'gremlin' });

    let currentUrl = 'http://localhost:3002/login'; // redirected
    const mockPage = {
      url: () => currentUrl,
      $: async (selector: string) => ({
        fill: async () => {},
        click: async () => { currentUrl = 'http://localhost:3002/dashboard'; },
      }),
      evaluate: async () => null,
      waitForTimeout: async () => {},
      keyboard: { press: async () => {} },
    } as any;

    let savedState = false;
    const mockContext = {
      cookies: async () => [{ name: 'auth_token', value: 'secret-token-123' }],
      storageState: async () => { savedState = true; return { cookies: [], origins: [] }; },
    } as any;

    sessionManager.register(runId, mockPage, mockContext, false);

    // Initial navigation detected login wall before recon
    sessionManager.triggerAuthRequired(runId, {
      url: currentUrl,
      message: 'Aplikasi teralihkan ke form login sebelum recon',
    });

    const session = sessionManager.getSession(runId);
    expect(session?.authRequired).toBe(true);

    // User submits credentials
    const authResult = await sessionManager.submitAuthCredentials(runId, 'admin@glitchmart.com', 'SuperSecret123!');
    expect(authResult.success).toBe(true);
    expect(sessionManager.getSession(runId)?.authRequired).toBe(false);

    // Auth state saved
    const hasAuth = await sessionManager.hasAuth(runId);
    expect(hasAuth).toBe(true);
    expect(savedState).toBe(true);

    sessionManager.unregister(runId);
  });

  it('should authenticate first when upfront credentials are provided without requiring loginUrl', async () => {
    let currentUrl = 'http://localhost:3002/protected';
    let filledUser = '';
    let filledPass = '';
    let submitted = false;
    let authed = false;

    const mockPage = {
      url: () => currentUrl,
      goto: async (url: string) => {
        // simulate login middleware redirect when unauthenticated
        if (url === 'http://localhost:3002/protected' && !authed) {
          currentUrl = 'http://localhost:3002/login';
        } else {
          currentUrl = url;
        }
      },
      evaluate: async (fn: any, arg: any) => {
        const fnStr = fn ? fn.toString() : '';
        if (fnStr.includes('isWall') || fnStr.includes('userSelectors')) {
          return {
            isLoginWall: currentUrl.includes('/login'),
            selectors: {
              userSelector: 'input[type="email"]',
              passSelector: 'input[type="password"]',
              submitSelector: 'button[type="submit"]',
            },
          };
        }
        return false;
      },
      fill: async (selector: string, value: string) => {
        if (selector.includes('email') || selector.includes('user')) filledUser = value;
        if (selector.includes('password')) filledPass = value;
      },
      click: async () => {
        submitted = true;
        authed = true;
        currentUrl = 'http://localhost:3002/protected';
      },
      waitForLoadState: async () => {},
      waitForTimeout: async () => {},
      context: () => ({
        cookies: async () => (authed ? [{ name: 'auth_session', value: 'valid-token' }] : []),
      }),
    } as any;

    const res = await ensureAuthenticated(mockPage, 'http://localhost:3002/protected', {
      username: 'tester@example.com',
      password: 'mypassword123',
    });

    expect(res.success).toBe(true);
    expect(filledUser).toBe('tester@example.com');
    expect(filledPass).toBe('mypassword123');
    expect(submitted).toBe(true);
    expect(res.finalUrl).toBe('http://localhost:3002/protected');
  });

  it('should automatically extract inline credentials from user prompt text', () => {
    const creds = extractCredentialsFromText(
      'Tolong test checkout pakai email: admin@glitchmart.com password: SuperSecret123!'
    );
    expect(creds).toEqual({
      username: 'admin@glitchmart.com',
      password: 'SuperSecret123!',
    });

    expect(extractCredentialsFromText('Test halaman home tanpa login')).toBeNull();
  });

  it('should register, verify password, issue session token, and revoke session for Gremlin dashboard login', async () => {
    const uniqueEmail = `qa-${Date.now()}@gremlin.local`;
    const user = await usersRepo.create({
      email: uniqueEmail,
      name: 'QA Tester',
      password: 'StrongPassword123!',
    });

    const found = usersRepo.findByEmail(uniqueEmail)!;
    expect(found.email).toBe(uniqueEmail);
    expect(await Bun.password.verify('StrongPassword123!', found.passwordHash)).toBe(true);
    expect(await Bun.password.verify('WrongPass', found.passwordHash)).toBe(false);

    const session = authSessionsRepo.create(user.id);
    const validated = authSessionsRepo.validate(session.token);
    expect(validated?.id).toBe(user.id);

    authSessionsRepo.revoke(session.token);
    expect(authSessionsRepo.validate(session.token)).toBeNull();
  });

  it('should generate hashed Open API keys, enforce scopes, and support revocation', () => {
    const { record, rawKey } = apiKeysRepo.create({
      name: 'Telegram QA Bot Test',
      scopes: ['tests:generate', 'runs:read'],
    });

    expect(rawKey.startsWith('grm_live_')).toBe(true);
    expect(record.keyPrefix.startsWith('grm_live_')).toBe(true);

    // Allowed scope succeeds
    const verified = apiKeysRepo.verify(rawKey, 'tests:generate');
    expect(verified?.id).toBe(record.id);
    expect(verified?.lastUsedAt).not.toBeNull();

    // Disallowed scope rejected
    expect(apiKeysRepo.verify(rawKey, 'runs:write')).toBeNull();

    // Revoked key rejected
    expect(apiKeysRepo.revoke(record.id)).toBe(true);
    expect(apiKeysRepo.verify(rawKey, 'tests:generate')).toBeNull();

    // Cleanup
    apiKeysRepo.delete(record.id);
  });

  it('should redact inline passwords from prompt text and generated task goals', async () => {
    const raw = 'Login pakai email: admin@glitchmart.com password: SuperSecret123! lalu checkout';
    const redacted = redactCredentialsFromText(raw);
    expect(redacted).not.toContain('SuperSecret123!');
    expect(redacted).toContain('password: [REDACTED]');

    const redactedQuoted = redactCredentialsFromText('user=alice pass="My Secret#1"');
    expect(redactedQuoted).not.toContain('My Secret#1');
    expect(redactedQuoted).toContain('pass=[REDACTED]');

    const plan = await generateOnePromptTasks({
      url: 'http://localhost:3002',
      prompt: raw,
      testType: 'functional_e2e',
    });
    expect(plan.detectedCredentials).toEqual({
      username: 'admin@glitchmart.com',
      source: 'prompt',
    });
    for (const task of plan.tasks) {
      expect(task.title).not.toContain('SuperSecret123!');
      expect(task.goal).not.toContain('SuperSecret123!');
      expect(task.stepByStep.length).toBeGreaterThanOrEqual(3);
      expect(task.stepByStep.join(' ')).not.toContain('SuperSecret123!');
    }

    // Natural slash & Indonesian phrasing
    expect(extractCredentialsFromText('login pakai tester@app.com / PassRahasia99')).toEqual({
      username: 'tester@app.com',
      password: 'PassRahasia99',
    });
    expect(redactCredentialsFromText('login pakai tester@app.com / PassRahasia99')).not.toContain(
      'PassRahasia99'
    );
  });

  it('should execute 1x fast negative login check then happy-path login and stay on dashboard when targetUrl is /login', async () => {
    let currentUrl = 'http://localhost:3002/login';
    let loggedIn = false;
    const submittedPasswords: string[] = [];

    const mockPage = {
      url: () => currentUrl,
      goto: async (url: string) => {
        currentUrl = url;
      },
      fill: async (selector: string, value: string) => {
        if (selector.includes('pass')) {
          submittedPasswords.push(value);
        }
      },
      click: async () => {
        const lastPass = submittedPasswords[submittedPasswords.length - 1];
        if (lastPass === 'RealPass123!') {
          loggedIn = true;
          currentUrl = 'http://localhost:3002/dashboard';
        }
      },
      waitForLoadState: async () => {},
      waitForTimeout: async () => {},
      context: () => ({
        cookies: async () => (loggedIn ? [{ name: 'session_token', value: 'tok_ok' }] : []),
      }),
      evaluate: async (fn: any) => {
        const fnStr = fn.toString();
        if (fnStr.includes('isLoginWall')) {
          return {
            isLoginWall: !loggedIn,
            selectors: {
              userSelector: '#email',
              passSelector: '#password',
              submitSelector: 'button[type="submit"]',
            },
          };
        }
        if (fnStr.includes('selectorsToCheck')) {
          return 'Invalid email or password';
        }
        return false;
      },
    } as any;

    const res = await ensureAuthenticated(
      mockPage,
      'http://localhost:3002/login',
      { username: 'qa@rexensoft.com', password: 'RealPass123!' },
      { runNegativeFirst: true }
    );

    expect(submittedPasswords.length).toBe(2);
    expect(submittedPasswords[0]).not.toBe('RealPass123!');
    expect(submittedPasswords[1]).toBe('RealPass123!');
    expect(res.negativeCheck?.executed).toBe(true);
    expect(res.negativeCheck?.passed).toBe(true);
    expect(res.negativeCheck?.errorMessage).toBe('Invalid email or password');
    expect(res.success).toBe(true);
    expect(res.finalUrl).toBe('http://localhost:3002/dashboard');
  });

  it('should NOT treat /login page with XSRF-TOKEN or guest session cookie as already logged in', async () => {
    let currentUrl = 'https://protask.rexensoft.com/login';
    let loggedIn = false;
    const submittedPasswords: string[] = [];

    const mockPage = {
      url: () => currentUrl,
      goto: async (url: string) => {
        currentUrl = url;
      },
      fill: async (selector: string, value: string) => {
        if (selector.includes('pass')) submittedPasswords.push(value);
      },
      click: async () => {
        if (submittedPasswords[submittedPasswords.length - 1] === 'SecretPass!') {
          loggedIn = true;
          currentUrl = 'https://protask.rexensoft.com/dashboard';
        }
      },
      waitForLoadState: async () => {},
      waitForTimeout: async () => {},
      context: () => ({
        // Guest XSRF-TOKEN & laravel_session exist BEFORE login!
        cookies: async () => [
          { name: 'XSRF-TOKEN', value: 'csrf-123' },
          { name: 'protask_session', value: 'guest-sess-456' },
        ],
      }),
      evaluate: async (fn: any) => {
        const fnStr = fn.toString();
        if (fnStr.includes('isLoginWall')) {
          return {
            isLoginWall: !loggedIn,
            selectors: {
              userSelector: '#email',
              passSelector: '#password',
              submitSelector: 'button[type="submit"]',
            },
          };
        }
        return false;
      },
    } as any;

    const res = await ensureAuthenticated(
      mockPage,
      'https://protask.rexensoft.com/login',
      { username: 'qa@rexensoft.com', password: 'SecretPass!' },
      { runNegativeFirst: true }
    );

    // Must actually execute negative + positive login instead of short-circuiting on guest cookies!
    expect(submittedPasswords.length).toBe(2);
    expect(res.negativeCheck?.executed).toBe(true);
    expect(res.success).toBe(true);
    expect(res.finalUrl).toBe('https://protask.rexensoft.com/dashboard');
  });

  it('should cleanly logout by clearing cookies and web storage between Phase 1 and Phase 2 loops', async () => {
    let cookiesCleared = false;
    let storageCleared = false;
    const mockPage = {
      context: () => ({
        clearCookies: async () => {
          cookiesCleared = true;
        },
      }),
      evaluate: async () => {
        storageCleared = true;
      },
    } as any;

    const logoutRes = await performLogout(mockPage);
    expect(logoutRes.success).toBe(true);
    expect(cookiesCleared).toBe(true);
    expect(storageCleared).toBe(true);
  });
});

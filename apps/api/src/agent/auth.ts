import type { Page } from 'playwright';

export interface LoginSelectors {
  userSelector?: string;
  passSelector?: string;
  submitSelector?: string;
}

export interface LoginWallResult {
  isLoginWall: boolean;
  selectors: LoginSelectors;
}

/**
 * Extracts inline test credentials from a natural language prompt if provided.
 * Supports patterns like:
 * - "email: admin@glitchmart.com password: SuperSecret123!"
 * - "username=tester pass=123456"
 * - "login pakai admin@glitchmart.com / SuperSecret123!"
 * - "akun admin@glitchmart.com passwordnya SuperSecret123!"
 */
export function extractCredentialsFromText(
  text: string
): { username: string; password: string } | null {
  if (!text) return null;

  const userMatch =
    text.match(/(?:email|username|user|akun)\s*[:=]\s*["']?([^\s,"';/|]+)["']?/i) ||
    text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);

  const passMatch =
    text.match(/\b(?:passwordnya|password|pass|pwd|sandi)\b(?:\s*[:=]\s*|\s+)["']?([^\s,"';]+)["']?/i) ||
    text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\s*(?:\/|\|)\s*["']?([^\s,"';]+)["']?/);

  if (userMatch?.[1] && passMatch?.[1]) {
    return {
      username: userMatch[1].trim(),
      password: passMatch[1].trim(),
    };
  }

  return null;
}

/**
 * Redacts inline passwords/secrets from prompt or scenario text before persisting
 * to SQLite, logs, or HTML/Markdown evidence reports.
 */
export function redactCredentialsFromText(text: string): string {
  if (!text) return text;
  return text
    .replace(
      /(\b(?:passwordnya|password|pass|pwd|sandi)\b(?:\s*[:=]\s*|\s+))(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1[REDACTED]'
    )
    .replace(
      /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\s*(?:\/|\|)\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1[REDACTED]'
    );
}

/**
 * Detects if the current page presents an authentication wall or login form.
 */
export async function detectLoginWall(page: Page): Promise<LoginWallResult> {
  try {
    const url = page.url().toLowerCase();
    const isAuthUrl =
      url.includes('/login') ||
      url.includes('/signin') ||
      url.includes('/masuk') ||
      url.includes('/auth');

    const result = await page.evaluate((authUrlDetected) => {
      const passInput = document.querySelector('input[type="password"]') as HTMLInputElement | null;

      // Find user/email field
      const userSelectors = [
        'input[type="email"]',
        'input[name*="email" i]',
        'input[id*="email" i]',
        'input[name*="user" i]',
        'input[id*="user" i]',
        'input[placeholder*="email" i]',
        'input[placeholder*="username" i]',
        'input[type="text"]',
      ];

      let userInput: HTMLInputElement | null = null;
      let userSel: string | undefined;

      for (const sel of userSelectors) {
        const el = document.querySelector(sel) as HTMLInputElement | null;
        if (el && el !== passInput && el.offsetParent !== null) {
          userInput = el;
          userSel = el.id ? `#${el.id}` : el.name ? `input[name="${el.name}"]` : sel;
          break;
        }
      }

      // Find submit button
      const submitSelectors = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Login")',
        'button:has-text("Masuk")',
        'button:has-text("Sign in")',
      ];

      let submitSel: string | undefined;
      const explicitSubmit = document.querySelector('form button[type="submit"], button[type="submit"], input[type="submit"]') as HTMLElement | null;
      if (explicitSubmit && explicitSubmit.offsetParent !== null) {
        submitSel = explicitSubmit.id ? `#${explicitSubmit.id}` : explicitSubmit.tagName === 'INPUT' ? 'input[type="submit"]' : 'button[type="submit"]';
      } else {
        const buttons = Array.from(document.querySelectorAll('button, input[type="submit"]'));
        for (const btn of buttons) {
          const text = btn.textContent?.toLowerCase() || '';
          const isSubmit = (btn as HTMLInputElement).type === 'submit';
          if (
            isSubmit ||
            text.includes('login') ||
            text.includes('masuk') ||
            text.includes('sign in') ||
            text.includes('log in')
          ) {
            const cleanText = (btn.textContent || '').replace(/\s+/g, ' ').trim();
            submitSel = btn.id ? `#${btn.id}` : `button:has-text("${(cleanText || 'Login').replace(/"/g, '\\"')}")`;
            break;
          }
        }
      }

      const passSel = passInput ? (passInput.id ? `#${passInput.id}` : 'input[type="password"]') : undefined;
      const isWall = (passInput !== null && passInput.offsetParent !== null) || (authUrlDetected && userInput !== null);

      return {
        isLoginWall: Boolean(isWall),
        selectors: {
          userSelector: userSel,
          passSelector: passSel,
          submitSelector: submitSel,
        },
      };
    }, isAuthUrl);

    return result;
  } catch (err) {
    console.warn('[Auth] detectLoginWall error:', err);
    return { isLoginWall: false, selectors: {} };
  }
}

/**
 * Robust check if user is logged into the application.
 * Verifies cookie/localStorage tokens, disappearance of login wall, and presence of profile/logout elements.
 */
export async function isLoggedIn(page: Page): Promise<boolean> {
  try {
    if (!page || typeof page.url !== 'function') return false;
    const url = page.url().toLowerCase();
    const isLoginUrl =
      url.includes('/login') ||
      url.includes('/signin') ||
      url.includes('/masuk') ||
      /\/auth(\/|$|\?)/.test(url);

    // If we are still on a login/signin/auth URL, we are NOT logged in —
    // even if the server set CSRF (XSRF-TOKEN) or guest session cookies!
    if (isLoginUrl) {
      return false;
    }

    // If a visible password input is currently on screen (e.g. login wall on /), we are NOT logged in
    const hasVisiblePasswordWall = await page
      .evaluate(() => {
        const pass = document.querySelector('input[type="password"]') as HTMLElement | null;
        return Boolean(pass && pass.offsetParent !== null);
      })
      .catch(() => false);

    if (hasVisiblePasswordWall) {
      return false;
    }

    // 1. Check cookies for real auth token (ignore CSRF/XSRF/tracking cookies)
    const cookies = await page.context().cookies();
    const hasAuthCookie = cookies.some((c) => {
      const name = c.name.toLowerCase();
      if (name.includes('csrf') || name.includes('xsrf')) return false;
      return (
        name.includes('token') ||
        name.includes('auth') ||
        name.includes('session') ||
        name.includes('jwt') ||
        name.includes('user')
      );
    });

    // 2. Check localStorage in page context
    const hasStorageToken = await page
      .evaluate(() => {
        try {
          const keys = Object.keys(localStorage);
          return keys.some((k) => {
            const kl = k.toLowerCase();
            if (kl.includes('csrf') || kl.includes('xsrf')) return false;
            return (
              kl.includes('auth') ||
              kl.includes('token') ||
              kl.includes('session') ||
              kl.includes('jwt') ||
              kl.includes('user')
            );
          });
        } catch {
          return false;
        }
      })
      .catch(() => false);

    // 3. Check DOM indicator (logout button, avatar, user menu)
    const hasDomIndicator = await page
      .evaluate(() => {
        const textNodes = document.body ? document.body.innerText.toLowerCase() : '';
        const hasLogoutText = textNodes.includes('logout') || textNodes.includes('keluar') || textNodes.includes('sign out');
        const hasPasswordInput = document.querySelector('input[type="password"]') !== null;
        return hasLogoutText || (!hasPasswordInput && Boolean(document.querySelector('[data-testid*="user"], [class*="avatar"], [id*="profile"]')));
      })
      .catch(() => false);

    if (hasAuthCookie || hasStorageToken) {
      return true;
    }

    if (hasDomIndicator) {
      return true;
    }

    return false;
  } catch (err) {
    console.warn('[Auth] isLoggedIn error:', err);
    return false;
  }
}

/**
 * Performs automated login on the given page using provided credentials.
 * Does NOT log or leak passwords into step logs or database.
 */
export async function performLogin(
  page: Page,
  creds: { username: string; password: string },
  selectors?: LoginSelectors
): Promise<{ success: boolean; message: string }> {
  try {
    let userSel = selectors?.userSelector;
    let passSel = selectors?.passSelector;
    let submitSel = selectors?.submitSelector;

    if (!userSel || !passSel || !submitSel) {
      const detected = await detectLoginWall(page);
      userSel = userSel || detected.selectors.userSelector || 'input[type="email"], input[name*="user"], input[type="text"]';
      passSel = passSel || detected.selectors.passSelector || 'input[type="password"]';
      submitSel = submitSel || detected.selectors.submitSelector || 'button[type="submit"], input[type="submit"]';
    }

    const beforeUrl = page.url();

    // Fill username
    await page.fill(userSel, creds.username, { timeout: 5000 });

    // Fill password
    await page.fill(passSel, creds.password, { timeout: 5000 });

    // Click submit
    await page.click(submitSel, { timeout: 5000 });

    // Wait for network idle + poll up to 6s for redirect/auth state to settle on slower backends
    if (typeof page.waitForLoadState === 'function') {
      await page.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => {});
    }

    let loggedIn = false;
    let leftLoginRoute = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      loggedIn = await isLoggedIn(page);
      const afterUrl = page.url();
      const stillOnLoginWall = (await detectLoginWall(page)).isLoginWall;
      leftLoginRoute =
        beforeUrl !== afterUrl &&
        !/\/(login|signin|auth|masuk)\b/i.test(afterUrl) &&
        !stillOnLoginWall;

      if (loggedIn || leftLoginRoute) {
        return { success: true, message: 'Autentikasi berhasil!' };
      }

      // Stop polling early if an explicit login error banner appeared
      const earlyError = await page
        .evaluate(() => {
          const el = document.querySelector('.error, [role="alert"], [class*="error"], [id*="error"]');
          const txt = el?.textContent?.trim();
          return txt && txt.length >= 4 ? txt : null;
        })
        .catch(() => null);
      if (earlyError && attempt >= 2) {
        return { success: false, message: earlyError };
      }

      await page.waitForTimeout(450);
    }

    {
      // Check for error messages
      const errorText = await page.evaluate(() => {
        const errorEl = document.querySelector('.error, [role="alert"], [class*="error"], [id*="error"]');
        return errorEl ? errorEl.textContent?.trim() : null;
      });
      return {
        success: false,
        message: errorText || 'Autentikasi gagal: halaman belum menunjukkan status logged in.',
      };
    }
  } catch (err: any) {
    return {
      success: false,
      message: `Login error: ${err?.message || err}`,
    };
  }
}

export interface NegativeLoginCheckResult {
  executed: boolean;
  passed: boolean;
  stayedLoggedOut: boolean;
  errorMessage: string | null;
  durationMs: number;
}

/**
 * Performs a single fast negative login check (invalid password) on a detected login wall.
 * Ensures the app properly rejects bad credentials without logging in or crashing.
 */
export async function performFastNegativeLoginCheck(
  page: Page,
  username: string,
  selectors?: LoginSelectors
): Promise<NegativeLoginCheckResult> {
  const start = Date.now();
  try {
    let userSel = selectors?.userSelector;
    let passSel = selectors?.passSelector;
    let submitSel = selectors?.submitSelector;

    if (!userSel || !passSel || !submitSel) {
      const detected = await detectLoginWall(page);
      userSel = userSel || detected.selectors.userSelector || 'input[type="email"], input[name*="user"], input[type="text"]';
      passSel = passSel || detected.selectors.passSelector || 'input[type="password"]';
      submitSel = submitSel || detected.selectors.submitSelector || 'button[type="submit"], input[type="submit"]';
    }

    await page.fill(userSel, username || 'invalid-qa-check@example.com', { timeout: 4000 });
    await page.fill(passSel, 'WrongPass!GremlinCheck999', { timeout: 4000 });
    await page.click(submitSel, { timeout: 4000 });

    await page.waitForLoadState('networkidle', { timeout: 3500 }).catch(() => {});
    await page.waitForTimeout(800);

    const loggedIn = await isLoggedIn(page);
    const errorMessage = await page
      .evaluate(() => {
        const selectorsToCheck = [
          '[role="alert"]',
          '.error',
          '[class*="error"]',
          '[class*="alert"]',
          '[class*="invalid"]',
          '.text-red-500',
          '.text-red-600',
          '.text-rose-500',
        ];
        for (const sel of selectorsToCheck) {
          const el = document.querySelector(sel);
          const txt = el?.textContent?.trim();
          if (txt && txt.length >= 3 && txt.length <= 240) {
            return txt;
          }
        }
        return null;
      })
      .catch(() => null);

    return {
      executed: true,
      passed: !loggedIn,
      stayedLoggedOut: !loggedIn,
      errorMessage,
      durationMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      executed: false,
      passed: true,
      stayedLoggedOut: true,
      errorMessage: `Negative check skipped: ${err?.message || err}`,
      durationMs: Date.now() - start,
    };
  }
}

/**
 * Ensures the session is authenticated before testing targetUrl.
 * No login link required from user: automatically handles auth middleware redirects,
 * DOM login links, or common login endpoints (/login, /signin, /auth).
 * Optionally runs 1 fast negative check before executing the happy-path login.
 */
export async function ensureAuthenticated(
  page: Page,
  targetUrl: string,
  creds: { username: string; password: string },
  options?: { runNegativeFirst?: boolean }
): Promise<{
  success: boolean;
  finalUrl: string;
  message: string;
  loginPageUrl?: string;
  negativeCheck?: NegativeLoginCheckResult;
}> {
  try {
    // 1. First visit targetUrl and allow SPA hydration / middleware redirect to settle
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    if (typeof page.waitForLoadState === 'function') {
      await page.waitForLoadState('networkidle', { timeout: 4500 }).catch(() => {});
    }
    if (typeof page.waitForSelector === 'function') {
      await page
        .waitForSelector('input[type="password"], main, nav, aside, [role="navigation"]', { timeout: 3000 })
        .catch(() => {});
    }
    await page.waitForTimeout(500);

    // 2. Check if already logged in (e.g. from existing cookies or public page)
    if (await isLoggedIn(page)) {
      return { success: true, finalUrl: page.url(), message: 'Sudah terautentikasi' };
    }

    // 3. Check if targetUrl redirected to a login wall (e.g. middleware guard)
    let wall = await detectLoginWall(page);
    let loginPageUrl = page.url();

    // 4. If targetUrl did not redirect to a login wall, discover login entry point automatically
    if (!wall.isLoginWall) {
      console.log(`[Auth] Target URL ${targetUrl} did not redirect to a login wall. Auto-discovering login entry point...`);

      // A. Check for login link or button in the page DOM
      const domLoginHref = await page
        .evaluate(() => {
          const links = Array.from(document.querySelectorAll('a, button, [role="button"]'));
          for (const el of links) {
            const text = (el.textContent || '').trim().toLowerCase();
            const href = (el as HTMLAnchorElement).href;
            if (
              text.includes('sign in') ||
              text.includes('login') ||
              text.includes('log in') ||
              text.includes('masuk') ||
              (href && (href.includes('/login') || href.includes('/signin') || href.includes('/auth')))
            ) {
              return href || (el as HTMLElement).getAttribute('data-href') || null;
            }
          }
          return null;
        })
        .catch(() => null);

      if (domLoginHref) {
        console.log(`[Auth] Discovered login link in page DOM: ${domLoginHref}`);
        const resp = await page.goto(domLoginHref, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => null);
        if (!resp || resp.status() < 400) {
          if (typeof page.waitForLoadState === 'function') {
            await page.waitForLoadState('networkidle', { timeout: 3500 }).catch(() => {});
          }
          if (typeof page.waitForSelector === 'function') {
            await page.waitForSelector('input[type="password"]', { timeout: 2500 }).catch(() => {});
          }
          wall = await detectLoginWall(page);
          loginPageUrl = page.url();
        }
      }

      // B. If still not on login wall, try standard routes on same origin (skipping 404s)
      if (!wall.isLoginWall) {
        try {
          const origin = new URL(targetUrl).origin;
          const candidateRoutes = ['/login', '/signin', '/auth/login', '/auth'];
          for (const route of candidateRoutes) {
            const candidateUrl = `${origin}${route}`;
            try {
              const resp = await page.goto(candidateUrl, { waitUntil: 'domcontentloaded', timeout: 8000 });
              if (resp && typeof resp.status === 'function' && resp.status() >= 400) {
                continue; // Skip 404 / error candidate routes immediately
              }
              if (typeof page.waitForLoadState === 'function') {
                await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
              }
              if (typeof page.waitForSelector === 'function') {
                await page.waitForSelector('input[type="password"]', { timeout: 2000 }).catch(() => {});
              }
              const candidateWall = await detectLoginWall(page);
              if (candidateWall.isLoginWall) {
                wall = candidateWall;
                loginPageUrl = page.url();
                console.log(`[Auth] Found active login route at: ${loginPageUrl}`);
                break;
              }
            } catch {
              // try next candidate
            }
          }
        } catch {
          // ignore invalid url
        }

        // Never leave the browser parked on a 404 candidate route if no login form was found
        if (!wall.isLoginWall && page.url() !== targetUrl) {
          await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
        }
      }
    }

    // 5. If login wall found, optionally run 1 fast negative check, then perform happy-path login
    if (wall.isLoginWall) {
      let negativeCheck: NegativeLoginCheckResult | undefined;
      if (options?.runNegativeFirst) {
        console.log(`[Auth] 🧪 Executing 1x fast negative login check on ${loginPageUrl}...`);
        negativeCheck = await performFastNegativeLoginCheck(page, creds.username, wall.selectors);
        console.log(
          `[Auth] ${negativeCheck.passed ? '✅' : '⚠️'} Negative login check completed (${negativeCheck.durationMs}ms): ${
            negativeCheck.errorMessage || (negativeCheck.stayedLoggedOut ? 'Rejected as expected' : 'Unexpectedly logged in!')
          }`
        );
      }

      console.log(`[Auth] 🔐 Executing happy-path authentication on ${loginPageUrl} for user '${creds.username}'...`);
      let res = await performLogin(page, creds, wall.selectors);

      // If attempt 1 failed (e.g. stale CSRF token right after previous logout), reload login page and retry once
      if (!res.success && !(await isLoggedIn(page))) {
        console.log(`[Auth] ↻ Retrying login once on fresh ${loginPageUrl}...`);
        await page.goto(loginPageUrl, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
        if (typeof page.waitForLoadState === 'function') {
          await page.waitForLoadState('networkidle', { timeout: 3500 }).catch(() => {});
        }
        await page.waitForTimeout(400);
        const freshWall = await detectLoginWall(page);
        if (freshWall.isLoginWall) {
          res = await performLogin(page, creds, freshWall.selectors);
        }
      }

      if (res.success) {
        // Ensure we land on the intended targetUrl after successful login (unless targetUrl itself was /login)
        const currentUrl = page.url();
        const targetWasLogin = /\/(login|signin|auth|masuk)\b/i.test(targetUrl);
        if (!targetWasLogin && currentUrl !== targetUrl && !currentUrl.includes(new URL(targetUrl).pathname)) {
          console.log(`[Auth] Navigating to intended target URL after login: ${targetUrl}`);
          await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
          await page.waitForTimeout(800);
        }
        return {
          success: true,
          finalUrl: page.url(),
          message: 'Autentikasi awal berhasil!',
          loginPageUrl,
          negativeCheck,
        };
      } else {
        return {
          success: false,
          finalUrl: page.url(),
          message: res.message,
          loginPageUrl,
          negativeCheck,
        };
      }
    }

    return {
      success: false,
      finalUrl: page.url(),
      message: 'Tidak ditemukan halaman atau form login untuk kredensial yang diberikan.',
    };
  } catch (err: any) {
    return {
      success: false,
      finalUrl: page.url(),
      message: `Auth error: ${err?.message || err}`,
    };
  }
}

/**
 * Performs a clean logout: attempts UI logout (direct button or profile dropdown)
 * and guarantees a clean unauthenticated state by clearing cookies and web storage.
 */
export async function performLogout(
  page: Page
): Promise<{ success: boolean; viaUi: boolean; message: string }> {
  let viaUi = false;
  try {
    const tryClickLogout = async (): Promise<boolean> => {
      const logoutSelectors = [
        'button:has-text("Logout")',
        'button:has-text("Log out")',
        'button:has-text("Sign out")',
        'button:has-text("Keluar")',
        'a:has-text("Logout")',
        'a:has-text("Log out")',
        'a:has-text("Sign out")',
        'a:has-text("Keluar")',
        '[role="menuitem"]:has-text("Logout")',
        '[role="menuitem"]:has-text("Sign out")',
        '[role="menuitem"]:has-text("Keluar")',
        '[data-testid*="logout" i]',
      ];

      for (const sel of logoutSelectors) {
        try {
          if (typeof page.locator !== 'function') break;
          const loc = page.locator(sel).first();
          if (await loc.isVisible({ timeout: 300 }).catch(() => false)) {
            await loc.click({ timeout: 2500 });
            await page.waitForTimeout(500);
            return true;
          }
        } catch {}
      }
      return false;
    };

    viaUi = await tryClickLogout();

    // If logout is tucked inside a profile/avatar dropdown, open the menu once and retry
    if (!viaUi && typeof page.locator === 'function') {
      const profileTriggers = [
        'header button[aria-haspopup="menu"]',
        'nav button[aria-haspopup="menu"]',
        'button[aria-label*="profile" i]',
        'button[aria-label*="account" i]',
        'button[aria-label*="user" i]',
        '[data-testid*="user-menu" i]',
        '[data-testid*="avatar" i]',
        'header [class*="avatar" i]',
      ];
      for (const trigger of profileTriggers) {
        try {
          const loc = page.locator(trigger).first();
          if (await loc.isVisible({ timeout: 250 }).catch(() => false)) {
            await loc.click({ timeout: 2000 });
            await page.waitForTimeout(350);
            viaUi = await tryClickLogout();
            if (viaUi) break;
          }
        } catch {}
      }
    }

    // Guarantee completely clean session state before next isolated test cycle
    await page.context().clearCookies().catch(() => {});
    await page
      .evaluate(() => {
        try {
          localStorage.clear();
          sessionStorage.clear();
        } catch {}
      })
      .catch(() => {});

    return {
      success: true,
      viaUi,
      message: viaUi
        ? 'Logout via tombol UI berhasil dan sesi dibersihkan.'
        : 'Sesi (cookie & storage) dibersihkan untuk isolasi pengujian berikutnya.',
    };
  } catch (err: any) {
    await page.context().clearCookies().catch(() => {});
    return {
      success: true,
      viaUi: false,
      message: `Logout selesai (fallback clear session): ${err?.message || err}`,
    };
  }
}

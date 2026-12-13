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
 */
export function extractCredentialsFromText(
  text: string
): { username: string; password: string } | null {
  if (!text) return null;

  const userMatch =
    text.match(/(?:email|username|user|akun)\s*[:=]\s*["']?([^\s,"';]+)["']?/i) ||
    text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);

  const passMatch = text.match(/(?:password|pass|pwd|sandi)\s*[:=]\s*["']?([^\s,"';]+)["']?/i);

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
  return text.replace(
    /((?:password|pass|pwd|sandi)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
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
          submitSel = btn.id ? `#${btn.id}` : `button:has-text("${btn.textContent?.trim() || 'Login'}")`;
          break;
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
    const isLoginUrl = url.includes('/login') || url.includes('/signin') || url.includes('/auth');

    // 1. Check cookies for auth token
    const cookies = await page.context().cookies();
    const hasAuthCookie = cookies.some((c) => {
      const name = c.name.toLowerCase();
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

    if (!isLoginUrl && hasDomIndicator) {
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

    // Fill username
    await page.fill(userSel, creds.username, { timeout: 5000 });

    // Fill password
    await page.fill(passSel, creds.password, { timeout: 5000 });

    // Click submit
    await page.click(submitSel, { timeout: 5000 });

    // Wait for network idle or DOM navigation
    await page.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => {});
    await page.waitForTimeout(1000);

    const loggedIn = await isLoggedIn(page);
    if (loggedIn) {
      return { success: true, message: 'Autentikasi berhasil!' };
    } else {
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

/**
 * Ensures the session is authenticated before testing targetUrl.
 * No login link required from user: automatically handles auth middleware redirects,
 * DOM login links, or common login endpoints (/login, /signin, /auth).
 * Navigates to targetUrl in authenticated state upon success.
 */
export async function ensureAuthenticated(
  page: Page,
  targetUrl: string,
  creds: { username: string; password: string }
): Promise<{ success: boolean; finalUrl: string; message: string }> {
  try {
    // 1. First visit targetUrl to check if application middleware redirects to a login wall
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600); // Allow any client-side redirect / middleware to settle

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
        await page.goto(domLoginHref, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(600);
        wall = await detectLoginWall(page);
        loginPageUrl = page.url();
      }

      // B. If still not on login wall, try standard routes on same origin (/login, /signin, /auth)
      if (!wall.isLoginWall) {
        try {
          const origin = new URL(targetUrl).origin;
          const candidateRoutes = ['/login', '/signin', '/auth/login', '/auth'];
          for (const route of candidateRoutes) {
            const candidateUrl = `${origin}${route}`;
            try {
              await page.goto(candidateUrl, { waitUntil: 'domcontentloaded', timeout: 8000 });
              await page.waitForTimeout(500);
              const candidateWall = await detectLoginWall(page);
              if (candidateWall.isLoginWall) {
                wall = candidateWall;
                loginPageUrl = candidateUrl;
                console.log(`[Auth] Found active login route at: ${candidateUrl}`);
                break;
              }
            } catch {
              // try next candidate
            }
          }
        } catch {
          // ignore invalid url
        }
      }
    }

    // 5. If login wall found, perform login with provided credentials
    if (wall.isLoginWall) {
      console.log(`[Auth] 🔐 Executing authentication on ${loginPageUrl} for user '${creds.username}'...`);
      const res = await performLogin(page, creds, wall.selectors);

      if (res.success) {
        // Ensure we land on the intended targetUrl after successful login
        const currentUrl = page.url();
        if (currentUrl !== targetUrl && !currentUrl.includes(new URL(targetUrl).pathname)) {
          console.log(`[Auth] Navigating to intended target URL after login: ${targetUrl}`);
          await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
          await page.waitForTimeout(800);
        }
        return { success: true, finalUrl: page.url(), message: 'Autentikasi awal berhasil!' };
      } else {
        return { success: false, finalUrl: page.url(), message: res.message };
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

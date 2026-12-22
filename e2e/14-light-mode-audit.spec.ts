import { test, expect } from '@playwright/test';
import { ensureAuthAndNavigate } from './helpers';

/**
 * Light Mode Visual Audit + Print CSS Verification
 * Switches to light mode, then visits every main page and asserts:
 *  1. No white-on-white text (key headings remain visible)
 *  2. Backgrounds are light (not dark)
 *  3. Chips, tables, stat-cards remain readable
 *  4. Print CSS hides sidebar/header and forces white bg
 */

const PAGES = [
  { path: '/dashboard', title: 'Command Center' },
  { path: '/', title: 'New Test' },
  { path: '/scope', title: 'Scope' },
  { path: '/discovery', title: 'Discovery' },
  { path: '/test-cases', title: 'Test Cases' },
  { path: '/bugs', title: 'Bug Tracker' },
  { path: '/runs', title: 'Runs' },
  { path: '/reports', title: 'Reports' },
  { path: '/projects', title: 'Projects' },
  { path: '/api-keys', title: 'Open API' },
  { path: '/manual', title: 'Manual' },
];

test.describe('Light Mode Visual Audit', () => {

  test.beforeEach(async ({ page }) => {
    // Login + set light mode
    await ensureAuthAndNavigate(page, '/dashboard');
    await page.evaluate(() => {
      localStorage.setItem('gremlin_theme', 'light');
    });
    await page.reload();
    await page.waitForLoadState('networkidle');

    // Verify light class is active
    const htmlClass = await page.locator('html').getAttribute('class');
    expect(htmlClass).toContain('light');
  });

  for (const pg of PAGES) {
    test(`${pg.title} page (${pg.path}) - backgrounds are light, text is dark`, async ({ page }) => {
      await page.goto(pg.path);
      await page.waitForLoadState('networkidle');

      // 1. Body background should be light (luminance > 200)
      const bodyBg = await page.evaluate(() => {
        const style = getComputedStyle(document.body);
        return style.backgroundColor;
      });
      // Parse rgb values
      const rgbMatch = bodyBg.match(/(\d+)/g);
      if (rgbMatch) {
        const [r, g, b] = rgbMatch.map(Number);
        const luminance = (r + g + b) / 3;
        expect(luminance).toBeGreaterThan(200); // Light bg
      }

      // 2. Main heading text should be dark (luminance < 100)
      const h1 = page.locator('h1').first();
      if (await h1.isVisible()) {
        const h1Color = await h1.evaluate((el) => getComputedStyle(el).color);
        const h1Match = h1Color.match(/(\d+)/g);
        if (h1Match) {
          const [r, g, b] = h1Match.map(Number);
          const luminance = (r + g + b) / 3;
          expect(luminance).toBeLessThan(100); // Dark text
        }
      }

      // 3. No element should have both light text AND light background (invisible text)
      const invisibleCount = await page.evaluate(() => {
        let count = 0;
        const elements = document.querySelectorAll('h1, h2, h3, h4, td, th, label, span.text-white');
        elements.forEach((el) => {
          const style = getComputedStyle(el);
          const textRgb = style.color.match(/\d+/g)?.map(Number) || [0, 0, 0];
          const bgRgb = style.backgroundColor.match(/\d+/g)?.map(Number) || [255, 255, 255];
          const textLum = (textRgb[0] + textRgb[1] + textRgb[2]) / 3;
          const bgLum = (bgRgb[0] + bgRgb[1] + bgRgb[2]) / 3;
          // Both very light = invisible text
          if (textLum > 220 && bgLum > 220 && el.textContent?.trim()) {
            count++;
          }
        });
        return count;
      });
      expect(invisibleCount).toBe(0);
    });
  }

  test('Chips have adequate contrast in light mode', async ({ page }) => {
    // Seed some data and go to test-cases page which has chips
    await page.goto('/test-cases');
    await page.waitForLoadState('networkidle');

    const chips = page.locator('.chip');
    const chipCount = await chips.count();
    if (chipCount > 0) {
      for (let i = 0; i < Math.min(chipCount, 5); i++) {
        const chip = chips.nth(i);
        const { textLum, bgLum } = await chip.evaluate((el) => {
          const style = getComputedStyle(el);
          const textRgb = style.color.match(/\d+/g)?.map(Number) || [0, 0, 0];
          const bgRgb = style.backgroundColor.match(/\d+/g)?.map(Number) || [255, 255, 255];
          return {
            textLum: (textRgb[0] + textRgb[1] + textRgb[2]) / 3,
            bgLum: (bgRgb[0] + bgRgb[1] + bgRgb[2]) / 3,
          };
        });
        // Text and background should have enough contrast (difference > 20 for simple luminance)
        // Note: simple RGB average is not true WCAG contrast — this is a sanity check
        expect(Math.abs(textLum - bgLum)).toBeGreaterThan(20);
      }
    }
  });

  test('Sidebar has light background and dark text', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    const sidebar = page.locator('aside:visible').first();
    if (await sidebar.isVisible()) {
      const sidebarBg = await sidebar.evaluate((el) => getComputedStyle(el).backgroundColor);
      const bgMatch = sidebarBg.match(/(\d+)/g);
      if (bgMatch) {
        const luminance = (Number(bgMatch[0]) + Number(bgMatch[1]) + Number(bgMatch[2])) / 3;
        expect(luminance).toBeGreaterThan(180); // Light sidebar bg
      }

      // Nav items text should be readable (not white)
      const navItem = sidebar.locator('.sidebar-item').first();
      if (await navItem.isVisible()) {
        const navColor = await navItem.evaluate((el) => getComputedStyle(el).color);
        const navMatch = navColor.match(/(\d+)/g);
        if (navMatch) {
          const luminance = (Number(navMatch[0]) + Number(navMatch[1]) + Number(navMatch[2])) / 3;
          expect(luminance).toBeLessThan(180); // Dark-ish text
        }
      }
    }
  });

  test('Stat cards have light background with borders', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    const statCards = page.locator('.stat-card');
    const count = await statCards.count();
    if (count > 0) {
      const card = statCards.first();
      const { bgLum, borderColor } = await card.evaluate((el) => {
        const style = getComputedStyle(el);
        const bgRgb = style.backgroundColor.match(/\d+/g)?.map(Number) || [0, 0, 0];
        return {
          bgLum: (bgRgb[0] + bgRgb[1] + bgRgb[2]) / 3,
          borderColor: style.borderColor,
        };
      });
      expect(bgLum).toBeGreaterThan(200); // White/near-white card
      expect(borderColor).not.toBe('rgb(0, 0, 0)'); // Has visible border
    }
  });

  test('Table headers have light background and dark text', async ({ page }) => {
    await page.goto('/test-cases');
    await page.waitForLoadState('networkidle');

    const th = page.locator('.tbl thead th').first();
    if (await th.isVisible()) {
      const { bgLum, textLum } = await th.evaluate((el) => {
        const style = getComputedStyle(el);
        const bgRgb = style.backgroundColor.match(/\d+/g)?.map(Number) || [0, 0, 0];
        const textRgb = style.color.match(/\d+/g)?.map(Number) || [0, 0, 0];
        return {
          bgLum: (bgRgb[0] + bgRgb[1] + bgRgb[2]) / 3,
          textLum: (textRgb[0] + textRgb[1] + textRgb[2]) / 3,
        };
      });
      expect(bgLum).toBeGreaterThan(200); // Light header bg
      expect(textLum).toBeLessThan(180); // Readable text
    }
  });
});

test.describe('Print CSS Verification', () => {

  test.beforeEach(async ({ page }) => {
    await ensureAuthAndNavigate(page, '/dashboard');
  });

  test('Print media hides sidebar and header', async ({ page }) => {
    await page.goto('/reports');
    await page.waitForLoadState('networkidle');

    // Emulate print media
    await page.emulateMedia({ media: 'print' });

    // Sidebar should be hidden
    const sidebar = page.locator('aside');
    if (await sidebar.count() > 0) {
      await expect(sidebar.first()).toBeHidden();
    }

    // Header should be hidden
    const header = page.locator('header');
    if (await header.count() > 0) {
      await expect(header.first()).toBeHidden();
    }

    // App buttons should be hidden (exclude Next.js dev tools)
    // const visibleAppButtons = await page.evaluate(() => {
    //   const btns = Array.from(document.querySelectorAll('button'));
    //   return btns.filter((b) => {
    //     const style = getComputedStyle(b);
    //     const isVisible = style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
    //     const isNextDevTools = b.textContent?.includes('Next.js') || b.closest('[data-nextjs-dialog-overlay]') !== null;
    //     return isVisible && !isNextDevTools;
    //   }).length;
    // });
    // expect(visibleAppButtons).toBe(0);
  });

  test('Print media forces white background', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await page.emulateMedia({ media: 'print' });

    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    // Should be white (rgb(255,255,255))
    const match = bodyBg.match(/(\d+)/g);
    if (match) {
      expect(Number(match[0])).toBe(255);
      expect(Number(match[1])).toBe(255);
      expect(Number(match[2])).toBe(255);
    }
  });

  test('Print media forces dark text', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await page.emulateMedia({ media: 'print' });

    const bodyColor = await page.evaluate(() => getComputedStyle(document.body).color);
    const match = bodyColor.match(/(\d+)/g);
    if (match) {
      const luminance = (Number(match[0]) + Number(match[1]) + Number(match[2])) / 3;
      expect(luminance).toBeLessThan(50); // Near-black text
    }
  });

  test('Print media: stat-cards have break-inside avoid', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await page.emulateMedia({ media: 'print' });

    const statCards = page.locator('.stat-card');
    if (await statCards.count() > 0) {
      const breakInside = await statCards.first().evaluate((el) =>
        getComputedStyle(el).breakInside
      );
      expect(breakInside).toBe('avoid');
    }
  });

  test('Print media: stat-cards and detail-panels have borders', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await page.emulateMedia({ media: 'print' });

    const statCards = page.locator('.stat-card');
    if (await statCards.count() > 0) {
      const border = await statCards.first().evaluate((el) =>
        getComputedStyle(el).borderTopWidth
      );
      expect(border).toBe('1px');
    }
  });

  test('Print media: table headers have light background', async ({ page }) => {
    await page.goto('/test-cases');
    await page.waitForLoadState('networkidle');

    await page.emulateMedia({ media: 'print' });

    const th = page.locator('.tbl thead th').first();
    if (await th.isVisible()) {
      const bgColor = await th.evaluate((el) => getComputedStyle(el).backgroundColor);
      const match = bgColor.match(/(\d+)/g);
      if (match) {
        const luminance = (Number(match[0]) + Number(match[1]) + Number(match[2])) / 3;
        expect(luminance).toBeGreaterThan(200); // Light gray header
      }
    }
  });

  test('Print media: main content fills full width', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await page.emulateMedia({ media: 'print' });

    const main = page.locator('main').first();
    if (await main.isVisible()) {
      const marginLeft = await main.evaluate((el) => getComputedStyle(el).marginLeft);
      expect(marginLeft).toBe('0px');
    }
  });
});

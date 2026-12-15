import type { AgentAction, SelfHealResult } from '@gremlin/shared';
import type { Locator, Page } from 'playwright';
import { resolveLocatorWithHealing } from './healing';

export interface ActionExecutionOptions {
  objectId?: string | null;
  fallbackSelectors?: string[];
}

export interface ActionResult {
  success: boolean;
  durationMs: number;
  error?: string;
  healResult?: SelfHealResult;
  downloadFilename?: string;
}

export async function executeAction(
  page: Page,
  action: AgentAction,
  options: ActionExecutionOptions = {}
): Promise<ActionResult> {
  const start = Date.now();
  let healResult: SelfHealResult | undefined;
  let downloadFilename: string | undefined;

  const resolveEl = async (selector: string): Promise<Locator> => {
    const resolved = await resolveLocatorWithHealing(page, selector, {
      objectId: options.objectId,
      fallbackSelectors: options.fallbackSelectors,
      timeoutMs: 3500,
    });
    healResult = resolved.healResult;
    return resolved.locator;
  };

  try {
    switch (action.type) {
      case 'click': {
        const el = await resolveEl(action.selector);
        await el.scrollIntoViewIfNeeded().catch(() => {});

        const box = await el.boundingBox();
        if (box) {
          const x = Math.round(box.x + box.width / 2);
          const y = Math.round(box.y + box.height / 2);
          await page.mouse.move(x, y, { steps: 5 });
          await page
            .evaluate(
              ({ x, y }) => {
                const fn = (window as any).__gremlinShowClick;
                if (fn) fn(x, y, 'CLICK', false);
              },
              { x, y }
            )
            .catch(() => {});
          await page.waitForTimeout(60);
        }

        await el.click({ timeout: 3500 });
        await page.waitForTimeout(120);
        break;
      }

      case 'double_click': {
        const el = await resolveEl(action.selector);
        await el.scrollIntoViewIfNeeded().catch(() => {});

        const box = await el.boundingBox();
        if (box) {
          const x = Math.round(box.x + box.width / 2);
          const y = Math.round(box.y + box.height / 2);
          await page.mouse.move(x, y, { steps: 5 });
          await page
            .evaluate(
              ({ x, y }) => {
                const fn = (window as any).__gremlinShowClick;
                if (fn) fn(x, y, 'DOUBLE CLICK', true);
              },
              { x, y }
            )
            .catch(() => {});
          await page.waitForTimeout(60);
        }

        await el.dblclick({ timeout: 3500, delay: 50 });
        await page.waitForTimeout(120);
        break;
      }

      case 'type': {
        const el = await resolveEl(action.selector);
        await el.scrollIntoViewIfNeeded().catch(() => {});

        const box = await el.boundingBox();
        if (box) {
          const x = Math.round(box.x + Math.min(box.width / 2, 40));
          const y = Math.round(box.y + box.height / 2);
          await page.mouse.move(x, y, { steps: 5 });
          await page
            .evaluate(
              ({ x, y }) => {
                const fn = (window as any).__gremlinShowClick;
                if (fn) fn(x, y, 'TYPE', false);
              },
              { x, y }
            )
            .catch(() => {});
          await page.waitForTimeout(50);
        }

        const tagName = await el.evaluate((n) => n.tagName.toLowerCase()).catch(() => '');
        if (tagName === 'select') {
          // Handle native <select> dropdowns cleanly instead of crashing with fill()
          try {
            await el.selectOption({ label: action.text }, { timeout: 3000 });
          } catch {
            try {
              await el.selectOption(action.text, { timeout: 3000 });
            } catch {
              await el.selectOption({ index: 1 }, { timeout: 3000 }).catch(async () => {
                await el.selectOption({ index: 0 }, { timeout: 3000 });
              });
            }
          }
          await page.waitForTimeout(120);
          break;
        }

        if (action.clearFirst) {
          await el.fill('');
        }
        await el.pressSequentially(action.text, { delay: 40 });
        await page.waitForTimeout(100);
        break;
      }

      case 'navigate': {
        await page.goto(action.url, { waitUntil: 'domcontentloaded', timeout: 10000 });
        await page.waitForTimeout(200);
        break;
      }

      case 'scroll': {
        const amount = action.amount ?? 400;
        const deltaY = action.direction === 'down' ? amount : -amount;
        await page.mouse.wheel(0, deltaY);
        await page.waitForTimeout(250);
        break;
      }

      case 'wait': {
        await page.waitForTimeout(Math.min(action.ms, 5000));
        break;
      }

      case 'press_key': {
        if (action.selector) {
          const el = await resolveEl(action.selector);
          await el.focus();
        }
        await page.keyboard.press(action.key);
        await page.waitForTimeout(100);
        break;
      }

      case 'hover': {
        const el = await resolveEl(action.selector);
        await el.scrollIntoViewIfNeeded().catch(() => {});
        await el.hover();
        await page.waitForTimeout(120);
        break;
      }

      case 'select': {
        const el = await resolveEl(action.selector);
        await el.scrollIntoViewIfNeeded().catch(() => {});
        await el.selectOption(action.value);
        await page.waitForTimeout(120);
        break;
      }

      // --- Extended Web Functional & E2E Actions ---
      case 'upload_file': {
        const el = page.locator(action.selector).first();
        await el.setInputFiles(action.filePath, { timeout: 5000 });
        await page.waitForTimeout(150);
        break;
      }

      case 'expect_download': {
        const el = await resolveEl(action.triggerSelector);
        const [download] = await Promise.all([
          page.waitForEvent('download', { timeout: 10000 }),
          el.click({ timeout: 3500 }),
        ]);
        downloadFilename = download.suggestedFilename();
        if (
          action.expectedFilenameContains &&
          !downloadFilename.includes(action.expectedFilenameContains)
        ) {
          throw new Error(
            `Downloaded filename "${downloadFilename}" does not contain "${action.expectedFilenameContains}"`
          );
        }
        break;
      }

      case 'handle_dialog': {
        page.once('dialog', async (dialog) => {
          if (action.response === 'accept') {
            await dialog.accept(action.promptText);
          } else {
            await dialog.dismiss();
          }
        });
        break;
      }

      case 'drag_and_drop': {
        await page.dragAndDrop(action.sourceSelector, action.targetSelector, { timeout: 5000 });
        await page.waitForTimeout(150);
        break;
      }

      case 'switch_tab': {
        const pages = page.context().pages();
        let targetPage: Page | undefined;
        if (action.urlContains) {
          targetPage = pages.find((p) => p.url().includes(action.urlContains!));
        } else if (action.tabIndex !== undefined) {
          targetPage = pages[action.tabIndex];
        } else {
          targetPage = pages[pages.length - 1];
        }
        if (!targetPage) {
          throw new Error('Target browser tab not found');
        }
        await targetPage.bringToFront();
        break;
      }

      case 'iframe_action': {
        const frame = page.frameLocator(action.frameSelector);
        const target = frame.locator(action.selector).first();
        await target.waitFor({ state: 'visible', timeout: 4000 });
        if (action.innerAction === 'type') {
          await target.fill(action.text || '');
        } else {
          await target.click({ timeout: 3500 });
        }
        await page.waitForTimeout(120);
        break;
      }

      case 'finish': {
        break;
      }

      default:
        throw new Error(`Unsupported action type: ${(action as any).type}`);
    }

    return {
      success: true,
      durationMs: Date.now() - start,
      healResult,
      downloadFilename,
    };
  } catch (err: any) {
    return {
      success: false,
      durationMs: Date.now() - start,
      error: err?.message || String(err),
      healResult,
    };
  }
}

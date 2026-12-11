import type { CheckSpec, Signal, Step, VerdictCheck } from '@gremlin/shared';
import type { Page } from 'playwright';
import { auditA11yInPage, auditClippedTextInPage, auditContrastInPage, auditHorizontalOverflowInPage } from './domAudits';
import { matchesUrl, type NetworkEntry } from './networkRecorder';

export interface CheckRuntimeContext {
  page?: Page;
  signals: Signal[];
  steps: Step[];
  network?: NetworkEntry[];
}

const DEFAULT_CONSOLE_IGNORE = ['Download the React DevTools'];

function result(
  check: CheckSpec,
  status: VerdictCheck['result'],
  evidence: string,
  extra: Partial<VerdictCheck> = {}
): VerdictCheck {
  return {
    criterion: check.description,
    result: status,
    evidence,
    checkId: check.id,
    kind: check.kind,
    ...extra,
  };
}

function isIgnoredConsole(message: string, ignore: string[] = []): boolean {
  return [...DEFAULT_CONSOLE_IGNORE, ...ignore].some((pattern) => message.includes(pattern));
}

function signalEvidence(signal: Signal): string {
  return `[${signal.type}] ${signal.message}`;
}

function noPage(check: CheckSpec): VerdictCheck {
  return result(check, 'unknown', 'Browser page tidak tersedia saat evaluasi check.');
}

async function evaluateNetworkCount(check: CheckSpec, ctx: CheckRuntimeContext): Promise<VerdictCheck> {
  const entries = (ctx.network || []).filter((entry) => {
    if (check.method && entry.method.toUpperCase() !== check.method.toUpperCase()) return false;
    if (check.urlMatches && !matchesUrl(entry.url, check.urlMatches)) return false;
    return true;
  });

  const count = entries.length;
  const min = check.min;
  const max = check.max;

  if (max !== undefined && count > max) {
    return result(
      check,
      'violated',
      `Ditemukan ${count} request yang cocok, maksimal ${max}. Contoh: ${entries[0]?.method} ${entries[0]?.url}`
    );
  }

  if (min !== undefined && count < min) {
    return result(
      check,
      'unknown',
      `Diharapkan minimal ${min} request yang cocok, tetapi hanya teramati ${count}. Alur mungkin belum tereksekusi.`
    );
  }

  // Never claim a "max N" assertion passed if the endpoint was never hit.
  if (count === 0 && min === undefined) {
    return result(check, 'unknown', 'Tidak ada request yang cocok; endpoint belum tereksekusi.');
  }

  return result(check, 'met', `Teramati ${count} request yang cocok (min=${min ?? '-'}, max=${max ?? '-'}).`);
}

async function evaluateOne(check: CheckSpec, ctx: CheckRuntimeContext): Promise<VerdictCheck> {
  switch (check.kind) {
    case 'no_5xx': {
      const signalErrors = ctx.signals.filter((signal) => signal.type === 'http_5xx');
      const networkErrors = (ctx.network || []).filter((entry) => entry.status >= 500);
      if (signalErrors.length > 0) return result(check, 'violated', signalEvidence(signalErrors[0]));
      if (networkErrors.length > 0) {
        const entry = networkErrors[0];
        return result(check, 'violated', `HTTP ${entry.status} ${entry.method} ${entry.url}`);
      }
      return result(check, 'met', 'Tidak ada sinyal HTTP 5xx pada skenario ini.');
    }

    case 'no_console_error': {
      const errors = ctx.signals.filter(
        (signal) =>
          (signal.type === 'console_error' || signal.type === 'unhandled_rejection') &&
          !isIgnoredConsole(signal.message, check.ignore)
      );
      if (errors.length > 0) return result(check, 'violated', signalEvidence(errors[0]));
      return result(check, 'met', 'Tidak ada console error / unhandled exception pada skenario ini.');
    }

    case 'no_network_error': {
      const signalErrors = ctx.signals.filter((signal) => signal.type === 'network_error');
      const failedRequests = (ctx.network || []).filter((entry) => entry.failed);
      if (signalErrors.length > 0) return result(check, 'violated', signalEvidence(signalErrors[0]));
      if (failedRequests.length > 0) {
        const entry = failedRequests[0];
        return result(check, 'violated', `Request gagal: ${entry.method} ${entry.url} (${entry.errorText || 'unknown'})`);
      }
      return result(check, 'met', 'Tidak ada network error pada skenario ini.');
    }

    case 'no_dead_click': {
      const deadClicks = ctx.signals.filter((signal) => signal.type === 'dead_click');
      if (deadClicks.length > 0) return result(check, 'violated', signalEvidence(deadClicks[0]));

      const attemptedClick = ctx.steps.some(
        (step) => step.action.type === 'click' || step.action.type === 'double_click'
      );
      if (!attemptedClick) {
        return result(check, 'unknown', 'Tidak ada aksi klik yang tereksekusi; dead click belum dapat dibuktikan.');
      }
      return result(check, 'met', 'Semua klik yang tereksekusi menghasilkan perubahan DOM, URL, atau network.');
    }

    case 'no_stuck_loop': {
      const stuck = ctx.signals.filter((signal) => signal.type === 'stuck_loop');
      if (stuck.length > 0) return result(check, 'violated', signalEvidence(stuck[0]));
      if (ctx.steps.length < 2) {
        return result(check, 'unknown', 'Terlalu sedikit langkah untuk mengevaluasi stuck loop.');
      }
      return result(check, 'met', 'Tidak ada sinyal stuck loop pada skenario ini.');
    }

    case 'no_horizontal_overflow': {
      if (!ctx.page) return noPage(check);
      const audit = await ctx.page.evaluate(auditHorizontalOverflowInPage);
      if (!audit.ok) return result(check, 'violated', `Horizontal overflow: ${audit.evidence}`);
      return result(check, 'met', audit.evidence);
    }

    case 'no_clipped_text': {
      if (!ctx.page) return noPage(check);
      const audit = await ctx.page.evaluate(auditClippedTextInPage);
      const max = check.maxViolations ?? 0;
      if (audit.violations.length > max) {
        return result(check, 'violated', audit.violations.slice(0, 3).join(' | '));
      }
      return result(check, 'met', `Tidak ada teks terpotong (${audit.violations.length} temuan).`);
    }

    case 'a11y_contrast': {
      if (!ctx.page) return noPage(check);
      const audit = await ctx.page.evaluate(auditContrastInPage);
      const max = check.maxViolations ?? 0;
      if (audit.violations.length > max) {
        return result(check, 'violated', audit.violations.slice(0, 3).join(' | '));
      }
      return result(check, 'met', `Tidak ada pelanggaran kontras (${audit.violations.length} temuan).`);
    }

    case 'a11y_basic': {
      if (!ctx.page) return noPage(check);
      const audit = await ctx.page.evaluate(auditA11yInPage);
      const max = check.maxViolations ?? 0;
      if (audit.violations.length > max) {
        return result(check, 'violated', audit.violations.slice(0, 3).join(' | '));
      }
      return result(check, 'met', `Tidak ada pelanggaran aksesibilitas dasar (${audit.violations.length} temuan).`);
    }

    case 'visible':
    case 'not_visible': {
      if (!ctx.page) return noPage(check);
      if (!check.selector) return result(check, 'unknown', 'CheckSpec tidak memiliki selector.');
      const visible = await ctx.page.locator(check.selector).first().isVisible().catch(() => false);
      if (check.kind === 'visible') {
        return visible
          ? result(check, 'met', `Elemen '${check.selector}' terlihat.`)
          : result(check, 'violated', `Elemen '${check.selector}' tidak terlihat.`);
      }
      return visible
        ? result(check, 'violated', `Elemen '${check.selector}' masih terlihat.`)
        : result(check, 'met', `Elemen '${check.selector}' tidak terlihat.`);
    }

    case 'text_contains':
    case 'text_not_contains':
    case 'text_equals':
    case 'text_matches':
    case 'text_not_matches': {
      if (!ctx.page) return noPage(check);
      if (!check.selector) return result(check, 'unknown', 'CheckSpec tidak memiliki selector.');
      const text = (await ctx.page.locator(check.selector).first().innerText().catch(() => '')).trim();
      if (check.kind === 'text_contains' || check.kind === 'text_not_contains') {
        const contains = text.includes(check.value || '');
        const ok = check.kind === 'text_contains' ? contains : !contains;
        return result(
          check,
          ok ? 'met' : 'violated',
          ok
            ? `Teks ${check.kind === 'text_contains' ? 'mengandung' : 'tidak mengandung'} "${check.value}".`
            : `Teks ${check.kind === 'text_contains' ? 'tidak mengandung' : 'masih mengandung'} "${check.value}". Actual: "${text.slice(0, 160)}"`
        );
      }
      if (check.kind === 'text_equals') {
        const ok = text === (check.value || '');
        return result(
          check,
          ok ? 'met' : 'violated',
          ok ? `Teks sama dengan "${check.value}".` : `Expected "${check.value}", actual "${text.slice(0, 160)}".`
        );
      }
      let matches = false;
      try {
        matches = new RegExp(check.pattern || '', 'i').test(text);
      } catch {
        matches = text.toLowerCase().includes((check.pattern || '').toLowerCase());
      }
      const ok = check.kind === 'text_matches' ? matches : !matches;
      return result(
        check,
        ok ? 'met' : 'violated',
        ok
          ? `Teks ${check.kind === 'text_matches' ? 'cocok' : 'tidak cocok'} dengan pola "${check.pattern}".`
          : `Teks ${check.kind === 'text_matches' ? 'tidak cocok' : 'masih cocok'} dengan pola "${check.pattern}". Actual: "${text.slice(0, 160)}"`
      );
    }

    case 'url_matches': {
      if (!ctx.page) return noPage(check);
      const url = ctx.page.url();
      const ok = matchesUrl(url, check.pattern);
      return result(
        check,
        ok ? 'met' : 'violated',
        ok ? `URL cocok: ${url}` : `URL "${url}" tidak cocok dengan pola "${check.pattern}".`
      );
    }

    case 'network_count':
      return evaluateNetworkCount(check, ctx);

    case 'element_not_clipped': {
      if (!ctx.page) return noPage(check);
      if (!check.selector) return result(check, 'unknown', 'CheckSpec tidak memiliki selector.');
      const count = await ctx.page.locator(check.selector).count().catch(() => 0);
      if (count === 0) return result(check, 'unknown', `Elemen '${check.selector}' tidak ditemukan.`);
      const clip = await ctx.page
        .locator(check.selector)
        .first()
        .evaluate((el) => {
          const htmlEl = el as HTMLElement;
          const style = window.getComputedStyle(htmlEl);
          return {
            clipped: htmlEl.scrollHeight > htmlEl.clientHeight + 2 || htmlEl.scrollWidth > htmlEl.clientWidth + 2,
            textOverflow: style.textOverflow,
          };
        })
        .catch(() => ({ clipped: false, textOverflow: '' }));
      if (clip.clipped && clip.textOverflow !== 'ellipsis') {
        return result(check, 'violated', `Elemen '${check.selector}' terpotong.`);
      }
      return result(check, 'met', `Elemen '${check.selector}' tidak terpotong.`);
    }

    case 'element_enabled':
    case 'element_disabled': {
      if (!ctx.page) return noPage(check);
      if (!check.selector) return result(check, 'unknown', 'CheckSpec tidak memiliki selector.');
      const count = await ctx.page.locator(check.selector).count().catch(() => 0);
      if (count === 0) return result(check, 'unknown', `Elemen '${check.selector}' tidak ditemukan.`);
      const enabled = await ctx.page.locator(check.selector).first().isEnabled().catch(() => false);
      if (check.kind === 'element_enabled') {
        return enabled
          ? result(check, 'met', `Elemen '${check.selector}' enabled.`)
          : result(check, 'violated', `Elemen '${check.selector}' disabled.`);
      }
      return !enabled
        ? result(check, 'met', `Elemen '${check.selector}' disabled.`)
        : result(check, 'violated', `Elemen '${check.selector}' masih enabled.`);
    }

    case 'element_clickable': {
      if (!ctx.page) return noPage(check);
      if (!check.selector) return result(check, 'unknown', 'CheckSpec tidak memiliki selector.');
      const count = await ctx.page.locator(check.selector).count().catch(() => 0);
      if (count === 0) return result(check, 'unknown', `Elemen '${check.selector}' tidak ditemukan.`);
      try {
        await ctx.page
          .locator(check.selector)
          .first()
          .click({ trial: true, timeout: check.timeoutMs ?? 2000 });
        return result(check, 'met', `Elemen '${check.selector}' dapat diklik tanpa terhalang.`);
      } catch (err: any) {
        return result(
          check,
          'violated',
          `Elemen '${check.selector}' tidak dapat diklik: ${err?.message || String(err)}`
        );
      }
    }

    case 'element_not_obstructed': {
      if (!ctx.page) return noPage(check);
      if (!check.selector) return result(check, 'unknown', 'CheckSpec tidak memiliki selector.');
      const count = await ctx.page.locator(check.selector).count().catch(() => 0);
      if (count === 0) return result(check, 'unknown', `Elemen '${check.selector}' tidak ditemukan.`);
      const locator = ctx.page.locator(check.selector).first();
      await locator
        .evaluate((el) => el.scrollIntoView({ block: 'end', inline: 'nearest' }))
        .catch(() => {});
      await ctx.page.waitForTimeout(100);
      const obstruction = await locator
        .evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const x = Math.min(window.innerWidth - 1, Math.max(0, rect.left + rect.width / 2));
          const y = Math.min(window.innerHeight - 1, Math.max(0, rect.top + rect.height / 2));
          const top = document.elementFromPoint(x, y) as HTMLElement | null;
          const obstructed = !top || !(top === el || el.contains(top) || top.contains(el));
          return {
            obstructed,
            topTag: top?.tagName.toLowerCase() || null,
            topId: top?.id || null,
            rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          };
        })
        .catch((err: any) => ({ obstructed: true, topTag: null, topId: null, error: err?.message }));
      if (obstruction.obstructed) {
        return result(
          check,
          'violated',
          `Elemen '${check.selector}' terhalang oleh <${obstruction.topTag || 'unknown'}${obstruction.topId ? `#${obstruction.topId}` : ''}>.`
        );
      }
      return result(check, 'met', `Elemen '${check.selector}' tidak terhalang.`);
    }

    case 'manual_review':
    default:
      return result(
        check,
        'unknown',
        'Kriteria belum dapat dikompilasi menjadi assertion deterministik; perlu review manusia.'
      );
  }
}

export async function evaluateCheckSpecs(
  checks: CheckSpec[],
  ctx: CheckRuntimeContext
): Promise<VerdictCheck[]> {
  const results: VerdictCheck[] = [];

  for (const check of checks) {
    try {
      results.push(await evaluateOne(check, ctx));
    } catch (err: any) {
      results.push(
        result(check, 'unknown', `Check gagal dieksekusi: ${err?.message || String(err)}`)
      );
    }
  }

  return results;
}

import type { Scenario, TestPlan } from '@gremlin/shared';
import type { Page } from 'playwright';
import { llmClient } from '../llm/client';

export interface DiscoveredMenuItem {
  label: string;
  href?: string;
  selector: string;
  source: 'sidebar' | 'navbar' | 'tab' | 'nav_button' | 'link';
  isCurrent: boolean;
  crawled?: PageFeatureSummary;
}

export interface DiscoveredActionItem {
  label: string;
  selector: string;
  kind: 'create' | 'search' | 'filter' | 'edit' | 'action';
}

export interface DiscoveredSampleItem {
  label: string;
  href: string;
  parentModule: string;
}

export interface AppStructureMap {
  url: string;
  origin: string;
  pathname: string;
  title: string;
  headings: string[];
  menus: DiscoveredMenuItem[];
  sampleItems?: DiscoveredSampleItem[];
  primaryActions: DiscoveredActionItem[];
  formsCount: number;
  inputsCount: number;
  tablesOrListsCount: number;
  hasSearch: boolean;
  pageSummary: string;
}

export interface PageFeatureSummary {
  url: string;
  title: string;
  hasFormOrCreateAction: boolean;
  formsCount: number;
  createActions: string[];
  tabs: string[];
  hasTableOrList: boolean;
  hasSearch: boolean;
  summaryText: string;
}

const IGNORED_MENU_PATTERNS =
  /^(logout|log out|sign out|keluar|sign in|login|masuk|register|daftar|forgot password|lupa password|privacy|terms|help center|docs|github|twitter|facebook|instagram|linkedin|light|dark|system|auto|theme|tema|close|close settings|close modal|cancel|batal|tutup|toggle|collapse|expand|sidebar|menu|notifications?|notifikasi|help|bantuan|back|kembali|next|prev|previous|skip to content|search|cari)$/i;

const UTILITY_SELECTOR_PATTERN =
  /(theme|dark|light|close|dismiss|collapse|expand|toggle|notif|bell|drawer|modal-close|backdrop)/i;

/**
 * Distinguishes an individual data record URL ("isi fitur", e.g. /projects/42, /tasks/uuid, /board/proj_9a8b7c6d)
 * from a top-level application feature/module URL ("fitur", e.g. /dashboard, /projects, /settings).
 */
export function isDataRecordHref(href?: string): boolean {
  if (!href) return false;
  const [rawPath, rawQuery] = href.split('?');
  if (rawQuery && /\b(id|item|task|project|ticket|issue|user|order)=/i.test(rawQuery)) {
    return true;
  }
  const segments = rawPath.split('/').filter(Boolean);
  if (segments.length < 2) return false;

  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    // Numeric ID (/projects/42, /tasks/109)
    if (/^\d+$/.test(seg)) return true;
    // UUID (/projects/550e8400-e29b-41d4-a716-446655440000)
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg)) return true;
    // CUID / ULID / MongoDB ObjectId / random hash containing digits (>= 8 chars)
    if (seg.length >= 8 && /\d/.test(seg) && /^[a-z0-9_-]+$/i.test(seg)) return true;
    // Slug with trailing ID (/projects/website-redesign-123)
    if (/-\d+$/.test(seg)) return true;
  }
  return false;
}

/**
 * Inspects the live rendered DOM of an authenticated (or public) application page
 * to map its real navigation menus, tabs, primary CTA buttons, forms, and content.
 */
export async function inspectLiveAppStructure(page: Page): Promise<AppStructureMap> {
  // Wait for SPA dashboard data & navigation to finish hydrating before scanning DOM
  if (typeof page.waitForLoadState === 'function') {
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(800);

  const url = page.url();
  let origin = '';
  let pathname = '/';
  try {
    const parsed = new URL(url);
    origin = parsed.origin;
    pathname = parsed.pathname || '/';
  } catch {}

  const title = await page.title().catch(() => '');

  const raw = await page
    .evaluate((currentOrigin: string) => {
      const isVisible = (el: Element): boolean => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
      };

      const buildSelector = (el: Element): string => {
        const htmlEl = el as HTMLElement;
        if (htmlEl.id) return `#${htmlEl.id}`;
        const testId = el.getAttribute('data-testid');
        if (testId) return `[data-testid="${testId}"]`;
        const href = el.getAttribute('href');
        if (el.tagName === 'A' && href && !href.startsWith('javascript:')) {
          return `a[href="${href}"]`;
        }
        const aria = el.getAttribute('aria-label');
        if (aria) return `${el.tagName.toLowerCase()}[aria-label="${aria}"]`;
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        if (txt) return `${el.tagName.toLowerCase()}:has-text("${txt.replace(/"/g, '\\"')}")`;
        return el.tagName.toLowerCase();
      };

      const cleanLabel = (el: Element): string => {
        const clone = el.cloneNode(true) as Element;
        clone
          .querySelectorAll('svg, img, [aria-hidden="true"], .material-symbols-outlined, [class*="icon" i], [class*="badge" i], [class*="count" i]')
          .forEach((n) => n.remove());
        const txt = (clone.textContent || '').replace(/\s+/g, ' ').trim();
        const aria = el.getAttribute('aria-label') || '';
        const rawLabel = (txt || aria).replace(/\s*\d+\+?\s*$/, '').trim();
        return rawLabel.slice(0, 48).trim();
      };

      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .filter(isVisible)
        .map((h) => (h.textContent || '').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length > 0 && t.length <= 80)
        .slice(0, 12);

      // Extract navigation menus from semantic zones, geometric sidebar/topbar, tabs, and internal links
      const menuCandidates: Array<{
        label: string;
        href?: string;
        selector: string;
        source: 'sidebar' | 'navbar' | 'tab' | 'nav_button' | 'link';
      }> = [];

      const resolveInternalHref = (el: Element): string | undefined | null => {
        const rawHref = el.getAttribute('href');
        if (!rawHref) return undefined;
        if (rawHref.startsWith('#') || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
          return null;
        }
        try {
          const abs = new URL(rawHref, window.location.href);
          if (currentOrigin && abs.origin !== currentOrigin) return null; // external link
          return abs.pathname + abs.search;
        } catch {
          return null;
        }
      };

      const navZones: Array<{ query: string; source: 'sidebar' | 'navbar' | 'tab' | 'nav_button' }> = [
        { query: 'aside a, [class*="sidebar" i] a, [id*="sidebar" i] a, [data-sidebar] a', source: 'sidebar' },
        { query: 'aside button, [class*="sidebar" i] button, [id*="sidebar" i] button, [role="menuitem"]', source: 'nav_button' },
        { query: 'nav a, header a, [role="navigation"] a, nav button, header button', source: 'navbar' },
        { query: '[role="tab"], [role="tablist"] button, [role="tablist"] a', source: 'tab' },
      ];

      for (const zone of navZones) {
        const nodes = Array.from(document.querySelectorAll(zone.query));
        for (const el of nodes) {
          if (!isVisible(el)) continue;
          const label = cleanLabel(el);
          if (!label || label.length < 2) continue;

          const resolvedHref = resolveInternalHref(el);
          if (resolvedHref === null) continue;

          menuCandidates.push({
            label,
            href: resolvedHref,
            selector: buildSelector(el),
            source: zone.source,
          });
        }
      }

      // Geometric Left-Sidebar & Topbar Fallback (catches Tailwind <div> sidebars without <aside>/<nav>!)
      const nonFeaturePattern =
        /^(logout|log out|sign out|keluar|profile|profil|account|akun|notifications?|notifikasi|dark|light|theme|tema|collapse|expand|toggle|menu|close|tutup|back|kembali|help|bantuan|search|cari)$/i;
      const interactiveNavNodes = Array.from(
        document.querySelectorAll('a[href], button, [role="menuitem"]')
      );
      for (const el of interactiveNavNodes) {
        if (!isVisible(el)) continue;
        // Skip buttons that wrap or sit inside an <a> already handled
        if (el.tagName !== 'A' && el.querySelector('a[href]')) continue;
        const rect = el.getBoundingClientRect();

        const inLeftSidebar = rect.left < 260 && rect.width >= 40 && rect.width <= 300 && rect.height >= 24 && rect.height <= 64 && rect.top >= 40;
        const inTopBar = rect.top < 76 && rect.height >= 24 && rect.height <= 56 && rect.width <= 220;

        if (inLeftSidebar || inTopBar) {
          const label = cleanLabel(el);
          if (!label || label.length < 2 || label.length > 36) continue;
          if (nonFeaturePattern.test(label)) continue;
          const resolvedHref = resolveInternalHref(el);
          if (resolvedHref === null) continue;
          // In topbar, require an internal href unless it's a tab/menuitem to avoid profile/notification buttons
          if (inTopBar && !inLeftSidebar && !resolvedHref && el.getAttribute('role') !== 'menuitem') continue;

          menuCandidates.push({
            label,
            href: resolvedHref,
            selector: buildSelector(el),
            source: inLeftSidebar ? 'sidebar' : 'navbar',
          });
        }
      }

      // Universal Internal Route Links: separate top-level module links vs inner data-card links (isi fitur)
      const dataItemCandidates: Array<{ label: string; href: string }> = [];
      const allInternalLinks = Array.from(document.querySelectorAll('a[href]'));
      for (const a of allInternalLinks) {
        if (!isVisible(a)) continue;
        const resolvedHref = resolveInternalHref(a);
        if (!resolvedHref || resolvedHref === '/') continue;
        const label = cleanLabel(a);
        if (!label || label.length < 2) continue;

        const insideDataContainer = Boolean(
          a.closest(
            'table, tbody, [role="grid"], [role="row"], [class*="card" i], [class*="kanban" i], [class*="board" i], [class*="task" i], [class*="item" i], article'
          )
        );
        const wordCount = label.split(/\s+/).length;

        if (insideDataContainer || wordCount > 3 || label.length > 28) {
          dataItemCandidates.push({ label, href: resolvedHref });
        } else {
          menuCandidates.push({
            label,
            href: resolvedHref,
            selector: buildSelector(a),
            source: 'link',
          });
        }
      }

      // Extract primary CTA / feature action buttons (outside sidebar/nav)
      const actionCandidates: Array<{
        label: string;
        selector: string;
        kind: 'create' | 'search' | 'filter' | 'edit' | 'action';
      }> = [];

      const buttons = Array.from(document.querySelectorAll('main button, main a[role="button"], button'));
      for (const btn of buttons) {
        if (!isVisible(btn)) continue;
        if (btn.closest('aside, nav, header')) continue;
        const label = cleanLabel(btn);
        if (!label || label.length < 2) continue;
        const low = label.toLowerCase();

        let kind: 'create' | 'search' | 'filter' | 'edit' | 'action' = 'action';
        if (/\b(new|create|add|tambah|buat|invite|upload|import)\b|\+/.test(low)) kind = 'create';
        else if (/\b(search|cari)\b/.test(low)) kind = 'search';
        else if (/\b(filter|sort|urut)\b/.test(low)) kind = 'filter';
        else if (/\b(edit|ubah|update|save|simpan)\b/.test(low)) kind = 'edit';

        if (kind !== 'action' || actionCandidates.length < 10) {
          actionCandidates.push({ label, selector: buildSelector(btn), kind });
        }
      }

      const formsCount = document.querySelectorAll('form').length;
      const inputsCount = Array.from(document.querySelectorAll('input, textarea, select')).filter(isVisible).length;
      const tablesOrListsCount = document.querySelectorAll('table, [role="grid"], [role="table"], [class*="kanban" i], [class*="board" i]').length;
      const hasSearch = Boolean(
        document.querySelector('input[type="search"], input[placeholder*="search" i], input[placeholder*="cari" i]')
      );
      const pageSummary = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 900);

      return {
        headings,
        menuCandidates,
        dataItemCandidates,
        actionCandidates,
        formsCount,
        inputsCount,
        tablesOrListsCount,
        hasSearch,
        pageSummary,
      };
    }, origin)
    .catch(() => ({
      headings: [] as string[],
      menuCandidates: [] as any[],
      dataItemCandidates: [] as Array<{ label: string; href: string }>,
      actionCandidates: [] as any[],
      formsCount: 0,
      inputsCount: 0,
      tablesOrListsCount: 0,
      hasSearch: false,
      pageSummary: '',
    }));

  // Separate true App Modules (FITUR) from Data Records (ISI FITUR)
  const seenKeys = new Set<string>();
  const menus: DiscoveredMenuItem[] = [];
  const sampleItems: DiscoveredSampleItem[] = [];
  const seenSamples = new Set<string>();

  const pushSampleItem = (label: string, href: string) => {
    if (!href || seenSamples.has(href) || sampleItems.length >= 10) return;
    seenSamples.add(href);
    const firstSeg = href.split('?')[0].split('/').filter(Boolean)[0] || '';
    sampleItems.push({
      label: label.slice(0, 48),
      href,
      parentModule: firstSeg ? `/${firstSeg}` : '/',
    });
  };

  for (const item of raw.dataItemCandidates || []) {
    if (!/\/(login|signin|logout|signout|auth|register)\b/i.test(item.href)) {
      pushSampleItem(item.label, item.href);
    }
  }

  for (const item of raw.menuCandidates) {
    const clean = item.label.trim();
    if (!clean || IGNORED_MENU_PATTERNS.test(clean)) continue;
    if (!item.href && UTILITY_SELECTOR_PATTERN.test(`${item.selector} ${clean}`)) continue;
    if (item.href && /\/(login|signin|logout|signout|auth|register)\b/i.test(item.href)) continue;

    // If a sidebar/nav link points to a specific data record (e.g. "Recent Project: /projects/42"),
    // classify it as a sample data item (isi fitur), NOT a top-level feature!
    if (item.href && isDataRecordHref(item.href)) {
      pushSampleItem(clean, item.href);
      continue;
    }

    const dedupKey = (item.href || clean.toLowerCase()).replace(/\/+$/, '') || '/';
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const normalizedHref = (item.href || '').replace(/\/+$/, '') || '/';
    const normalizedPath = pathname.replace(/\/+$/, '') || '/';
    menus.push({
      label: clean,
      href: item.href,
      selector: item.selector,
      source: item.source,
      isCurrent: Boolean(item.href && normalizedHref === normalizedPath),
    });
    if (menus.length >= 10) break;
  }

  // Deduplicate actions
  const seenActions = new Set<string>();
  const primaryActions: DiscoveredActionItem[] = [];
  for (const act of raw.actionCandidates) {
    const k = act.label.toLowerCase();
    if (seenActions.has(k) || IGNORED_MENU_PATTERNS.test(act.label)) continue;
    seenActions.add(k);
    primaryActions.push(act);
    if (primaryActions.length >= 12) break;
  }

  return {
    url,
    origin,
    pathname,
    title,
    headings: raw.headings,
    menus,
    sampleItems,
    primaryActions,
    formsCount: raw.formsCount,
    inputsCount: raw.inputsCount,
    tablesOrListsCount: raw.tablesOrListsCount,
    hasSearch: raw.hasSearch,
    pageSummary: raw.pageSummary,
  };
}

/**
 * Fast per-page feature check executed right when entering a menu or sub-page.
 * Tells the user & LLM whether this page has forms/create actions (warranting 1x Negative + 1x Positive)
 * or is read-only/data-view (Positive verification only).
 */
export async function inspectPageFeaturesQuick(page: Page): Promise<PageFeatureSummary> {
  const url = page.url();
  const title = await page.title().catch(() => '');

  const info = await page
    .evaluate(() => {
      const isVisible = (el: Element): boolean => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden';
      };

      const formsCount = Array.from(document.querySelectorAll('form')).filter(isVisible).length;
      const editableInputs = Array.from(
        document.querySelectorAll('main input:not([type="search"]):not([type="hidden"]), main textarea, main select')
      ).filter(isVisible).length;

      const createActions = Array.from(document.querySelectorAll('button, a[role="button"]'))
        .filter((el) => isVisible(el) && !el.closest('aside, nav, header'))
        .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length > 0 && t.length <= 40 && /(\+|new|create|add|tambah|buat|invite|edit|save|simpan|submit)/i.test(t))
        .slice(0, 6);

      const tabs = Array.from(document.querySelectorAll('[role="tab"], [role="tablist"] button'))
        .filter(isVisible)
        .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length > 0 && t.length <= 35)
        .slice(0, 6);

      const hasTableOrList = Boolean(
        document.querySelector('table, [role="grid"], [role="table"], [class*="kanban" i], [class*="board" i], [class*="card" i]')
      );
      const hasSearch = Boolean(
        document.querySelector('input[type="search"], input[placeholder*="search" i], input[placeholder*="cari" i]')
      );

      return { formsCount, editableInputs, createActions, tabs, hasTableOrList, hasSearch };
    })
    .catch(() => ({
      formsCount: 0,
      editableInputs: 0,
      createActions: [] as string[],
      tabs: [] as string[],
      hasTableOrList: false,
      hasSearch: false,
    }));

  const hasFormOrCreateAction = info.formsCount > 0 || info.editableInputs >= 2 || info.createActions.length > 0;
  const parts: string[] = [];
  if (info.createActions.length > 0) parts.push(`aksi: ${info.createActions.slice(0, 3).join(', ')}`);
  if (info.formsCount > 0) parts.push(`${info.formsCount} form`);
  if (info.tabs.length > 0) parts.push(`tab: ${info.tabs.slice(0, 3).join(', ')}`);
  if (info.hasTableOrList) parts.push('tabel/daftar data');
  if (info.hasSearch) parts.push('pencarian');

  const summaryText =
    parts.length > 0
      ? `Terdeteksi ${parts.join(' • ')} (${hasFormOrCreateAction ? '1x Negative + 1x Positive' : 'Positive Verification'})`
      : hasFormOrCreateAction
      ? 'Terdeteksi input interaktif (1x Negative + 1x Positive)'
      : 'Halaman tampilan data/navigasi (Positive Verification)';

  return {
    url,
    title,
    hasFormOrCreateAction,
    formsCount: info.formsCount,
    createActions: info.createActions,
    tabs: info.tabs,
    hasTableOrList: info.hasTableOrList,
    hasSearch: info.hasSearch,
    summaryText,
  };
}

/**
 * Phase 1.2 Deep Feature Crawler (NO video recording, zero LLM calls):
 * Visits up to 6 discovered menus briefly (~1s each) to inspect the ACTUAL forms,
 * create/edit CTA buttons, tabs, tables, and sub-routes inside every menu before AI planning.
 */
/**
 * Lightweight 1x AI Menu Classifier (~200 tokens, 8s hard timeout):
 * Filters raw DOM navigation candidates into ONLY genuine business feature modules
 * relevant to the application & user prompt (drops profile dropdowns, breadcrumbs, utility toggles).
 */
export async function filterMenusWithAI(
  menus: DiscoveredMenuItem[],
  context: { url: string; title: string; prompt?: string; maxMenus?: number }
): Promise<DiscoveredMenuItem[]> {
  const limit = context.maxMenus ?? 8;
  if (menus.length <= 2 || !llmClient.hasLLMConfigured()) {
    return menus.slice(0, limit);
  }

  const compact = menus.slice(0, 20).map((m, idx) => ({
    idx,
    label: m.label,
    href: m.href || null,
    source: m.source,
  }));

  const sys = `You are a QA Test Architect. From raw UI navigation candidates, select ONLY genuine application feature modules (e.g. Dashboard, Projects, Tasks, Users, Reports, Settings, Orders) relevant to the user's testing goal.
EXCLUDE utility controls (profile, notifications, theme toggle, collapse sidebar, logout, help, legal/privacy, breadcrumbs, single-item links).
Return STRICT RAW JSON ONLY:
{"selectedIndices":[0,1,2]}`;

  const usr = `App URL: ${context.url} (${context.title})
User Goal: ${(context.prompt || 'Test main features').slice(0, 400)}
Candidates:
${JSON.stringify(compact)}`;

  try {
    const raw = await llmClient.generateRawText(sys, usr, 8000);
    if (raw) {
      const start = raw.indexOf('{');
      const end = raw.lastIndexOf('}');
      const parsed = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
      if (Array.isArray(parsed?.selectedIndices)) {
        const picked: DiscoveredMenuItem[] = [];
        const used = new Set<number>();
        for (const i of parsed.selectedIndices) {
          const idx = Number(i);
          if (Number.isInteger(idx) && idx >= 0 && idx < compact.length && !used.has(idx)) {
            used.add(idx);
            picked.push(menus[idx]);
          }
          if (picked.length >= limit) break;
        }
        if (picked.length > 0) return picked;
      }
    }
  } catch (err) {
    console.warn('[AppAnalyzer] filterMenusWithAI fallback to deterministic list:', err);
  }

  return menus.slice(0, limit);
}

export async function crawlDiscoveredMenus(
  page: Page,
  appMap: AppStructureMap,
  onProgress?: (menuLabel: string, index: number, total: number, summary: string) => void,
  options?: { perMenuTimeoutMs?: number; totalBudgetMs?: number; maxMenus?: number }
): Promise<AppStructureMap> {
  const maxMenus = options?.maxMenus ?? 10;
  const perMenuTimeoutMs = options?.perMenuTimeoutMs ?? 4500;
  const totalBudgetMs = options?.totalBudgetMs ?? 25000;
  const candidates = appMap.menus.slice(0, maxMenus);
  const total = candidates.length;
  if (total === 0) return appMap;

  const crawlStart = Date.now();

  for (let i = 0; i < total; i++) {
    const menu = candidates[i];
    if (Date.now() - crawlStart >= totalBudgetMs) {
      onProgress?.(
        menu.label,
        i + 1,
        total,
        'Batas waktu scan tercapai — fitur tetap dimasukkan ke daftar script.'
      );
      continue;
    }

    const inspectOne = async (): Promise<void> => {
      let navigated = false;
      if (menu.isCurrent) {
        navigated = true;
      } else if (menu.href) {
        const targetUrl = new URL(menu.href, appMap.origin || appMap.url).toString();
        const resp = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 3500 }).catch(() => null);
        if (!resp || resp.status() < 400) {
          await page.waitForTimeout(450);
          navigated = true;
        }
      } else if (menu.selector && typeof page.locator === 'function') {
        const beforeClickUrl = page.url();
        const loc = page.locator(menu.selector).first();
        if (await loc.isVisible({ timeout: 500 }).catch(() => false)) {
          await loc.click({ timeout: 2000 }).catch(() => {});
          await page.waitForTimeout(450);
          // Only treat a click-only button as a navigable feature if it actually changed the route
          if (page.url() !== beforeClickUrl) {
            navigated = true;
          }
        }
      }

      if (navigated) {
        // Guard: if a menu redirected to /login, skip crawling its inner features
        if (/\/(login|signin|auth)\b/i.test(page.url())) return;
        const details = await inspectPageFeaturesQuick(page);
        menu.crawled = details;
        if (!menu.href) {
          try {
            const p = new URL(page.url()).pathname;
            if (p && p !== '/' && !/\/(login|signin|auth)\b/i.test(p)) {
              menu.href = p;
            }
          } catch {}
        }
        onProgress?.(menu.label, i + 1, total, details.summaryText);
      }
    };

    try {
      let timedOut = false;
      await Promise.race([
        inspectOne(),
        new Promise<void>((resolve) =>
          setTimeout(() => {
            timedOut = true;
            resolve();
          }, perMenuTimeoutMs)
        ),
      ]);
      if (timedOut) {
        onProgress?.(
          menu.label,
          i + 1,
          total,
          '⚡ Halaman lambat, lanjut ke fitur berikutnya...'
        );
      }
    } catch {
      // Non-fatal: keep menu in map even if crawl timed out
    }
  }

  // Deduplicate menus by normalized href and drop click-only utility buttons that never navigated anywhere
  const seenHref = new Set<string>();
  appMap.menus = appMap.menus.filter((m) => {
    if (!m.href && !m.crawled && m.source !== 'tab') return false;
    if (m.href) {
      const key = m.href.replace(/\/+$/, '') || '/';
      if (seenHref.has(key)) return false;
      seenHref.add(key);
    }
    return true;
  });

  return appMap;
}

export interface PlanMenuScenariosParams {
  runId: string;
  appMap: AppStructureMap;
  userPrompt?: string | null;
  authenticated: boolean;
  viewport: 'desktop' | 'tablet' | 'mobile';
  personaId: string;
  startIdx: number;
}

/**
 * Generates concrete, per-menu QA scenarios from the real discovered application structure
 * instead of generic blind templates.
 */
export async function buildPerMenuScenarios(params: PlanMenuScenariosParams): Promise<{
  testPlan: TestPlan;
  scenarios: Scenario[];
  discoveredMenuLabels: string[];
}> {
  const { runId, appMap, userPrompt, authenticated, viewport, personaId, startIdx } = params;
  const discoveredMenuLabels = appMap.menus.map((m) => m.label);

  const rawScenarios: Array<Omit<Scenario, 'id' | 'runId' | 'idx' | 'createdAt'>> = [];
  let llmOverview = '';
  let llmRiskAreas: string[] = [];

  // 1. Try LLM-driven Menu & Feature Planning using the real discovered DOM structure
  if (llmClient.hasLLMConfigured()) {
    try {
      const menuListStr =
        appMap.menus.length > 0
          ? appMap.menus
              .map((m, i) => {
                const crawlInfo = m.crawled
                  ? ` | CRAWLED FEATURES: ${m.crawled.summaryText}${
                      m.crawled.createActions.length > 0
                        ? ` | Buttons: [${m.crawled.createActions.join(', ')}]`
                        : ''
                    }${m.crawled.tabs.length > 0 ? ` | Tabs: [${m.crawled.tabs.join(', ')}]` : ''}`
                  : '';
                return `${i + 1}. "${m.label}" (source: ${m.source}, href: ${m.href || 'click-only'}, selector: ${m.selector}${m.isCurrent ? ', ACTIVE PAGE' : ''})${crawlInfo}`;
              })
              .join('\n')
          : '(No sidebar/navbar links found — single-page workspace)';

      const actionListStr =
        appMap.primaryActions.length > 0
          ? appMap.primaryActions.map((a) => `- [${a.kind}] "${a.label}" (${a.selector})`).join('\n')
          : '(None detected on initial view)';

      const sampleItemsStr =
        appMap.sampleItems && appMap.sampleItems.length > 0
          ? appMap.sampleItems
              .slice(0, 6)
              .map((s) => `- "${s.label}" (${s.href}) [isi dari modul ${s.parentModule}]`)
              .join('\n')
          : '(None)';

      const prompt = `You are Gremlin AI, a senior autonomous QA strategist.
We just logged into and analyzed the LIVE web application.
URL: ${appMap.url}
Page Title: ${appMap.title}
Headings: ${appMap.headings.join(' | ') || 'None'}
Authenticated Session: ${authenticated ? 'YES (already logged in!)' : 'NO'}
User Test Prompt: ${userPrompt || 'Uji seluruh menu dan fitur utama aplikasi secara menyeluruh.'}

FITUR / MODUL UTAMA APLIKASI (${appMap.menus.length} — BUAT SKENARIO DARI SINI):
${menuListStr}

CONTOH ISI FITUR / DATA RECORD (JANGAN jadikan skenario terpisah! Gunakan hanya sebagai sampel buka detail di dalam fitur induknya):
${sampleItemsStr}

DISCOVERED PRIMARY ACTIONS ON CURRENT VIEW:
${actionListStr}

PAGE METRICS: forms=${appMap.formsCount}, inputs=${appMap.inputsCount}, tables/boards=${appMap.tablesOrListsCount}, hasSearch=${appMap.hasSearch}
VISIBLE TEXT SAMPLE: ${appMap.pageSummary.slice(0, 450)}

STRICT PLANNING RULES:
1. BEDAKAN FITUR (MODUL) vs ISI FITUR (DATA ITEM):
   - FITUR / MODUL = Halaman fungsional utama (misal: Dashboard, Projects, Tasks, Kanban Board, Team, Settings).
   - ISI FITUR = Data/record di dalam fitur (misal: nama project tertentu seperti "Website Redesign", task "#109", nama member tertentu).
   - DILARANG membuat skenario terpisah untuk masing-masing item data (isi fitur)!
   - Buat TEPAT 1 skenario per FITUR / MODUL utama (3 sampai 6 skenario). Jika fitur memiliki data item di dalamnya, cukup buka 1 sampel item untuk verifikasi detail/edit di dalam skenario fitur induknya.
2. DO NOT create login/authentication scenarios — Phase 1 Login & Phase 2 Login->Feature->Logout loop handle auth automatically!
3. DO NOT create generic filler scenarios like "Audit Visual Responsif", "Probing Dead Click", "Fuzzing Emoji", or random scrolling unless explicitly requested in User Test Prompt.
4. For each feature/module scenario:
   - If the module has forms, create/add/edit actions, or modals: structure the goal as:
     "[Fitur: <NamaModul>] Buka URL "<href>", jalankan 1x Negative Test (submit kosong/invalid untuk pastikan validasi muncul tanpa error 500), lalu 1x Positive Test (isi data valid & simpan/verifikasi tampil)."
   - If the module is read-only / analytics / dashboard without forms: structure the goal as:
     "[Fitur: <NamaModul>] Buka URL "<href>", jalankan Positive Test (verifikasi widget, data, filter/search/tab tampil normal tanpa error 404/500 atau console error)."
5. Keep maxSteps between 5 and 7 per scenario so execution is fast and thorough.

Return RAW JSON only:
{
  "overview": "Ringkasan arsitektur aplikasi dan fokus uji fitur nyata",
  "riskAreas": ["Risiko nyata 1", "Risiko nyata 2"],
  "customScenarios": [
    {
      "title": "[Menu: NamaMenu] Uji Fitur ...",
      "goal": "Instruksi konkret termasuk selector/URL menu dan urutan [Negative] (jika ada form) -> [Positive]",
      "risk": "low",
      "maxSteps": 6,
      "expect": ["Kriteria lolos spesifik 1", "Tidak ada HTTP 500 atau console error"]
    }
  ]
}`;

      const plan = await llmClient.generateReconPlan(prompt);
      if (plan && Array.isArray(plan.customScenarios) && plan.customScenarios.length > 0) {
        llmOverview = plan.overview || '';
        llmRiskAreas = Array.isArray(plan.riskAreas) ? plan.riskAreas : [];

        for (const cs of plan.customScenarios.slice(0, 6)) {
          const title = String(cs.title || 'Uji Fitur Menu').trim();
          const goal = String(cs.goal || title).trim();
          // Guard against LLM hallucinating another login scenario when already authenticated
          if (authenticated && /\b(login|sign in|masuk|kredensial salah|enumerasi akun)\b/i.test(title)) {
            continue;
          }
          rawScenarios.push({
            title,
            goal,
            personaId,
            viewport,
            needsAuth: authenticated,
            authMode: authenticated ? 'requires' : 'none',
            risk: cs.risk === 'high' ? 'high' : cs.risk === 'medium' ? 'medium' : 'low',
            maxSteps: Math.min(8, Math.max(4, Number(cs.maxSteps) || 6)),
            expect:
              Array.isArray(cs.expect) && cs.expect.length > 0
                ? cs.expect
                : ['Menu dan fitur utama berfungsi tanpa crash', 'Tidak ada HTTP 500 atau console error'],
            source: 'ai',
            enabled: cs.risk !== 'high',
            status: 'pending',
          });
        }
      }
    } catch (err) {
      console.warn('[AppAnalyzer] LLM menu planning failed, falling back to deterministic menu scenarios:', err);
    }
  }

  // 2. Deterministic Per-Menu Fallback (guarantees real menu-based scenarios even without LLM)
  if (rawScenarios.length === 0) {
    if (appMap.menus.length > 0) {
      const selectedMenus = appMap.menus.slice(0, 6);
      for (const menu of selectedMenus) {
        const crawled = menu.crawled;
        const likelyHasForm = crawled
          ? crawled.hasFormOrCreateAction
          : menu.isCurrent
          ? appMap.formsCount > 0 || appMap.primaryActions.some((a) => a.kind === 'create' || a.kind === 'edit')
          : /(project|task|board|issue|ticket|user|member|team|setting|profile|product|order|create|form|post|client|invoice)/i.test(
              `${menu.label} ${menu.href || ''}`
            );

        const navHint = menu.href ? `URL "${menu.href}" (atau klik ${menu.selector})` : `klik tombol/menu ${menu.selector}`;
        const realActionsHint =
          crawled && crawled.createActions.length > 0
            ? ` Tombol/fitur terdeteksi: ${crawled.createActions.slice(0, 3).join(', ')}.`
            : '';
        const realTabsHint =
          crawled && crawled.tabs.length > 0
            ? ` Tab terdeteksi: ${crawled.tabs.slice(0, 3).join(', ')}.`
            : '';

        const goal = likelyHasForm
          ? `[Menu: ${menu.label}] Navigasi ke ${navHint}.${realActionsHint}${realTabsHint} Jalankan: (1) [Negative] 1x cepat submit form/modal kosong atau input tidak valid untuk memastikan validasi berjalan tanpa error 500; (2) [Positive] isi data valid untuk aksi utama dan verifikasi hasilnya tampil normal.`
          : `[Menu: ${menu.label}] Navigasi ke ${navHint}.${realTabsHint} Jalankan [Positive] verifikasi seluruh konten, widget, tabel, filter/search, atau tab di dalam halaman "${menu.label}" tampil normal tanpa error 404/500 atau console error.`;

        rawScenarios.push({
          title: `[Menu: ${menu.label}] ${likelyHasForm ? 'Uji Fitur (Negative + Positive)' : 'Verifikasi Halaman & Fitur'}`,
          goal,
          personaId,
          viewport,
          needsAuth: authenticated,
          authMode: authenticated ? 'requires' : 'none',
          risk: 'low',
          maxSteps: 6,
          expect: likelyHasForm
            ? [
                `Halaman "${menu.label}" terbuka normal tanpa error 404/500`,
                'Validasi input bekerja pada 1x negative test tanpa crash server',
                'Aksi utama (positive path) berhasil dieksekusi dan tersimpan/tampil normal',
              ]
            : [
                `Halaman "${menu.label}" dan seluruh data/widget termuat normal`,
                'Tidak ada console error atau request HTTP 500',
              ],
          source: 'ai',
          enabled: true,
          status: 'pending',
        });
      }
    } else {
      // Single-page app with no explicit sidebar/nav links: test discovered actions & forms on active view
      const createActs = appMap.primaryActions.filter((a) => a.kind === 'create' || a.kind === 'edit');
      const hasInteractiveForm = appMap.formsCount > 0 || createActs.length > 0;
      rawScenarios.push({
        title: `[Halaman Utama: ${appMap.title || appMap.pathname}] Uji Fitur Inti`,
        goal: hasInteractiveForm
          ? `Analisis fitur utama pada ${appMap.url} (aksi terdeteksi: ${createActs.map((a) => a.label).join(', ') || 'form utama'}). Jalankan 1x [Negative] validasi form lalu 1x [Positive] alur utama hingga selesai.${userPrompt ? ` Fokus user: ${userPrompt}` : ''}`
          : `Verifikasi seluruh komponen, navigasi, dan konten utama pada ${appMap.url} berjalan normal tanpa error.${userPrompt ? ` Fokus user: ${userPrompt}` : ''}`,
        personaId,
        viewport,
        needsAuth: authenticated,
        authMode: authenticated ? 'requires' : 'none',
        risk: 'low',
        maxSteps: 7,
        expect: [
          'Fitur utama pada halaman aktif berfungsi sesuai tujuan',
          'Tidak ada error konsol atau HTTP 500',
        ],
        source: 'ai',
        enabled: true,
        status: 'pending',
      });
    }
  }

  const scenarios: Scenario[] = rawScenarios.map((item, offset) => ({
    id: crypto.randomUUID(),
    runId,
    idx: startIdx + offset,
    title: item.title,
    goal: item.goal,
    personaId: item.personaId || personaId,
    viewport: item.viewport || viewport,
    needsAuth: item.authMode === 'requires' || Boolean(item.needsAuth),
    authMode: item.authMode || (item.needsAuth ? 'requires' : 'none'),
    risk: item.risk,
    maxSteps: item.maxSteps,
    expect: item.expect,
    source: item.source,
    enabled: item.enabled,
    status: 'pending',
    verdict: null,
    createdAt: new Date().toISOString(),
  }));

  const testPlan: TestPlan = {
    overview:
      llmOverview ||
      `Hasil analisis live pada ${appMap.url}: ditemukan ${appMap.menus.length} menu utama (${discoveredMenuLabels.slice(0, 6).join(', ') || 'Single View'}) dan disusun ${scenarios.length} skenario uji fitur.`,
    authDetected: authenticated,
    phases: [
      'Fase 1: Auth Check (1x Negative + 1x Positive)',
      `Fase 2: Deep App Analysis (${appMap.menus.length} menu ditemukan)`,
      `Fase 3: Eksekusi Uji Fitur Per Menu (${scenarios.length} skenario)`,
      'Fase 4: Sintesis Defect & Laporan Bukti',
    ],
    riskAreas:
      llmRiskAreas.length > 0
        ? llmRiskAreas
        : [
            'Validasi form pada aksi pembuatan/perubahan data',
            'Broken route / HTTP 500 saat berpindah antar menu',
            'Console error atau state tidak sinkron setelah submit',
          ],
    scenarios,
  };

  return { testPlan, scenarios, discoveredMenuLabels };
}

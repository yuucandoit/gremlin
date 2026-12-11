/// <reference lib="dom" />

/**
 * Self-contained browser-side audit functions.
 *
 * They are intentionally dependency-free because the exact same function is
 * used by the runtime runner and serialized into generated Playwright specs.
 */

export function auditHorizontalOverflowInPage() {
  const doc = document.documentElement;
  const body = document.body;
  const scrollWidth = Math.max(doc.scrollWidth, body ? body.scrollWidth : 0);
  const clientWidth = doc.clientWidth;
  return {
    ok: scrollWidth <= clientWidth + 1,
    evidence: `scrollWidth=${scrollWidth}, clientWidth=${clientWidth}`,
  };
}

export function auditClippedTextInPage() {
  const violations: string[] = [];

  function hasDirectText(el: Element): boolean {
    return Array.from(el.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim())
    );
  }

  const elements = Array.from(document.querySelectorAll('body *'));

  for (const el of elements) {
    if (violations.length >= 5) break;
    if (!hasDirectText(el)) continue;

    const text = (el.textContent || '').trim();
    if (!text) continue;

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
    if (style.textOverflow === 'ellipsis') continue;

    const overflow = `${style.overflow} ${style.overflowY} ${style.overflowX}`;
    if (!/(hidden|clip)/.test(overflow)) continue;

    const htmlEl = el as HTMLElement;
    const clippedVertically = htmlEl.scrollHeight > htmlEl.clientHeight + 2;
    const clippedHorizontally = htmlEl.scrollWidth > htmlEl.clientWidth + 2;

    if (clippedVertically || clippedHorizontally) {
      violations.push(
        `<${el.tagName.toLowerCase()}> "${text.slice(0, 60)}" clipped ` +
          `(scroll=${htmlEl.scrollWidth}x${htmlEl.scrollHeight}, ` +
          `client=${htmlEl.clientWidth}x${htmlEl.clientHeight})`
      );
    }
  }

  return { violations };
}

export function auditContrastInPage() {
  type Rgba = [number, number, number, number];

  function parseColor(raw: string): Rgba | null {
    const match = raw.match(/rgba?\(([^)]+)\)/i);
    if (!match) return null;
    const parts = match[1].split(',').map((part) => Number.parseFloat(part.trim()));
    if (parts.length < 3 || parts.some((part) => Number.isNaN(part))) return null;
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  }

  function channelLuminance(value: number): number {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function luminance(color: Rgba): number {
    return (
      0.2126 * channelLuminance(color[0]) +
      0.7152 * channelLuminance(color[1]) +
      0.0722 * channelLuminance(color[2])
    );
  }

  function blend(foreground: Rgba, background: Rgba): Rgba {
    const alpha = Math.max(0, Math.min(1, foreground[3]));
    return [
      foreground[0] * alpha + background[0] * (1 - alpha),
      foreground[1] * alpha + background[1] * (1 - alpha),
      foreground[2] * alpha + background[2] * (1 - alpha),
      1,
    ];
  }

  function backgroundFor(el: Element): Rgba {
    let current: Element | null = el;
    while (current) {
      const bg = parseColor(window.getComputedStyle(current).backgroundColor);
      if (bg && bg[3] > 0) return bg;
      current = current.parentElement;
    }
    return [255, 255, 255, 1];
  }

  function hasDirectText(el: Element): boolean {
    return Array.from(el.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim())
    );
  }

  const violations: string[] = [];
  const elements = Array.from(document.querySelectorAll('body *'));

  for (const el of elements) {
    if (violations.length >= 8) break;
    if (!hasDirectText(el)) continue;

    const text = (el.textContent || '').trim();
    if (!text) continue;

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;

    // Skip elements that are intentionally hidden from visual users.
    if (style.clip === 'rect(0px, 0px, 0px, 0px)') continue;
    if (Number.parseFloat(style.fontSize) < 8) continue;

    const foreground = parseColor(style.color);
    if (!foreground) continue;

    const background = backgroundFor(el);
    const resolvedForeground = blend(foreground, background);
    const light = luminance(resolvedForeground);
    const dark = luminance(background);
    const ratio = (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05);

    const fontSize = Number.parseFloat(style.fontSize);
    const fontWeight = Number.parseInt(style.fontWeight, 10) || 400;
    const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
    const minimum = isLarge ? 3 : 4.5;

    if (ratio < minimum) {
      violations.push(
        `<${el.tagName.toLowerCase()}> "${text.slice(0, 50)}" contrast ${ratio.toFixed(2)}:1 ` +
          `(minimum ${minimum}:1)`
      );
    }
  }

  return { violations };
}

export function auditA11yInPage() {
  const violations: string[] = [];

  if (!document.documentElement.getAttribute('lang')) {
    violations.push('<html> is missing a lang attribute');
  }

  for (const img of Array.from(document.querySelectorAll('img'))) {
    if (!img.hasAttribute('alt')) {
      violations.push(`<img> missing alt text: ${img.getAttribute('src') || '(no src)'}`);
    }
  }

  const controls = Array.from(
    document.querySelectorAll('button, a, input, select, textarea, [role="button"], [role="link"]')
  ) as HTMLElement[];

  for (const el of controls) {
    const tag = el.tagName.toLowerCase();
    const type = (el as HTMLInputElement).type;
    if (tag === 'input' && (type === 'hidden' || type === 'submit' || type === 'button')) continue;

    const label = (
      el.getAttribute('aria-label') ||
      el.getAttribute('aria-labelledby') ||
      el.getAttribute('title') ||
      el.textContent ||
      (el as HTMLInputElement).placeholder ||
      ''
    ).trim();

    if (!label) {
      violations.push(`<${tag}> has no accessible name`);
    }
  }

  const seenIds = new Set<string>();
  for (const el of Array.from(document.querySelectorAll('[id]'))) {
    const id = el.getAttribute('id') || '';
    if (!id) continue;
    if (seenIds.has(id)) {
      violations.push(`duplicate id="${id}"`);
    }
    seenIds.add(id);
  }

  return { violations: violations.slice(0, 20) };
}

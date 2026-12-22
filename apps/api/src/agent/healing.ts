import type { SelfHealResult, TestObject } from '@gremlin/shared';
import type { Locator, Page } from 'playwright';
import { testObjectsRepo } from '../db/repo/projects';

export interface ResolveLocatorOptions {
  objectId?: string | null;
  fallbackSelectors?: string[];
  timeoutMs?: number;
  persistHeal?: boolean;
}

/**
 * Resolves a Playwright Locator with Self-Healing fallback.
 * 1. Tries primary selector (from TestObject if objectId provided, else raw selector).
 * 2. If not visible within timeoutMs, iterates fallback selectors in priority order.
 * 3. Builds attribute-based heuristic fallbacks (data-testid, aria-label, role+name, text) if TestObject has attributes.
 * 4. Persists healed selector back to test_objects when persistHeal is true.
 */
export async function resolveLocatorWithHealing(
  page: Page,
  selector: string,
  options: ResolveLocatorOptions = {}
): Promise<{ locator: Locator; healResult: SelfHealResult }> {
  const timeoutMs = options.timeoutMs ?? 2000;
  const testObj: TestObject | null = options.objectId
    ? testObjectsRepo.getById(options.objectId)
    : null;

  const primary = testObj?.primarySelector || selector;
  const primaryLoc = page.locator(primary).first();

  try {
    await primaryLoc.waitFor({ state: 'visible', timeout: timeoutMs });
    return {
      locator: primaryLoc,
      healResult: {
        healed: false,
        usedSelector: primary,
        originalSelector: primary,
        strategy: 'primary',
        objectId: testObj?.id,
      },
    };
  } catch {
    // Primary selector failed; try fallbacks
  }

  // Build ordered fallback candidates
  const candidates: { selector: string; strategy: 'fallback' | 'heuristic' }[] = [];
  const seen = new Set<string>([primary]);

  const addCandidate = (sel: string | undefined, strategy: 'fallback' | 'heuristic') => {
    if (!sel || seen.has(sel)) return;
    seen.add(sel);
    candidates.push({ selector: sel, strategy });
  };

  for (const fb of testObj?.fallbackSelectors || []) {
    addCandidate(fb, 'fallback');
  }
  for (const fb of options.fallbackSelectors || []) {
    addCandidate(fb, 'fallback');
  }

  // Attribute-based heuristic selectors from Object Repository metadata
  if (testObj?.attributes) {
    const attrs = testObj.attributes;
    if (attrs.testId) addCandidate(`[data-testid="${attrs.testId}"]`, 'heuristic');
    if (attrs.ariaLabel) addCandidate(`[aria-label="${attrs.ariaLabel}"]`, 'heuristic');
    if (attrs.placeholder) addCandidate(`[placeholder="${attrs.placeholder}"]`, 'heuristic');
    if (attrs.role && attrs.text) {
      addCandidate(`role=${attrs.role}[name="${attrs.text}"]`, 'heuristic');
    }
    if (attrs.tagName && attrs.text) {
      addCandidate(`${attrs.tagName.toLowerCase()}:has-text("${attrs.text}")`, 'heuristic');
    } else if (attrs.text) {
      addCandidate(`text="${attrs.text}"`, 'heuristic');
    }
  }

  for (const candidate of candidates) {
    const loc = page.locator(candidate.selector).first();
    try {
      await loc.waitFor({ state: 'visible', timeout: Math.min(timeoutMs, 1500) });
      // SOP AC-10.3: default suggestion-only — only persist when explicitly opted in
      if (testObj && options.persistHeal === true) {
        testObjectsRepo.recordHeal(testObj.id, candidate.selector, candidate.strategy);
        console.log(
          `[SelfHeal] Object '${testObj.name}' healed: '${primary}' -> '${candidate.selector}' (${candidate.strategy})`
        );
      }
      return {
        locator: loc,
        healResult: {
          healed: true,
          usedSelector: candidate.selector,
          originalSelector: primary,
          strategy: candidate.strategy,
          objectId: testObj?.id,
        },
      };
    } catch {
      // Try next candidate
    }
  }

  throw new Error(
    `Locator '${primary}' not found after trying ${candidates.length} fallback/self-healing candidate(s).`
  );
}

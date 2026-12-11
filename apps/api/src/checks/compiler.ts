import type { CheckSpec, Scenario } from '@gremlin/shared';

const DEFAULT_CONSOLE_IGNORE = ['Download the React DevTools'];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function make(
  kind: CheckSpec['kind'],
  description: string,
  extra: Partial<CheckSpec> = {}
): CheckSpec {
  return {
    kind,
    description,
    source: 'heuristic',
    ...extra,
  };
}

function addUnique(target: CheckSpec[], check: CheckSpec): void {
  const key = [
    check.kind,
    check.selector || '',
    check.value || '',
    check.pattern || '',
    check.method || '',
    check.urlMatches || '',
    check.min ?? '',
    check.max ?? '',
  ].join('|');
  const exists = target.some((c) =>
    [
      c.kind,
      c.selector || '',
      c.value || '',
      c.pattern || '',
      c.method || '',
      c.urlMatches || '',
      c.min ?? '',
      c.max ?? '',
    ].join('|') === key
  );
  if (!exists) target.push(check);
}

/**
 * Translate a natural-language expectation into deterministic checks.
 *
 * This intentionally only claims what it can prove. If a criterion cannot be
 * compiled into a deterministic assertion, it becomes `manual_review` and the
 * verdict stays `inconclusive` instead of pretending the test passed.
 */
export function compileCriterion(criterion: string): CheckSpec[] {
  const text = normalize(criterion);
  const checks: CheckSpec[] = [];

  // System stability / telemetry checks
  if (/(http\s*5\d\d|5xx|server crash|internal server|crash server|error 500|error internal)/.test(text)) {
    addUnique(checks, make('no_5xx', criterion));
  }
  if (
    /(console error|unhandled exception|unhandled rejection|client.*error|javascript.*error|error.*console|crash.*browser|browser.*crash|form.*crash|input.*crash)/.test(
      text
    )
  ) {
    addUnique(checks, make('no_console_error', criterion, { ignore: DEFAULT_CONSOLE_IGNORE }));
  }
  if (/(network error|request.*fail|failed request|koneksi.*gagal)/.test(text)) {
    addUnique(checks, make('no_network_error', criterion));
  }
  if (/(dead click|tidak merespons|tidak responsif|unresponsive|klik.*freeze|freeze.*klik|elemen.*mati)/.test(text)) {
    addUnique(checks, make('no_dead_click', criterion));
  }
  if (/(stuck|loop|macet|freeze|tidak ada progres|no progress)/.test(text)) {
    addUnique(checks, make('no_stuck_loop', criterion));
  }

  // Layout / accessibility checks
  if (/(overflow horizontal|horizontal overflow|scroll.*horizontal|horizontal.*scroll)/.test(text)) {
    addUnique(checks, make('no_horizontal_overflow', criterion));
  }
  if (/(terpotong|clipped|bertumpuk|overlap|overflow.*teks|teks.*overflow)/.test(text)) {
    addUnique(checks, make('no_clipped_text', criterion));
  }
  if (/(kontras|contrast|wcag|kenyamanan membaca)/.test(text)) {
    addUnique(checks, make('a11y_contrast', criterion));
  }
  if (/(aksesibilitas|accessibility|a11y|screen reader|pembaca layar)/.test(text)) {
    addUnique(checks, make('a11y_basic', criterion));
  }

  // Idempotency / duplicate submit checks. `min: 1` ensures the scenario
  // actually exercised the endpoint; `max: 1` proves no duplicate order.
  if (
    /(hanya 1|hanya satu|satu order|single order|tanpa duplikasi|no duplicate|duplicate order|double submit|double charge|idempoten|idempotency|pesanan ganda)/.test(
      text
    )
  ) {
    addUnique(
      checks,
      make('network_count', criterion, {
        method: 'POST',
        urlMatches: 'checkout|order|payment|purchase|cart',
        min: 1,
        max: 1,
      })
    );
  }

  // Redirect / auth gate checks
  if (/(dialihkan ke login|redirect.*login|login.*redirect|harus login|unauthenticated|tanpa sesi)/.test(text)) {
    addUnique(checks, make('url_matches', criterion, { pattern: '/login|/signin|/auth|/masuk' }));
  }

  // Account enumeration / sensitive text leak checks
  if (/(membocorkan|enumerasi|enumeration|email terdaftar|tidak terdaftar|not registered|account exists|pesan error netral)/.test(text)) {
    addUnique(
      checks,
      make('text_not_matches', criterion, {
        selector: 'body',
        pattern: 'exists|not registered|no account|registered with this email|email tidak ditemukan|tidak terdaftar',
      })
    );
  }

  if (checks.length === 0) {
    return [make('manual_review', criterion)];
  }

  return checks;
}

/**
 * Compile all expectations for a scenario and append the two non-negotiable
 * runtime safety checks. Criterion checks come first so the UI/report keeps the
 * original expectation order.
 */
export function compileScenarioChecks(scenario: Scenario): CheckSpec[] {
  const expect = scenario.expect && scenario.expect.length > 0
    ? scenario.expect
    : ['Tidak ada server crash atau console error'];

  const checks: CheckSpec[] = [];

  if (scenario.checkSpecs && scenario.checkSpecs.length > 0) {
    for (const check of scenario.checkSpecs) addUnique(checks, check);
  } else {
    for (const criterion of expect) {
      for (const check of compileCriterion(criterion)) addUnique(checks, check);
    }
  }

  // Baseline safety checks: every scenario must prove the app did not crash or
  // return a 5xx, even if the scenario author forgot to mention it.
  addUnique(
    checks,
    make('no_5xx', 'Tidak ada error runtime kritis (HTTP 5xx)', { source: 'heuristic' })
  );
  addUnique(
    checks,
    make('no_console_error', 'Tidak ada console error atau unhandled exception', {
      source: 'heuristic',
      ignore: DEFAULT_CONSOLE_IGNORE,
    })
  );

  return checks.map((check, index) => ({
    ...check,
    id: check.id || `chk-${index + 1}`,
  }));
}

export { DEFAULT_CONSOLE_IGNORE };

import type { CheckSpec, Scenario, Step } from '@gremlin/shared';
import { exportRegressionSpec } from '../report/exportSpec';
import { storage } from '../lib/storage';
import { minimizeSteps } from './minimizeSteps';
import {
  verifySpec,
  type SpecVerificationResult,
  type TestVerification,
} from './specVerifier';

export type BenchmarkKind = 'bug' | 'control';
export type BenchmarkCaseStatus =
  | 'detected'
  | 'missed'
  | 'false-positive'
  | 'true-negative'
  | 'flake'
  | 'invalid'
  | 'not-run';

export interface BenchmarkCase {
  id: string;
  title: string;
  category: string;
  kind: BenchmarkKind;
  description: string;
  viewport?: 'desktop' | 'mobile';
  steps: Step[];
  checkSpecs: CheckSpec[];
  expectedFailurePatterns: string[];
}

export interface BenchmarkCaseResult {
  id: string;
  title: string;
  category: string;
  kind: BenchmarkKind;
  status: BenchmarkCaseStatus;
  outcome?: TestVerification['outcome'];
  firstError?: string;
  minimalStepCount?: number;
  originalStepCount: number;
}

export interface BenchmarkSummary {
  bugCases: number;
  controlCases: number;
  detected: number;
  missed: number;
  falsePositives: number;
  trueNegatives: number;
  flaky: number;
  invalid: number;
  recall: number;
  precision: number;
  flakeRate: number;
}

export interface BenchmarkResult {
  runId: string;
  targetUrl: string;
  repeats: number;
  cases: BenchmarkCaseResult[];
  summary: BenchmarkSummary;
  verification: SpecVerificationResult;
  scorecard: string;
}

export interface RunBenchmarkOptions {
  targetUrl?: string;
  repeats?: number;
  minimizeDetected?: boolean;
  maxMinimizeIterations?: number;
  runId?: string;
}

let stepCounter = 0;

function step(
  scenarioId: string,
  action: Step['action'],
  thought: string
): Step {
  stepCounter += 1;
  return {
    id: crypto.randomUUID(),
    runId: 'benchmark',
    scenarioId,
    stepNumber: stepCounter,
    actor: 'agent',
    action,
    thought,
    durationMs: 0,
    timestamp: new Date().toISOString(),
  };
}

function scenario(
  id: string,
  title: string,
  goal: string,
  checkSpecs: CheckSpec[],
  viewport: 'desktop' | 'mobile' = 'desktop'
): Scenario {
  return {
    id,
    runId: 'benchmark',
    idx: 0,
    title,
    goal,
    personaId: 'gremlin',
    viewport,
    needsAuth: false,
    authMode: 'none',
    risk: 'low',
    maxSteps: 12,
    expect: checkSpecs.map((check) => check.description),
    checkSpecs,
    source: 'template',
    enabled: true,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Nine seeded GlitchMart defects + three passing controls.
 *
 * The benchmark is intentionally deterministic: it exercises the same
 * CheckSpec -> generated spec -> Playwright verifier path used in production.
 */
export function buildBenchmarkCases(targetUrl: string): BenchmarkCase[] {
  stepCounter = 0;
  const base = targetUrl.replace(/\/$/, '');
  const loginUrl = `${base}/login`;

  const cases: BenchmarkCase[] = [];

  // 1. Duplicate charge / double-submit
  {
    const id = 'bug-double-charge';
    const title = '[BUG-01] Double-click checkout tidak boleh membuat duplicate charge';
    const checks: CheckSpec[] = [
      {
        kind: 'network_count',
        description: 'Double-click checkout hanya menghasilkan satu request order',
        method: 'POST',
        urlMatches: '/api/checkout',
        min: 1,
        max: 1,
      },
    ];
    cases.push({
      id,
      title,
      category: 'functional',
      kind: 'bug',
      description: 'Dua klik cepat pada Place Order mengirim dua request checkout.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'click', selector: '#input-name' }, 'Fokus ke nama'),
        step(id, { type: 'type', selector: '#input-name', text: 'Budi Santoso', clearFirst: true }, 'Isi nama'),
        step(id, { type: 'double_click', selector: '#btn-checkout-submit' }, 'Double-click Place Order'),
        step(id, { type: 'wait', ms: 700 }, 'Tunggu dua request checkout selesai'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['maximum 1', 'Double-click checkout hanya menghasilkan satu request order'],
    });
  }

  // 2. Emoji client crash
  {
    const id = 'bug-emoji-crash';
    const title = '[BUG-02] Emoji pada nama tidak boleh membuat client crash';
    const checks: CheckSpec[] = [
      {
        kind: 'no_console_error',
        description: 'Emoji pada nama tidak menghasilkan unhandled exception',
      },
    ];
    cases.push({
      id,
      title,
      category: 'crash',
      kind: 'bug',
      description: 'Input emoji memicu TypeError yang menghentikan UI.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'click', selector: '#input-name' }, 'Fokus ke nama'),
        step(id, { type: 'type', selector: '#input-name', text: '👾', clearFirst: true }, 'Ketik emoji'),
        step(id, { type: 'click', selector: '#btn-checkout-submit' }, 'Submit checkout'),
        step(id, { type: 'wait', ms: 400 }, 'Tunggu client error muncul'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['console error', 'unhandled', 'TypeError', 'Cannot read properties'],
    });
  }

  // 3. Dead click
  {
    const id = 'bug-dead-click';
    const title = '[BUG-03] Tombol Apply Coupon harus merespons klik';
    const checks: CheckSpec[] = [
      {
        kind: 'no_dead_click',
        description: 'Tombol Apply Coupon merespons klik dengan perubahan state',
      },
    ];
    cases.push({
      id,
      title,
      category: 'ux',
      kind: 'bug',
      description: 'Apply Coupon tidak melakukan apa pun saat diklik.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'click', selector: '#btn-apply-coupon' }, 'Klik Apply Coupon'),
        step(id, { type: 'wait', ms: 400 }, 'Tunggu reaksi UI'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['Dead click detected'],
    });
  }

  // 4. HTTP 500 coupon
  {
    const id = 'bug-http-500';
    const title = '[BUG-04] Kupon DISCOUNT99 tidak boleh menghasilkan HTTP 500';
    const checks: CheckSpec[] = [
      {
        kind: 'no_5xx',
        description: 'Kupon DISCOUNT99 tidak menghasilkan HTTP 5xx',
      },
    ];
    cases.push({
      id,
      title,
      category: 'network',
      kind: 'bug',
      description: 'CouponValidationEngine melempar NullPointerException.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'click', selector: '#input-coupon' }, 'Fokus ke input kupon'),
        step(id, { type: 'type', selector: '#input-coupon', text: 'DISCOUNT99', clearFirst: true }, 'Ketik kupon'),
        step(id, { type: 'click', selector: '#btn-apply-coupon' }, 'Apply kupon'),
        step(id, { type: 'wait', ms: 700 }, 'Tunggu response server'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['HTTP 5xx', 'serverErrors'],
    });
  }

  // 5. Negative quantity
  {
    const id = 'bug-negative-qty';
    const title = '[BUG-05] Jumlah barang tidak boleh menjadi negatif';
    const checks: CheckSpec[] = [
      {
        kind: 'text_matches',
        description: 'Total harga tidak boleh negatif',
        selector: '#checkout-total',
        pattern: '^\\d+$',
      },
    ];
    cases.push({
      id,
      title,
      category: 'functional',
      kind: 'bug',
      description: 'Tombol decrement dapat menurunkan quantity di bawah nol.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'click', selector: '#btn-dec-qty-1' }, 'Kurangi quantity ke 0'),
        step(id, { type: 'click', selector: '#btn-dec-qty-1' }, 'Kurangi quantity ke -1'),
        step(id, { type: 'wait', ms: 150 }, 'Tunggu total ter-update'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['Total harga tidak boleh negatif'],
    });
  }

  // 6. Mobile overlay obstruction
  {
    const id = 'bug-mobile-obstructed';
    const title = '[BUG-06] Tombol checkout tidak boleh terhalang overlay mobile';
    const checks: CheckSpec[] = [
      {
        kind: 'element_not_obstructed',
        description: 'Tombol checkout tidak terhalang overlay mobile',
        selector: '#btn-checkout-submit',
        timeoutMs: 1500,
      },
    ];
    cases.push({
      id,
      title,
      category: 'visual',
      kind: 'bug',
      viewport: 'mobile',
      description: 'Banner flash sale menutupi tombol checkout pada viewport mobile.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront mobile'),
        step(id, { type: 'scroll', direction: 'down', amount: 900 }, 'Scroll ke checkout'),
        step(id, { type: 'wait', ms: 250 }, 'Tunggu layout mobile settle'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['Tombol checkout tidak terhalang overlay mobile', 'intercepts pointer events', 'click'],
    });
  }

  // 7. Low contrast disclaimer
  {
    const id = 'bug-low-contrast';
    const title = '[BUG-07] Disclaimer checkout memenuhi kontras WCAG';
    const checks: CheckSpec[] = [
      {
        kind: 'a11y_contrast',
        description: 'Disclaimer checkout memenuhi kontras WCAG',
        maxViolations: 0,
      },
    ];
    cases.push({
      id,
      title,
      category: 'accessibility',
      kind: 'bug',
      description: 'Teks disclaimer memakai kontras sekitar 1.5:1.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'wait', ms: 250 }, 'Tunggu render selesai'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['Disclaimer checkout memenuhi kontras WCAG', 'contrast'],
    });
  }

  // 8. Clipped product description
  {
    const id = 'bug-clipped-text';
    const title = '[BUG-08] Deskripsi produk headset tidak terpotong';
    const checks: CheckSpec[] = [
      {
        kind: 'element_not_clipped',
        description: 'Deskripsi produk headset tidak terpotong',
        selector: '#prod-3-desc',
      },
    ];
    cases.push({
      id,
      title,
      category: 'visual',
      kind: 'bug',
      description: 'Deskripsi headset dipotong oleh height 18px + overflow hidden.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'wait', ms: 250 }, 'Tunggu render selesai'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['Deskripsi produk headset tidak terpotong', 'terpotong', 'clipped'],
    });
  }

  // 9. Email enumeration leak
  {
    const id = 'bug-email-enumeration';
    const title = '[BUG-09] Pesan login tidak membocorkan status email';
    const checks: CheckSpec[] = [
      {
        kind: 'text_not_matches',
        description: 'Pesan login tidak membocorkan status email',
        selector: '#login-alert',
        pattern: 'exists|not registered|no account|registered with this email|tidak terdaftar',
      },
    ];
    cases.push({
      id,
      title,
      category: 'functional',
      kind: 'bug',
      description: 'Respons login membedakan email terdaftar dan tidak terdaftar.',
      steps: [
        step(id, { type: 'navigate', url: loginUrl }, 'Buka halaman login'),
        step(id, { type: 'click', selector: '#input-login-email' }, 'Fokus ke email'),
        step(id, { type: 'type', selector: '#input-login-email', text: 'nobody@example.com', clearFirst: true }, 'Ketik email acak'),
        step(id, { type: 'click', selector: '#input-login-password' }, 'Fokus ke password'),
        step(id, { type: 'type', selector: '#input-login-password', text: 'wrong-password', clearFirst: true }, 'Ketik password salah'),
        step(id, { type: 'click', selector: '#btn-login-submit' }, 'Submit login'),
        step(id, { type: 'wait', ms: 700 }, 'Tunggu pesan error'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: ['Pesan login tidak membocorkan status email'],
    });
  }

  // Controls: these must pass on the same buggy build.
  {
    const id = 'control-normal-checkout';
    const title = '[CONTROL-01] Checkout normal tetap berhasil';
    const checks: CheckSpec[] = [
      {
        kind: 'network_count',
        description: 'Checkout normal hanya mengirim satu request',
        method: 'POST',
        urlMatches: '/api/checkout',
        min: 1,
        max: 1,
      },
      {
        kind: 'text_contains',
        description: 'Konfirmasi order tampil',
        selector: '#alert-box',
        value: 'Order Confirmed',
      },
    ];
    cases.push({
      id,
      title,
      category: 'control',
      kind: 'control',
      description: 'Happy path checkout sekali klik.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'click', selector: '#input-name' }, 'Fokus ke nama'),
        step(id, { type: 'type', selector: '#input-name', text: 'Budi Santoso', clearFirst: true }, 'Isi nama'),
        step(id, { type: 'click', selector: '#input-email' }, 'Fokus ke email'),
        step(id, { type: 'type', selector: '#input-email', text: 'budi@example.com', clearFirst: true }, 'Isi email'),
        step(id, { type: 'click', selector: '#input-address' }, 'Fokus ke alamat'),
        step(id, { type: 'type', selector: '#input-address', text: 'Jl. Sudirman 42', clearFirst: true }, 'Isi alamat'),
        step(id, { type: 'click', selector: '#btn-checkout-submit' }, 'Place Order sekali'),
        step(id, { type: 'wait', ms: 700 }, 'Tunggu konfirmasi'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: [],
    });
  }

  {
    const id = 'control-add-to-cart';
    const title = '[CONTROL-02] Add to cart menambah jumlah keranjang';
    const checks: CheckSpec[] = [
      {
        kind: 'text_contains',
        description: 'Jumlah keranjang bertambah menjadi 2',
        selector: '#cart-count',
        value: '2',
      },
    ];
    cases.push({
      id,
      title,
      category: 'control',
      kind: 'control',
      description: 'Happy path add to cart.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'click', selector: '#btn-add-cart-1' }, 'Add to cart'),
        step(id, { type: 'wait', ms: 200 }, 'Tunggu cart update'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: [],
    });
  }

  {
    const id = 'control-product-1-text';
    const title = '[CONTROL-03] Produk pertama tetap ter-render';
    const checks: CheckSpec[] = [
      {
        kind: 'text_contains',
        description: 'Nama produk pertama ter-render',
        selector: '#card-prod-1',
        value: 'Cyberpunk Mechanical Keyboard',
      },
    ];
    cases.push({
      id,
      title,
      category: 'control',
      kind: 'control',
      description: 'Control untuk memastikan halaman produk tidak blank.',
      steps: [
        step(id, { type: 'navigate', url: base }, 'Buka storefront'),
        step(id, { type: 'wait', ms: 200 }, 'Tunggu render selesai'),
      ],
      checkSpecs: checks,
      expectedFailurePatterns: [],
    });
  }

  return cases;
}

function buildScorecard(results: BenchmarkCaseResult[], summary: BenchmarkSummary): string {
  const lines = [
    'Gremlin QA Benchmark',
    '====================',
    `Recall: ${(summary.recall * 100).toFixed(1)}% (${summary.detected}/${summary.bugCases} seeded bugs)`,
    `Precision: ${(summary.precision * 100).toFixed(1)}% (${summary.falsePositives} false positive)`,
    `Flake rate: ${(summary.flakeRate * 100).toFixed(1)}%`,
    '',
    'ID                     KIND     STATUS          RESULT',
    '---------------------  -------  --------------  --------------------------------',
  ];

  for (const result of results) {
    lines.push(
      `${result.id.padEnd(21)}  ${result.kind.padEnd(7)}  ${result.status.padEnd(14)}  ${
        result.outcome || '-'
      }`
    );
  }

  return lines.join('\n');
}

export async function runBenchmark(options: RunBenchmarkOptions = {}): Promise<BenchmarkResult> {
  const targetUrl = (options.targetUrl || 'http://localhost:3002').replace(/\/$/, '');
  const repeats = options.repeats ?? 2;
  const runId = options.runId || `benchmark-${Date.now()}`;
  const cases = buildBenchmarkCases(targetUrl);

  const scenarios = cases.map((benchmarkCase, index) => {
    const scenarioId = `${runId}-${benchmarkCase.id}`;
    return {
      ...scenario(
        scenarioId,
        benchmarkCase.title,
        benchmarkCase.description,
        benchmarkCase.checkSpecs,
        benchmarkCase.viewport
      ),
      idx: index,
    };
  });

  // Rebind each case's steps to its scenario id while preserving action order.
  const steps: Step[] = [];
  cases.forEach((benchmarkCase, index) => {
    const scenarioId = scenarios[index].id;
    for (const original of benchmarkCase.steps) {
      steps.push({
        ...original,
        runId,
        scenarioId,
        stepNumber: steps.length + 1,
      });
    }
  });

  // Export a single spec containing all benchmark tests.
  exportRegressionSpec(runId, targetUrl, steps, [], 'desktop', scenarios);

  const expectedFailurePatterns: Record<string, string[]> = {};
  for (const benchmarkCase of cases) {
    expectedFailurePatterns[benchmarkCase.title] = benchmarkCase.expectedFailurePatterns;
  }

  const verification = await verifySpec({
    runId,
    repeats,
    timeoutMs: 15000,
    processTimeoutMs: 120000,
    expectedFailurePatterns,
  });

  const results: BenchmarkCaseResult[] = cases.map((benchmarkCase) => {
    const test = verification.tests.find((item) => item.title === benchmarkCase.title);
    let status: BenchmarkCaseStatus = 'not-run';

    if (!test) {
      status = 'invalid';
    } else if (test.outcome === 'flaky') {
      status = 'flake';
    } else if (benchmarkCase.kind === 'bug') {
      if (test.outcome === 'verified-failure') status = 'detected';
      else if (test.outcome === 'unexpected-pass') status = 'missed';
      else status = 'invalid';
    } else {
      if (test.outcome === 'verified-pass') status = 'true-negative';
      else if (test.outcome === 'invalid-failure') status = 'false-positive';
      else status = 'invalid';
    }

    return {
      id: benchmarkCase.id,
      title: benchmarkCase.title,
      category: benchmarkCase.category,
      kind: benchmarkCase.kind,
      status,
      outcome: test?.outcome,
      firstError: test?.firstError,
      originalStepCount: benchmarkCase.steps.length,
    };
  });

  if (options.minimizeDetected) {
    for (let index = 0; index < cases.length; index++) {
      const benchmarkCase = cases[index];
      const result = results[index];
      if (result.status !== 'detected') continue;

      const minimization = await minimizeSteps({
        runId,
        scenario: scenarios[index],
        steps: steps.filter((item) => item.scenarioId === scenarios[index].id),
        targetUrl,
        expectedFailurePatterns: benchmarkCase.expectedFailurePatterns,
        maxIterations: options.maxMinimizeIterations ?? 6,
      });
      result.minimalStepCount = minimization.minimalStepCount;
    }
  }

  const summary: BenchmarkSummary = {
    bugCases: results.filter((result) => result.kind === 'bug').length,
    controlCases: results.filter((result) => result.kind === 'control').length,
    detected: results.filter((result) => result.status === 'detected').length,
    missed: results.filter((result) => result.status === 'missed').length,
    falsePositives: results.filter((result) => result.status === 'false-positive').length,
    trueNegatives: results.filter((result) => result.status === 'true-negative').length,
    flaky: results.filter((result) => result.status === 'flake').length,
    invalid: results.filter((result) => result.status === 'invalid').length,
    recall: 0,
    precision: 0,
    flakeRate: 0,
  };

  summary.recall = summary.bugCases > 0 ? summary.detected / summary.bugCases : 0;
  const precisionDenominator = summary.detected + summary.falsePositives;
  summary.precision = precisionDenominator > 0 ? summary.detected / precisionDenominator : 1;
  summary.flakeRate = results.length > 0 ? summary.flaky / results.length : 0;

  return {
    runId,
    targetUrl,
    repeats,
    cases: results,
    summary,
    verification,
    scorecard: buildScorecard(results, summary),
  };
}

export function cleanupBenchmarkArtifacts(runId: string): void {
  storage.deleteRunDir(runId);
}

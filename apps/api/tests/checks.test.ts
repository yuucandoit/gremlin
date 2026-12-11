import { describe, expect, it } from 'bun:test';
import type { Scenario, Signal, Step } from '@gremlin/shared';
import { compileCriterion, compileScenarioChecks } from '../src/checks/compiler';
import { evaluateCheckSpecs } from '../src/checks/runtime';
import { evaluateScenarioVerdict } from '../src/agent/verdict';
import { exportRegressionSpec } from '../src/report/exportSpec';
import { findingsRepo } from '../src/db/repo/findings';
import { runsRepo } from '../src/db/repo/runs';
import { scenariosRepo } from '../src/db/repo/scenarios';
import { stepsRepo } from '../src/db/repo/steps';
import { storage } from '../src/lib/storage';

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: 'sc-check-1',
    runId: 'run-check-1',
    idx: 0,
    title: 'Checkout idempotency',
    goal: 'Klik checkout dua kali dan pastikan hanya satu order',
    personaId: 'speed_demon',
    viewport: 'desktop',
    needsAuth: false,
    authMode: 'none',
    risk: 'low',
    maxSteps: 5,
    expect: ['Hanya 1 pesanan terbuat tanpa duplikasi order'],
    source: 'ai',
    enabled: true,
    status: 'pending',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function networkEntry(method: string, url: string, status = 200) {
  return {
    method,
    url,
    status,
    timestamp: new Date().toISOString(),
  };
}

describe('Deterministic Check Compiler', () => {
  it('compiles stability criteria into executable checks', () => {
    const checks = compileCriterion('Tidak ada request network HTTP 500 dan tidak ada console error');
    const kinds = checks.map((check) => check.kind);

    expect(kinds).toContain('no_5xx');
    expect(kinds).toContain('no_console_error');
  });

  it('compiles double-submit expectations into a bounded network count', () => {
    const checks = compileCriterion('Hanya 1 pesanan terbuat tanpa duplikasi order');
    const count = checks.find((check) => check.kind === 'network_count');

    expect(count).toBeDefined();
    expect(count?.method).toBe('POST');
    expect(count?.min).toBe(1);
    expect(count?.max).toBe(1);
    expect(count?.urlMatches).toContain('checkout');
  });

  it('compiles visual and accessibility criteria', () => {
    const clipped = compileCriterion('Tidak ada teks terpotong atau elemen bertumpuk');
    const contrast = compileCriterion('Kontras teks memenuhi standar WCAG');
    const overflow = compileCriterion('Tidak ada overflow horizontal');

    expect(clipped.map((check) => check.kind)).toContain('no_clipped_text');
    expect(contrast.map((check) => check.kind)).toContain('a11y_contrast');
    expect(overflow.map((check) => check.kind)).toContain('no_horizontal_overflow');
  });

  it('keeps unverifiable criteria honest instead of turning them into fake passes', () => {
    const checks = compileCriterion('Total harga keranjang terhitung dengan akurat');
    expect(checks).toHaveLength(1);
    expect(checks[0].kind).toBe('manual_review');
  });

  it('always adds baseline crash checks without duplicating criterion checks', () => {
    const checks = compileScenarioChecks(
      scenario({ expect: ['Tidak ada HTTP 500', 'Tidak ada console error'] })
    );
    const no5xx = checks.filter((check) => check.kind === 'no_5xx');
    const consoleErrors = checks.filter((check) => check.kind === 'no_console_error');

    expect(no5xx).toHaveLength(1);
    expect(consoleErrors).toHaveLength(1);
    expect(checks.every((check) => Boolean(check.id))).toBe(true);
  });
});

describe('Deterministic Check Runtime', () => {
  const emptySteps: Step[] = [];

  it('evaluates telemetry and network-count checks without an LLM', async () => {
    const signals: Signal[] = [
      {
        id: 'sig-1',
        runId: 'run-check-1',
        type: 'console_error',
        message: 'Uncaught TypeError: boom',
        timestamp: new Date().toISOString(),
      },
    ];

    const checks = await evaluateCheckSpecs(
      [
        { kind: 'no_5xx', description: 'no 5xx' },
        { kind: 'no_console_error', description: 'no console errors' },
        {
          kind: 'network_count',
          description: 'only one order',
          method: 'POST',
          urlMatches: 'checkout',
          min: 1,
          max: 1,
        },
      ],
      {
        signals,
        steps: emptySteps,
        network: [
          networkEntry('POST', 'http://localhost:3002/api/checkout'),
          networkEntry('POST', 'http://localhost:3002/api/checkout'),
        ],
      }
    );

    expect(checks.find((check) => check.kind === 'no_5xx')?.result).toBe('met');
    expect(checks.find((check) => check.kind === 'no_console_error')?.result).toBe('violated');
    expect(checks.find((check) => check.kind === 'network_count')?.result).toBe('violated');
  });

  it('returns unknown for a max-only network check when the endpoint was never hit', async () => {
    const checks = await evaluateCheckSpecs(
      [
        {
          kind: 'network_count',
          description: 'no duplicate order',
          method: 'POST',
          urlMatches: 'checkout',
          max: 1,
        },
      ],
      { signals: [], steps: emptySteps, network: [] }
    );

    expect(checks[0].result).toBe('unknown');
    expect(checks[0].evidence).toContain('belum tereksekusi');
  });

  it('fails the verdict when a double-submit produces two checkout requests', async () => {
    const evalResult = await evaluateScenarioVerdict(
      scenario(),
      [],
      emptySteps,
      null,
      {
        network: [
          networkEntry('POST', 'http://localhost:3002/api/checkout'),
          networkEntry('POST', 'http://localhost:3002/api/checkout'),
        ],
      }
    );

    expect(evalResult.status).toBe('failed');
    expect(evalResult.verdict).toContain('Gagal:');
    expect(
      evalResult.checks.some(
        (check) => check.kind === 'network_count' && check.result === 'violated'
      )
    ).toBe(true);
  });

  it('passes the verdict when exactly one checkout request is observed', async () => {
    const evalResult = await evaluateScenarioVerdict(
      scenario(),
      [],
      emptySteps,
      null,
      {
        network: [networkEntry('POST', 'http://localhost:3002/api/checkout')],
      }
    );

    expect(evalResult.status).toBe('passed');
    expect(evalResult.verdict).toContain('Lulus');
  });
});

describe('Scenario-Scoped Regression Spec Export', () => {
  it('emits one test per scenario with deterministic assertions, not just a step dump', () => {
    const runId = `test-spec-${Date.now()}`;
    runsRepo.create({ id: runId, url: 'http://localhost:3002', personaId: 'gremlin' });

    const checkoutScenario = scenariosRepo.create(
      scenario({
        id: crypto.randomUUID(),
        runId,
        idx: 0,
        title: 'Checkout double submit',
        expect: ['Hanya 1 pesanan terbuat tanpa duplikasi order'],
      })
    );

    const visualScenario = scenariosRepo.create(
      scenario({
        id: crypto.randomUUID(),
        runId,
        idx: 1,
        title: 'Visual contrast audit',
        expect: [
          'Kontras teks memenuhi standar WCAG',
          'Tidak ada teks terpotong',
          'Total harga keranjang terhitung dengan akurat',
        ],
      })
    );

    const step1 = stepsRepo.create({
      id: crypto.randomUUID(),
      runId,
      scenarioId: checkoutScenario.id,
      stepNumber: 1,
      action: { type: 'navigate', url: 'http://localhost:3002' },
      thought: 'Open store',
      durationMs: 10,
    });
    const step2 = stepsRepo.create({
      id: crypto.randomUUID(),
      runId,
      scenarioId: checkoutScenario.id,
      stepNumber: 2,
      action: { type: 'double_click', selector: '#place-order' },
      thought: 'Double click checkout',
      durationMs: 20,
    });
    const step3 = stepsRepo.create({
      id: crypto.randomUUID(),
      runId,
      scenarioId: visualScenario.id,
      stepNumber: 3,
      action: { type: 'click', selector: '#footer' },
      thought: 'Inspect footer contrast',
      durationMs: 15,
    });

    const spec = exportRegressionSpec(
      runId,
      'http://localhost:3002',
      [step1, step2, step3],
      findingsRepo.listByRunId(runId),
      'desktop',
      [checkoutScenario, visualScenario]
    );

    expect(spec.split('  test(').length - 1).toBe(2);
    expect(spec).toContain('Checkout double submit');
    expect(spec).toContain('Visual contrast audit');
    expect(spec).toContain('matchingRequests_');
    expect(spec).toContain('toBeLessThanOrEqual(1)');
    expect(spec).toContain('auditContrastInPage');
    expect(spec).toContain('auditClippedTextInPage');
    expect(spec).toContain('clickWithDeadClickGuard');
    expect(spec).toContain("type: 'unverified'");

    runsRepo.delete(runId);
    storage.deleteRunDir(runId);
  });

  it('keeps legacy single-flow specs for manual sessions without scenarios', () => {
    const runId = `test-spec-legacy-${Date.now()}`;
    runsRepo.create({ id: runId, url: 'http://localhost:3002', personaId: 'gremlin' });

    const step = stepsRepo.create({
      id: crypto.randomUUID(),
      runId,
      stepNumber: 1,
      actor: 'human',
      action: { type: 'click', selector: '#apply-coupon' },
      thought: 'Manual click',
      durationMs: 10,
    });

    const spec = exportRegressionSpec(runId, 'http://localhost:3002', [step], [], 'desktop');

    expect(spec).toContain('[HUMAN CO-PILOT]: Click');
    expect(spec).toContain("locator('#apply-coupon').first().click()");
    expect(spec).toContain("expect(serverErrors, 'Server should not return HTTP 5xx errors')");

    runsRepo.delete(runId);
    storage.deleteRunDir(runId);
  });
});

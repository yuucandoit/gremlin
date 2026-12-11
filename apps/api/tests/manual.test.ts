import { describe, expect, it } from 'bun:test';
import { runsRepo } from '../src/db/repo/runs';
import { stepsRepo } from '../src/db/repo/steps';
import { exportRegressionSpec } from '../src/report/exportSpec';

describe('Manual Co-Pilot Session Backbone', () => {
  it('should persist a run with mode="manual"', () => {
    const runId = `manual-${Date.now()}`;
    const run = runsRepo.create({
      id: runId,
      url: 'http://localhost:3002',
      mode: 'manual',
      personaId: 'manual',
      viewport: 'desktop',
      maxSteps: 999,
      timeoutMs: 0,
      autoApprove: true,
    });

    const stored = runsRepo.getById(runId);
    expect(run.mode).toBe('manual');
    expect(stored?.mode).toBe('manual');
    expect(stored?.status).toBe('queued');

    runsRepo.delete(runId);
  });

  it('should generate a Playwright spec from human manual steps', () => {
    const runId = `manual-spec-${Date.now()}`;
    const steps = [
      {
        id: crypto.randomUUID(),
        runId,
        stepNumber: 1,
        actor: 'human' as const,
        action: { type: 'navigate' as const, url: 'http://localhost:3002' },
        thought: '[Manual Step] Membuka halaman target',
        durationMs: 100,
        timestamp: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        runId,
        stepNumber: 2,
        actor: 'human' as const,
        action: { type: 'click' as const, selector: '#btn-inc-qty-1' },
        thought: '[Manual Step] Klik elemen',
        durationMs: 50,
        timestamp: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        runId,
        stepNumber: 3,
        actor: 'human' as const,
        action: { type: 'type' as const, selector: '#input-coupon', text: 'WELCOME10' },
        thought: '[Manual Step] Mengetik kupon',
        durationMs: 80,
        timestamp: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        runId,
        stepNumber: 4,
        actor: 'human' as const,
        action: { type: 'select' as const, selector: '#qty-select', value: '2' },
        thought: '[Manual Step] Memilih qty',
        durationMs: 40,
        timestamp: new Date().toISOString(),
      },
    ];

    const spec = exportRegressionSpec(runId, 'http://localhost:3002', steps as any, [], 'desktop');
    expect(spec).toContain('[HUMAN CO-PILOT]: Navigate');
    expect(spec).toContain("locator('#btn-inc-qty-1').first().click()");
    expect(spec).toContain('WELCOME10');
    expect(spec).toContain("selectOption(\"2\")");
    expect(stepsRepo.listByRunId(runId)).toHaveLength(0);
  });

  it('should not leak manual steps into unrelated runs', () => {
    const runId = `manual-scope-${Date.now()}`;
    runsRepo.create({
      id: runId,
      url: 'http://localhost:3002',
      mode: 'manual',
      personaId: 'manual',
    });

    stepsRepo.create({
      id: crypto.randomUUID(),
      runId,
      stepNumber: 1,
      actor: 'human',
      action: { type: 'scroll', direction: 'down', amount: 400 },
      thought: '[Manual Step] Scroll down',
      durationMs: 10,
    });

    expect(stepsRepo.listByRunId(runId)).toHaveLength(1);
    expect(stepsRepo.listByRunId('other-run')).toHaveLength(0);
    runsRepo.delete(runId);
  });
});

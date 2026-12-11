import { describe, expect, it } from 'bun:test';
import type { RunReport } from '@gremlin/shared';
import { determineExitCode } from '../src/cli';

function reportWith(severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | null, newCount = 0): RunReport {
  return {
    run: { id: 'cli-test', status: 'completed' } as any,
    findings: severity
      ? ([{ id: 'f1', severity, category: 'functional', title: 'Test finding' }] as any)
      : [],
    regression: {
      summary: {
        total: severity ? 1 : 0,
        new: newCount,
        known: 0,
        regressed: 0,
        fixed: 0,
        newCritical: 0,
        newHigh: 0,
        regressedCritical: 0,
        regressedHigh: 0,
      },
    } as any,
    stats: {},
  } as any;
}

describe('Gremlin CI exit code policy', () => {
  it('fails only when findings meet the configured severity threshold', () => {
    expect(determineExitCode(reportWith('CRITICAL'), 'high')).toBe(1);
    expect(determineExitCode(reportWith('HIGH'), 'high')).toBe(1);
    expect(determineExitCode(reportWith('MEDIUM'), 'high')).toBe(0);
    expect(determineExitCode(reportWith('MEDIUM'), 'medium')).toBe(1);
    expect(determineExitCode(reportWith('LOW'), 'low')).toBe(1);
    expect(determineExitCode(reportWith('CRITICAL'), 'none')).toBe(0);
  });

  it('supports fail-on-new regression mode', () => {
    expect(determineExitCode(reportWith('LOW', 1), 'new')).toBe(1);
    expect(determineExitCode(reportWith('LOW', 0), 'new')).toBe(0);
  });

  it('returns infrastructure failure when the run did not complete', () => {
    const report = reportWith(null);
    report.run.status = 'failed';
    expect(determineExitCode(report, 'high')).toBe(2);
  });
});

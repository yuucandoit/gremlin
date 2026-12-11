import { describe, expect, it } from 'bun:test';
import { db } from '../src/db/client';
import { findingsRepo } from '../src/db/repo/findings';
import { runsRepo } from '../src/db/repo/runs';
import { regressionLedger } from '../src/report/ledger';
import { buildRunReport } from '../src/report/service';
import { buildJUnitReport } from '../src/reporters/junit';
import { buildSarifReport } from '../src/reporters/sarif';

function createFinding(runId: string, title: string, severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' = 'HIGH') {
  return findingsRepo.create({
    id: crypto.randomUUID(),
    runId,
    title,
    description: `${title} description`,
    severity,
    category: severity === 'CRITICAL' ? 'crash' : 'functional',
    reproductionSteps: ['1. Open app', '2. Trigger bug'],
    suggestedFix: 'Fix the underlying issue',
    firstDetectedStep: 1,
  });
}

describe('Regression Ledger', () => {
  it('tracks new, known, fixed, and regressed findings across runs', () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const titleA = `Ledger A ${suffix} HTTP 500 error`;
    const titleB = `Ledger B ${suffix} dead click`;

    const run1Id = `ledger-run1-${Date.now()}`;
    const run2Id = `ledger-run2-${Date.now()}`;
    const run3Id = `ledger-run3-${Date.now()}`;

    runsRepo.create({ id: run1Id, url: 'http://ledger.example', personaId: 'gremlin' });
    runsRepo.create({ id: run2Id, url: 'http://ledger.example', personaId: 'gremlin' });
    runsRepo.create({ id: run3Id, url: 'http://ledger.example', personaId: 'gremlin' });

    try {
      const a1 = createFinding(run1Id, titleA, 'HIGH');
      const b1 = createFinding(run1Id, titleB, 'MEDIUM');

      const first = regressionLedger.reconcileRun(run1Id, [a1, b1]);
      expect(first.summary.new).toBe(2);
      expect(first.summary.known).toBe(0);
      expect(first.summary.regressed).toBe(0);
      expect(first.findings.find((item) => item.finding.id === a1.id)?.lifecycle).toBe('new');

      runsRepo.updateStatus(run1Id, 'completed');

      const a2 = createFinding(run2Id, titleA, 'HIGH');
      const second = regressionLedger.reconcileRun(run2Id, [a2]);
      expect(second.summary.new).toBe(0);
      expect(second.summary.known).toBe(1);
      expect(second.summary.fixed).toBe(1);
      expect(second.fixed[0].fingerprint).toBe(b1.fingerprint);

      runsRepo.updateStatus(run2Id, 'completed');

      const b3 = createFinding(run3Id, titleB, 'MEDIUM');
      const third = regressionLedger.reconcileRun(run3Id, [b3]);
      expect(third.summary.regressed).toBe(1);
      expect(third.findings.find((item) => item.finding.id === b3.id)?.lifecycle).toBe('regressed');

      const entry = regressionLedger.get(b3.fingerprint!);
      expect(entry?.status).toBe('regressed');
      expect(entry?.occurrences).toBe(2);

      const report = buildRunReport(run3Id)!;
      expect(report.regression?.summary.regressed).toBe(1);

      const junit = buildJUnitReport(report);
      expect(junit).toContain('<failure');
      expect(junit).toContain('gremlin.regressedFindings');

      const sarif = JSON.parse(buildSarifReport(report));
      expect(sarif.version).toBe('2.1.0');
      expect(sarif.runs[0].results.length).toBe(1);
      expect(sarif.runs[0].results[0].partialFingerprints.gremlinFingerprint).toBe(
        b3.fingerprint
      );
      expect(sarif.runs[0].results[0].properties.lifecycle).toBe('regressed');
    } finally {
      const fingerprints = [titleA, titleB].map((title) =>
        findingsRepo
          .listByRunId(run1Id)
          .find((finding) => finding.title === title)?.fingerprint
      ).filter(Boolean) as string[];

      for (const fingerprint of fingerprints) {
        db.prepare('DELETE FROM finding_ledger WHERE fingerprint = ?').run(fingerprint);
      }
      runsRepo.delete(run1Id);
      runsRepo.delete(run2Id);
      runsRepo.delete(run3Id);
    }
  });
});

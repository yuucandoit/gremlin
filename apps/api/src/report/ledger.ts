import type {
  Finding,
  FindingCategory,
  FindingLedgerEntry,
  FindingLedgerStatus,
  RunRegressionDiff,
  RunRegressionFinding,
  RunRegressionSummary,
  Severity,
} from '@gremlin/shared';
import { db } from '../db/client';
import { findingsRepo } from '../db/repo/findings';
import { runsRepo } from '../db/repo/runs';
import { computeFindingFingerprint } from './fingerprint';

export function getProjectKey(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

function rowToEntry(row: any): FindingLedgerEntry {
  return {
    fingerprint: row.fingerprint,
    projectKey: row.projectKey,
    title: row.title,
    severity: row.severity as Severity,
    category: row.category as FindingCategory,
    status: row.status as FindingLedgerStatus,
    firstSeenRunId: row.firstSeenRunId,
    lastSeenRunId: row.lastSeenRunId,
    firstSeenAt: row.firstSeenAt,
    lastSeenAt: row.lastSeenAt,
    resolvedAt: row.resolvedAt || null,
    resolvedInRunId: row.resolvedInRunId || null,
    occurrences: row.occurrences,
    metadata: row.metadataJson ? JSON.parse(row.metadataJson) : undefined,
  };
}

const SELECT_LEDGER = `
  SELECT fingerprint, project_key as projectKey, title, severity, category, status,
         first_seen_run_id as firstSeenRunId, last_seen_run_id as lastSeenRunId,
         first_seen_at as firstSeenAt, last_seen_at as lastSeenAt,
         resolved_at as resolvedAt, resolved_in_run_id as resolvedInRunId,
         occurrences, metadata_json as metadataJson
  FROM finding_ledger
`;

function emptySummary(): RunRegressionSummary {
  return {
    total: 0,
    new: 0,
    known: 0,
    regressed: 0,
    fixed: 0,
    newCritical: 0,
    newHigh: 0,
    regressedCritical: 0,
    regressedHigh: 0,
  };
}

class RegressionLedger {
  list(projectKey?: string, status?: FindingLedgerStatus): FindingLedgerEntry[] {
    const where: string[] = [];
    const params: any[] = [];
    if (projectKey) {
      where.push('project_key = ?');
      params.push(projectKey);
    }
    if (status) {
      where.push('status = ?');
      params.push(status);
    }

    const rows = db
      .prepare(
        `${SELECT_LEDGER} ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY last_seen_at DESC`
      )
      .all(...params) as any[];

    return rows.map(rowToEntry);
  }

  get(fingerprint: string): FindingLedgerEntry | null {
    const row = db.prepare(`${SELECT_LEDGER} WHERE fingerprint = ?`).get(fingerprint) as any;
    return row ? rowToEntry(row) : null;
  }

  updateStatus(fingerprint: string, status: FindingLedgerStatus): FindingLedgerEntry | null {
    const existing = this.get(fingerprint);
    if (!existing) return null;

    const resolved = status === 'fixed' || status === 'false_positive' || status === 'wontfix';
    db.prepare(`
      UPDATE finding_ledger
      SET status = $status,
          resolved_at = $resolvedAt,
          resolved_in_run_id = $resolvedInRunId
      WHERE fingerprint = $fingerprint
    `).run({
      $fingerprint: fingerprint,
      $status: status,
      $resolvedAt: resolved ? existing.resolvedAt || new Date().toISOString() : null,
      $resolvedInRunId: resolved ? existing.resolvedInRunId || null : null,
    });

    return this.get(fingerprint);
  }

  /**
   * Ingest a run's findings exactly once, update the cross-run ledger, and mark
   * previously-open defects as fixed when they disappear from the next run.
   */
  reconcileRun(runId: string, findings: Finding[]): RunRegressionDiff {
    const run = runsRepo.getById(runId);
    if (!run) {
      return {
        runId,
        projectKey: '',
        summary: emptySummary(),
        findings: [],
        fixed: [],
      };
    }

    const projectKey = getProjectKey(run.url);
    const seen = new Set<string>();

    for (const finding of findings) {
      const fingerprint =
        finding.fingerprint ||
        computeFindingFingerprint({
          title: finding.title,
          category: finding.category,
          description: finding.description,
        });
      seen.add(fingerprint);

      const occurrence = db
        .prepare(
          `INSERT OR IGNORE INTO finding_occurrences (run_id, fingerprint, finding_id)
           VALUES (?, ?, ?)`
        )
        .run(runId, fingerprint, finding.id);

      // Already ingested for this run (idempotent for retries/manual finish).
      if (occurrence.changes === 0) continue;

      const existing = this.get(fingerprint);
      const now = new Date().toISOString();

      if (!existing) {
        db.prepare(`
          INSERT INTO finding_ledger (
            fingerprint, project_key, title, severity, category, status,
            first_seen_run_id, last_seen_run_id, first_seen_at, last_seen_at,
            resolved_at, resolved_in_run_id, occurrences, metadata_json
          ) VALUES (
            $fingerprint, $projectKey, $title, $severity, $category, 'open',
            $runId, $runId, $now, $now, NULL, NULL, 1, $metadataJson
          )
        `).run({
          $fingerprint: fingerprint,
          $projectKey: projectKey,
          $title: finding.title,
          $severity: finding.severity,
          $category: finding.category,
          $runId: runId,
          $now: now,
          $metadataJson: JSON.stringify({ scenarioId: finding.scenarioId || null }),
        });
        continue;
      }

      const nextStatus: FindingLedgerStatus =
        existing.status === 'fixed' || existing.status === 'regressed'
          ? 'regressed'
          : existing.status;

      db.prepare(`
        UPDATE finding_ledger
        SET title = $title,
            severity = $severity,
            category = $category,
            status = $status,
            last_seen_run_id = $runId,
            last_seen_at = $now,
            resolved_at = $resolvedAt,
            resolved_in_run_id = $resolvedInRunId,
            occurrences = occurrences + 1,
            metadata_json = $metadataJson
        WHERE fingerprint = $fingerprint
      `).run({
        $fingerprint: fingerprint,
        $title: finding.title,
        $severity: finding.severity,
        $category: finding.category,
        $status: nextStatus,
        $runId: runId,
        $now: now,
        $resolvedAt: nextStatus === 'regressed' ? null : existing.resolvedAt || null,
        $resolvedInRunId: nextStatus === 'regressed' ? null : existing.resolvedInRunId || null,
        $metadataJson: JSON.stringify({ scenarioId: finding.scenarioId || null }),
      });
    }

    // Conservative fixed detection: only defects seen in the immediately
    // previous completed run of the same project can be marked fixed.
    const previousRun = runsRepo
      .list(500)
      .find(
        (candidate) =>
          candidate.id !== runId &&
          candidate.status === 'completed' &&
          getProjectKey(candidate.url) === projectKey &&
          String(candidate.createdAt) <= String(run.createdAt)
      );

    if (previousRun) {
      const rows = db
        .prepare(
          `${SELECT_LEDGER}
           WHERE project_key = ?
             AND last_seen_run_id = ?
             AND status IN ('open', 'regressed', 'triaged')`
        )
        .all(projectKey, previousRun.id) as any[];

      const now = new Date().toISOString();
      for (const row of rows) {
        if (seen.has(row.fingerprint)) continue;
        db.prepare(`
          UPDATE finding_ledger
          SET status = 'fixed',
              resolved_at = $now,
              resolved_in_run_id = $runId
          WHERE fingerprint = $fingerprint
        `).run({
          $fingerprint: row.fingerprint,
          $now: now,
          $runId: runId,
        });
      }
    }

    return this.getRunDiff(runId);
  }

  getRunDiff(runId: string, baselineRunId?: string | null): RunRegressionDiff {
    const run = runsRepo.getById(runId);
    if (!run) {
      return {
        runId,
        projectKey: '',
        baselineRunId: baselineRunId || null,
        summary: emptySummary(),
        findings: [],
        fixed: [],
      };
    }

    const projectKey = getProjectKey(run.url);
    const findings = findingsRepo.listByRunId(runId);
    const baselineFingerprints = baselineRunId
      ? new Set(
          findingsRepo
            .listByRunId(baselineRunId)
            .map((finding) =>
              finding.fingerprint ||
              computeFindingFingerprint({ title: finding.title, category: finding.category })
            )
        )
      : null;

    const runFindings: RunRegressionFinding[] = [];

    for (const finding of findings) {
      const fingerprint =
        finding.fingerprint ||
        computeFindingFingerprint({
          title: finding.title,
          category: finding.category,
          description: finding.description,
        });

      let ledger = this.get(fingerprint);
      if (!ledger) {
        // Backward compatibility for runs created before the ledger existed.
        ledger = {
          fingerprint,
          projectKey,
          title: finding.title,
          severity: finding.severity,
          category: finding.category,
          status: 'open',
          firstSeenRunId: runId,
          lastSeenRunId: runId,
          firstSeenAt: finding.timestamp,
          lastSeenAt: finding.timestamp,
          resolvedAt: null,
          resolvedInRunId: null,
          occurrences: 1,
        };
      }

      let lifecycle: RunRegressionFinding['lifecycle'];
      if (baselineFingerprints) {
        if (!baselineFingerprints.has(fingerprint)) lifecycle = 'new';
        else if (ledger.status === 'regressed' && ledger.lastSeenRunId === runId) lifecycle = 'regressed';
        else lifecycle = 'known';
      } else if (ledger.firstSeenRunId === runId) {
        lifecycle = 'new';
      } else if (ledger.status === 'regressed' && ledger.lastSeenRunId === runId) {
        lifecycle = 'regressed';
      } else {
        lifecycle = 'known';
      }

      runFindings.push({ finding, fingerprint, lifecycle, ledger });
    }

    const fixed = baselineFingerprints
      ? this.list(projectKey).filter(
          (entry) =>
            baselineFingerprints.has(entry.fingerprint) &&
            !runFindings.some((item) => item.fingerprint === entry.fingerprint)
        )
      : this.list(projectKey).filter((entry) => entry.resolvedInRunId === runId);

    const summary = emptySummary();
    summary.total = runFindings.length;
    for (const item of runFindings) {
      summary[item.lifecycle] += 1;
      if (item.lifecycle === 'new' && item.ledger.severity === 'CRITICAL') summary.newCritical += 1;
      if (item.lifecycle === 'new' && item.ledger.severity === 'HIGH') summary.newHigh += 1;
      if (item.lifecycle === 'regressed' && item.ledger.severity === 'CRITICAL') summary.regressedCritical += 1;
      if (item.lifecycle === 'regressed' && item.ledger.severity === 'HIGH') summary.regressedHigh += 1;
    }
    summary.fixed = fixed.length;

    return {
      runId,
      projectKey,
      baselineRunId: baselineRunId || null,
      summary,
      findings: runFindings,
      fixed,
    };
  }
}

export const regressionLedger = new RegressionLedger();

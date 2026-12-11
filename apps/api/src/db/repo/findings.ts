import type { Finding, FindingCategory, Severity, VisualBoundingBox } from '@gremlin/shared';
import { db } from '../client';
import { computeFindingFingerprint } from '../../report/fingerprint';

export interface CreateFindingInput {
  id: string;
  runId: string;
  scenarioId?: string | null;
  title: string;
  description: string;
  severity: Severity;
  category: FindingCategory;
  reproductionSteps: string[];
  suggestedFix: string;
  fingerprint?: string;
  firstDetectedStep: number;
  annotatedScreenshotPath?: string | null;
  visualBoundingBox?: VisualBoundingBox | null;
  evidence?: Record<string, any>;
}

export const findingsRepo = {
  create(input: CreateFindingInput): Finding {
    const fingerprint =
      input.fingerprint ||
      computeFindingFingerprint({
        title: input.title,
        category: input.category,
        description: input.description,
      });

    db.prepare(`
      INSERT INTO findings (id, run_id, scenario_id, title, description, severity, category, reproduction_steps_json, suggested_fix, fingerprint, first_detected_step, annotated_screenshot_path, visual_bbox_json, evidence_json, created_at)
      VALUES ($id, $runId, $scenarioId, $title, $description, $severity, $category, $reproductionStepsJson, $suggestedFix, $fingerprint, $firstDetectedStep, $annotatedScreenshotPath, $visualBboxJson, $evidenceJson, datetime('now'))
    `).run({
      $id: input.id,
      $runId: input.runId,
      $scenarioId: input.scenarioId ?? null,
      $title: input.title,
      $description: input.description,
      $severity: input.severity,
      $category: input.category,
      $reproductionStepsJson: JSON.stringify(input.reproductionSteps),
      $suggestedFix: input.suggestedFix,
      $fingerprint: fingerprint,
      $firstDetectedStep: input.firstDetectedStep,
      $annotatedScreenshotPath: input.annotatedScreenshotPath ?? null,
      $visualBboxJson: input.visualBoundingBox ? JSON.stringify(input.visualBoundingBox) : null,
      $evidenceJson: input.evidence ? JSON.stringify(input.evidence) : null,
    });

    return findingsRepo.getById(input.id)!;
  },

  getById(id: string): Finding | null {
    const row = db
      .prepare(
        `SELECT id, run_id as runId, scenario_id as scenarioId, title, description, severity, category,
                reproduction_steps_json as reproductionStepsJson, suggested_fix as suggestedFix,
                fingerprint, first_detected_step as firstDetectedStep, annotated_screenshot_path as annotatedScreenshotPath,
                visual_bbox_json as visualBboxJson, evidence_json as evidenceJson,
                created_at as timestamp
         FROM findings WHERE id = ?`
      )
      .get(id) as any;

    if (!row) return null;

    return {
      id: row.id,
      runId: row.runId,
      scenarioId: row.scenarioId || null,
      title: row.title,
      description: row.description,
      severity: row.severity,
      category: row.category,
      reproductionSteps: JSON.parse(row.reproductionStepsJson),
      suggestedFix: row.suggestedFix,
      fingerprint: row.fingerprint || undefined,
      firstDetectedStep: row.firstDetectedStep,
      annotatedScreenshotPath: row.annotatedScreenshotPath,
      visualBoundingBox: row.visualBboxJson ? JSON.parse(row.visualBboxJson) : undefined,
      evidence: row.evidenceJson ? JSON.parse(row.evidenceJson) : undefined,
      timestamp: row.timestamp,
    };
  },

  listByRunId(runId: string): Finding[] {
    const rows = db
      .prepare(
        `SELECT id, run_id as runId, scenario_id as scenarioId, title, description, severity, category,
                reproduction_steps_json as reproductionStepsJson, suggested_fix as suggestedFix,
                fingerprint, first_detected_step as firstDetectedStep, annotated_screenshot_path as annotatedScreenshotPath,
                visual_bbox_json as visualBboxJson, evidence_json as evidenceJson,
                created_at as timestamp
         FROM findings WHERE run_id = ? ORDER BY
          CASE severity
            WHEN 'CRITICAL' THEN 1
            WHEN 'HIGH' THEN 2
            WHEN 'MEDIUM' THEN 3
            WHEN 'LOW' THEN 4
            ELSE 5
          END ASC`
      )
      .all(runId) as any[];

    return rows.map((row) => ({
      id: row.id,
      runId: row.runId,
      scenarioId: row.scenarioId || null,
      title: row.title,
      description: row.description,
      severity: row.severity,
      category: row.category,
      reproductionSteps: JSON.parse(row.reproductionStepsJson),
      suggestedFix: row.suggestedFix,
      fingerprint: row.fingerprint || undefined,
      firstDetectedStep: row.firstDetectedStep,
      annotatedScreenshotPath: row.annotatedScreenshotPath,
      visualBoundingBox: row.visualBboxJson ? JSON.parse(row.visualBboxJson) : undefined,
      evidence: row.evidenceJson ? JSON.parse(row.evidenceJson) : undefined,
      timestamp: row.timestamp,
    }));
  },

  clearByRunId(runId: string): void {
    db.prepare('DELETE FROM findings WHERE run_id = ?').run(runId);
  },
};

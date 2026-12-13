import type { RunReport } from '@gremlin/shared';
import { existsSync, readFileSync } from 'node:fs';
import { getPersona } from '../agent/personas';
import { findingsRepo } from '../db/repo/findings';
import { runsRepo } from '../db/repo/runs';
import { scenariosRepo } from '../db/repo/scenarios';
import { signalsRepo } from '../db/repo/signals';
import { stepsRepo } from '../db/repo/steps';
import { storage } from '../lib/storage';
import { llmClient } from '../llm/client';
import { regressionLedger } from './ledger';

export function buildRunReport(runId: string, baselineRunId?: string | null): RunReport | null {
  const run = runsRepo.getById(runId);
  if (!run) return null;

  const persona = getPersona(run.personaId);
  const steps = stepsRepo.listByRunId(runId);
  const signals = signalsRepo.listByRunId(runId);
  const findings = findingsRepo.listByRunId(runId);
  const scenarios = scenariosRepo.listByRunId(runId);
  const coverage = scenariosRepo.getCoverage(runId);

  let regressionSpec = '';
  const specPath = storage.getRegressionSpecPath(runId);
  if (existsSync(specPath)) {
    regressionSpec = readFileSync(specPath, 'utf-8');
  }

  const durationMs = steps.reduce((acc, step) => acc + (step.durationMs || 0), 0);

  return {
    run,
    persona,
    scenarios,
    coverage,
    steps,
    signals,
    findings,
    regressionSpec,
    regression: regressionLedger.getRunDiff(runId, baselineRunId),
    aiEngine: {
      mode: llmClient.hasLLMConfigured() ? 'llm' : 'heuristic_fallback',
      model: llmClient.getModelName(),
      verdictEngine: 'deterministic_checkspec',
    },
    stats: {
      durationMs,
      totalSteps: steps.length,
      totalSignals: signals.length,
      totalFindings: findings.length,
      criticalCount: findings.filter((finding) => finding.severity === 'CRITICAL').length,
      highCount: findings.filter((finding) => finding.severity === 'HIGH').length,
      mediumCount: findings.filter((finding) => finding.severity === 'MEDIUM').length,
      lowCount: findings.filter((finding) => finding.severity === 'LOW').length,
      visualCount: findings.filter((finding) => finding.category === 'visual').length,
    },
  };
}

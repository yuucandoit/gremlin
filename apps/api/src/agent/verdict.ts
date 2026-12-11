import type { Scenario, Signal, Step, VerdictCheck } from '@gremlin/shared';
import type { Page } from 'playwright';
import { compileScenarioChecks } from '../checks/compiler';
import { evaluateCheckSpecs, type CheckRuntimeContext } from '../checks/runtime';
import type { NetworkEntry } from '../checks/networkRecorder';

export interface VerdictRuntime {
  page?: Page;
  network?: NetworkEntry[];
}

export interface VerdictEvaluation {
  status: 'passed' | 'failed' | 'inconclusive';
  verdict: string;
  checks: VerdictCheck[];
}

/**
 * Deterministic Honest Verdict Engine.
 *
 * Natural-language expectations are compiled into CheckSpecs first, then the
 * deterministic runner decides met/violated/unknown. The LLM is deliberately
 * not allowed to certify a pass; it may only help author checks elsewhere.
 */
export async function evaluateScenarioVerdict(
  scenario: Scenario,
  scenarioSignals: Signal[],
  scenarioSteps: Step[],
  _screenshotPath?: string | null,
  runtime: VerdictRuntime = {}
): Promise<VerdictEvaluation> {
  const checkSpecs = compileScenarioChecks(scenario);
  const context: CheckRuntimeContext = {
    page: runtime.page,
    network: runtime.network || [],
    signals: scenarioSignals,
    steps: scenarioSteps,
  };

  const checks = await evaluateCheckSpecs(checkSpecs, context);

  const violated = checks.filter((check) => check.result === 'violated');
  const unknown = checks.filter((check) => check.result === 'unknown');
  const allMet = checks.length > 0 && checks.every((check) => check.result === 'met');

  let status: 'passed' | 'failed' | 'inconclusive';
  let verdict: string;

  if (violated.length > 0) {
    status = 'failed';
    verdict = `Gagal: ${violated
      .map((check) => `${check.criterion} (${check.evidence || 'kriteria terlanggar'})`)
      .join('; ')}`;
  } else if (allMet) {
    status = 'passed';
    verdict = `Lulus: Semua ${checks.length} kriteria deterministik terverifikasi terpenuhi.`;
  } else {
    status = 'inconclusive';
    verdict = `Belum terverifikasi: ${unknown
      .map((check) => check.criterion)
      .join(', ')} memerlukan verifikasi lanjutan.`;
  }

  return {
    status,
    verdict,
    checks,
  };
}

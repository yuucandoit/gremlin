import type { Scenario, Step } from '@gremlin/shared';
import { storage } from '../lib/storage';
import { exportRegressionSpec } from '../report/exportSpec';
import { verifySpec, type ExpectedFailurePatterns } from './specVerifier';

export interface MinimizeStepsOptions {
  runId: string;
  scenario: Scenario;
  steps: Step[];
  targetUrl: string;
  expectedFailurePatterns: ExpectedFailurePatterns;
  maxIterations?: number;
  timeoutMs?: number;
}

export interface MinimizeStepsResult {
  minimized: boolean;
  reason?: string;
  originalStepCount: number;
  minimalStepCount: number;
  iterations: number;
  minimalSteps: Step[];
  minimalSpecPath?: string;
  evidence: string;
}

async function candidateStillFails(
  options: MinimizeStepsOptions,
  candidate: Step[],
  iteration: number
): Promise<boolean> {
  const syntheticRunId = `${options.runId}-min-${iteration}-${Date.now()}`;

  try {
    exportRegressionSpec(
      syntheticRunId,
      options.targetUrl,
      candidate,
      [],
      options.scenario.viewport,
      [options.scenario]
    );

    const verification = await verifySpec({
      runId: syntheticRunId,
      repeats: 1,
      timeoutMs: options.timeoutMs ?? 15000,
      expectedFailurePatterns: options.expectedFailurePatterns,
    });

    return (
      verification.summary.verifiedFailures > 0 &&
      verification.summary.invalidFailures === 0 &&
      verification.summary.flaky === 0 &&
      verification.summary.infrastructureErrors === 0
    );
  } finally {
    storage.deleteRunDir(syntheticRunId);
  }
}

/**
 * Delta-debug a scenario's recorded steps until only the actions needed to
 * reproduce the failure remain. The generated `minimal-repro.spec.ts` is the
 * artifact a human can actually review and attach to a bug report.
 */
export async function minimizeSteps(options: MinimizeStepsOptions): Promise<MinimizeStepsResult> {
  const maxIterations = options.maxIterations ?? 12;
  let iterations = 0;

  // Baseline: the full sequence must reproduce the failure before we minimize.
  const baselineFails = await candidateStillFails(options, options.steps, iterations++);
  if (!baselineFails) {
    return {
      minimized: false,
      reason: 'Full step sequence did not reproduce the expected failure.',
      originalStepCount: options.steps.length,
      minimalStepCount: options.steps.length,
      iterations,
      minimalSteps: options.steps,
      evidence: 'Baseline verification failed: no verified failure matched the expected pattern.',
    };
  }

  let current = [...options.steps];
  let granularity = 2;

  // ddmin-style chunk removal. We keep the relative order of remaining steps.
  while (current.length > 0 && iterations < maxIterations) {
    const chunkSize = Math.max(1, Math.ceil(current.length / granularity));
    let reduced = false;

    for (let start = 0; start < current.length && iterations < maxIterations; start += chunkSize) {
      const candidate = [
        ...current.slice(0, start),
        ...current.slice(start + chunkSize),
      ];

      if (candidate.length === current.length) continue;

      const fails = await candidateStillFails(options, candidate, iterations++);
      if (fails) {
        current = candidate;
        granularity = Math.max(2, granularity - 1);
        reduced = true;
        break;
      }
    }

    if (!reduced) {
      if (granularity >= current.length) break;
      granularity = Math.min(current.length, granularity * 2);
    }
  }

  const minimalRunId = `${options.runId}-minimal-${Date.now()}`;
  let minimalSpecPath: string | undefined;

  try {
    const minimalSpec = exportRegressionSpec(
      minimalRunId,
      options.targetUrl,
      current,
      [],
      options.scenario.viewport,
      [options.scenario]
    );
    minimalSpecPath = storage.saveMinimalSpec(options.runId, minimalSpec);
  } finally {
    storage.deleteRunDir(minimalRunId);
  }

  return {
    minimized: current.length < options.steps.length,
    originalStepCount: options.steps.length,
    minimalStepCount: current.length,
    iterations,
    minimalSteps: current,
    minimalSpecPath,
    evidence:
      `Original steps=${options.steps.length}; minimal steps=${current.length}; ` +
      `iterations=${iterations}; maxIterations=${maxIterations}.`,
  };
}

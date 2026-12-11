import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { storage } from '../lib/storage';

export type TestOutcomeStatus =
  | 'passed'
  | 'failed'
  | 'timedOut'
  | 'skipped'
  | 'interrupted'
  | 'unknown';

export type TestVerificationOutcome =
  | 'verified-failure'
  | 'unexpected-pass'
  | 'verified-pass'
  | 'invalid-failure'
  | 'flaky'
  | 'skipped'
  | 'infrastructure-error';

export interface PlaywrightTestOutcome {
  title: string;
  status: TestOutcomeStatus;
  durationMs: number;
  errorMessages: string[];
}

export interface PlaywrightRunResult {
  exitCode: number;
  durationMs: number;
  tests: PlaywrightTestOutcome[];
  jsonPath: string | null;
  stdout: string;
  stderr: string;
  infrastructureError?: string;
}

export interface TestVerification {
  title: string;
  outcome: TestVerificationOutcome;
  statuses: TestOutcomeStatus[];
  failureMatched: boolean;
  errors: string[];
  firstError?: string;
}

export interface SpecVerificationSummary {
  total: number;
  verifiedFailures: number;
  unexpectedPasses: number;
  verifiedPasses: number;
  invalidFailures: number;
  flaky: number;
  skipped: number;
  infrastructureErrors: number;
}

export interface SpecVerificationResult {
  runId: string;
  specPath: string;
  repeats: number;
  targetUrl?: string;
  tests: TestVerification[];
  summary: SpecVerificationSummary;
  verified: boolean;
  evidence: string;
  artifacts: {
    specPath: string;
    jsonPaths: string[];
    stdoutPaths: string[];
    stderrPaths: string[];
  };
}

export type ExpectedFailurePatterns = string[] | Record<string, string[]>;

export interface VerifySpecOptions {
  runId: string;
  specPath?: string;
  repeats?: number;
  timeoutMs?: number;
  processTimeoutMs?: number;
  expectedFailurePatterns?: ExpectedFailurePatterns;
  /** Used with `targetUrl` to rewrite the generated spec before verification. */
  sourceUrl?: string;
  /** Optional fixed/staging URL. The spec's sourceUrl is rewritten to this URL. */
  targetUrl?: string;
  outputDirName?: string;
}

const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

function stripAnsi(value: string): string {
  return value.replace(ANSI_PATTERN, '');
}

function tail(value: string, max = 6000): string {
  return value.length > max ? value.slice(value.length - max) : value;
}

function getPlaywrightCliPath(): string {
  return resolve(import.meta.dir, '../../../../node_modules/@playwright/test/cli.js');
}

function collectTests(suite: any, output: PlaywrightTestOutcome[]): void {
  for (const spec of suite.specs || []) {
    for (const test of spec.tests || []) {
      const results = test.results || [];
      const last = results[results.length - 1] || {};
      const errors = [
        last.error?.message,
        ...(last.errors || []).map((error: any) => error?.message),
      ]
        .filter(Boolean)
        .map((message: string) => stripAnsi(message));

      output.push({
        title: spec.title || test.title || 'Unnamed test',
        status: (last.status || 'unknown') as TestOutcomeStatus,
        durationMs: last.duration || 0,
        errorMessages: [...new Set(errors)],
      });
    }
  }

  for (const child of suite.suites || []) collectTests(child, output);
}

function readPlaywrightJson(jsonPath: string): PlaywrightTestOutcome[] {
  const data = JSON.parse(readFileSync(jsonPath, 'utf-8'));
  const tests: PlaywrightTestOutcome[] = [];
  for (const suite of data.suites || []) collectTests(suite, tests);
  return tests;
}

async function spawnPlaywright(
  configPath: string,
  jsonPath: string,
  cwd: string,
  timeoutMs: number
): Promise<{ exitCode: number; durationMs: number; stdout: string; stderr: string; timedOut: boolean }> {
  const startedAt = Date.now();
  const cliPath = getPlaywrightCliPath();

  if (!existsSync(cliPath)) {
    return {
      exitCode: -1,
      durationMs: 0,
      stdout: '',
      stderr: `Playwright CLI tidak ditemukan di ${cliPath}. Jalankan 'bun install'.`,
      timedOut: false,
    };
  }

  return await new Promise((resolvePromise) => {
    const nodeBin = process.env.GREMLIN_NODE_BIN || 'node';
    const child = spawn(nodeBin, [cliPath, 'test', '--config', configPath], {
      cwd,
      env: {
        ...process.env,
        PLAYWRIGHT_JSON_OUTPUT_NAME: jsonPath,
        CI: '1',
        FORCE_COLOR: '0',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (timedOut: boolean, forcedExitCode?: number) => {
      if (settled) return;
      settled = true;
      resolvePromise({
        exitCode: forcedExitCode ?? (child.exitCode ?? -1),
        durationMs: Date.now() - startedAt,
        stdout: tail(stdout),
        stderr: tail(stderr),
        timedOut,
      });
    };

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(true, 124);
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      stderr += `\n${err.message}`;
      clearTimeout(timer);
      finish(false, -1);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      finish(false, code ?? -1);
    });
  });
}

function expectedPatternsFor(
  title: string,
  expected: ExpectedFailurePatterns | undefined
): { mode: 'any' | 'must-match' | 'expect-pass'; patterns: string[] } {
  if (!expected) return { mode: 'any', patterns: [] };
  if (Array.isArray(expected)) {
    return expected.length > 0
      ? { mode: 'must-match', patterns: expected }
      : { mode: 'any', patterns: [] };
  }
  if (Object.prototype.hasOwnProperty.call(expected, title)) {
    const patterns = expected[title] || [];
    return patterns.length > 0
      ? { mode: 'must-match', patterns }
      : { mode: 'expect-pass', patterns: [] };
  }
  return { mode: 'expect-pass', patterns: [] };
}

function matchesAny(message: string, patterns: string[]): boolean {
  const lower = message.toLowerCase();
  return patterns.some((pattern) => lower.includes(pattern.toLowerCase()));
}

function summarize(tests: TestVerification[]): SpecVerificationSummary {
  return {
    total: tests.length,
    verifiedFailures: tests.filter((test) => test.outcome === 'verified-failure').length,
    unexpectedPasses: tests.filter((test) => test.outcome === 'unexpected-pass').length,
    verifiedPasses: tests.filter((test) => test.outcome === 'verified-pass').length,
    invalidFailures: tests.filter((test) => test.outcome === 'invalid-failure').length,
    flaky: tests.filter((test) => test.outcome === 'flaky').length,
    skipped: tests.filter((test) => test.outcome === 'skipped').length,
    infrastructureErrors: tests.filter((test) => test.outcome === 'infrastructure-error').length,
  };
}

/**
 * Run a generated Playwright spec repeatedly and classify each test as:
 * - verified-failure: stable failure matching the expected bug
 * - verified-pass: stable pass (used for benchmark controls)
 * - unexpected-pass: expected to fail but passed (bug not reproduced)
 * - invalid-failure: failed for a reason we did not expect (bad selector, infra)
 * - flaky: passed and failed across repeats
 */
export async function verifySpec(options: VerifySpecOptions): Promise<SpecVerificationResult> {
  const runId = options.runId;
  const repeats = Math.max(1, options.repeats ?? 2);
  const timeoutMs = options.timeoutMs ?? 15000;
  const processTimeoutMs = options.processTimeoutMs ?? (timeoutMs * 12 + 15000);
  const specPath = options.specPath || storage.getRegressionSpecPath(runId);

  if (!existsSync(specPath)) {
    throw new Error(`Regression spec not found: ${specPath}`);
  }

  let specContent = readFileSync(specPath, 'utf-8');
  if (options.targetUrl) {
    if (!options.sourceUrl) {
      throw new Error('sourceUrl is required when targetUrl is provided');
    }
    specContent = specContent.split(options.sourceUrl).join(options.targetUrl);
  }

  const root = join(
    storage.getRunDir(runId),
    'verification',
    options.outputDirName || `run-${Date.now()}`
  );
  mkdirSync(root, { recursive: true });

  const jsonPaths: string[] = [];
  const stdoutPaths: string[] = [];
  const stderrPaths: string[] = [];
  const runs: PlaywrightRunResult[] = [];

  const repoRoot = resolve(import.meta.dir, '../../../..');

  for (let repeat = 1; repeat <= repeats; repeat++) {
    const dir = join(root, `repeat-${repeat}`);
    mkdirSync(dir, { recursive: true });

    const repeatSpecPath = join(dir, 'regression.spec.ts');
    writeFileSync(repeatSpecPath, specContent, 'utf-8');

    const configPath = join(dir, 'playwright.config.ts');
    writeFileSync(
      configPath,
      `import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'regression.spec.ts',
  timeout: ${timeoutMs},
  workers: 1,
  retries: 0,
  reporter: [['json']],
  outputDir: './test-results',
  use: { headless: true },
});
`,
      'utf-8'
    );

    const jsonPath = join(dir, 'results.json');
    const spawnResult = await spawnPlaywright(configPath, jsonPath, repoRoot, processTimeoutMs);

    const stdoutPath = join(dir, 'stdout.log');
    const stderrPath = join(dir, 'stderr.log');
    writeFileSync(stdoutPath, spawnResult.stdout, 'utf-8');
    writeFileSync(stderrPath, spawnResult.stderr, 'utf-8');
    stdoutPaths.push(stdoutPath);
    stderrPaths.push(stderrPath);

    let tests: PlaywrightTestOutcome[] = [];
    let infrastructureError: string | undefined;

    if (spawnResult.timedOut) {
      infrastructureError = `Playwright run timed out after ${processTimeoutMs}ms.`;
    } else if (!existsSync(jsonPath)) {
      infrastructureError =
        `Playwright JSON report not found. Exit code ${spawnResult.exitCode}. ` +
        (spawnResult.stderr || spawnResult.stdout || 'No output.').slice(0, 800);
    } else {
      try {
        tests = readPlaywrightJson(jsonPath);
        jsonPaths.push(jsonPath);
        if (tests.length === 0) {
          infrastructureError = 'Playwright report contained zero tests.';
        }
      } catch (err: any) {
        infrastructureError = `Failed to parse Playwright JSON: ${err?.message || String(err)}`;
      }
    }

    runs.push({
      exitCode: spawnResult.exitCode,
      durationMs: spawnResult.durationMs,
      tests,
      jsonPath: existsSync(jsonPath) ? jsonPath : null,
      stdout: spawnResult.stdout,
      stderr: spawnResult.stderr,
      infrastructureError,
    });
  }

  const titles: string[] = [];
  for (const run of runs) {
    for (const test of run.tests) {
      if (!titles.includes(test.title)) titles.push(test.title);
    }
  }

  const verifications: TestVerification[] = titles.map((title) => {
    const statuses = runs.map(
      (run) => run.tests.find((test) => test.title === title)?.status || 'unknown'
    );
    const errors = runs
      .flatMap((run) => run.tests.find((test) => test.title === title)?.errorMessages || [])
      .filter(Boolean);

    const expected = expectedPatternsFor(title, options.expectedFailurePatterns);
    const failed = statuses.filter((status) => status === 'failed' || status === 'timedOut');
    const passed = statuses.filter((status) => status === 'passed');
    const skipped = statuses.every((status) => status === 'skipped');
    const allFailed = failed.length === statuses.length && failed.length > 0;
    const allPassed = passed.length === statuses.length && passed.length > 0;
    const mixed = failed.length > 0 && passed.length > 0;

    let outcome: TestVerificationOutcome;
    let failureMatched = false;

    if (skipped) {
      outcome = 'skipped';
    } else if (runs.some((run) => run.infrastructureError && run.tests.length === 0)) {
      outcome = 'infrastructure-error';
    } else if (mixed) {
      outcome = 'flaky';
      failureMatched = failed.length > 0;
    } else if (allPassed) {
      outcome = expected.mode === 'must-match' ? 'unexpected-pass' : 'verified-pass';
    } else if (allFailed) {
      failureMatched =
        expected.mode === 'any' ||
        (expected.mode === 'must-match' && matchesAny(errors.join('\n'), expected.patterns));
      outcome = failureMatched ? 'verified-failure' : 'invalid-failure';
    } else {
      outcome = 'infrastructure-error';
    }

    return {
      title,
      outcome,
      statuses,
      failureMatched,
      errors: [...new Set(errors)].slice(0, 10),
      firstError: errors[0],
    };
  });

  const summary = summarize(verifications);
  const verified =
    summary.verifiedFailures > 0 &&
    summary.invalidFailures === 0 &&
    summary.flaky === 0 &&
    summary.infrastructureErrors === 0;

  const evidence =
    `Repeats=${repeats}; total=${summary.total}; verifiedFailures=${summary.verifiedFailures}; ` +
    `verifiedPasses=${summary.verifiedPasses}; unexpectedPasses=${summary.unexpectedPasses}; ` +
    `invalidFailures=${summary.invalidFailures}; flaky=${summary.flaky}; ` +
    `infrastructureErrors=${summary.infrastructureErrors}`;

  return {
    runId,
    specPath,
    repeats,
    targetUrl: options.targetUrl,
    tests: verifications,
    summary,
    verified,
    evidence,
    artifacts: {
      specPath,
      jsonPaths,
      stdoutPaths,
      stderrPaths,
    },
  };
}

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { runBenchmark } from '../src/verify/benchmark';

const shouldRun = process.env.GREMLIN_BENCHMARK === '1';
const benchmarkIt = shouldRun ? it : it.skip;

async function waitForServer(url: string, timeoutMs = 10000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Demo server not ready at ${url}`);
}

describe('GlitchMart QA Benchmark (9 seeded bugs + 3 controls)', () => {
  let demoServer: any = null;

  beforeAll(async () => {
    if (!shouldRun) return;
    const alreadyRunning = await fetch('http://localhost:3002')
      .then((res) => res.ok)
      .catch(() => false);
    if (!alreadyRunning) {
      const demo = await import('../../../demo-app/src/index');
      demoServer = demo.default;
      await waitForServer('http://localhost:3002');
    }
  });

  afterAll(async () => {
    if (demoServer?.stop) await demoServer.stop();
  });

  benchmarkIt(
    'should detect seeded bugs without false positives or flaky results',
    async () => {
      const result = await runBenchmark({
        targetUrl: 'http://localhost:3002',
        repeats: 2,
        minimizeDetected: process.env.GREMLIN_BENCHMARK_MINIMIZE === '1',
      });

      console.log(`\n${result.scorecard}\n`);

      expect(result.summary.recall).toBeGreaterThanOrEqual(0.8);
      expect(result.summary.falsePositives).toBe(0);
      expect(result.summary.flaky).toBe(0);
      expect(result.summary.invalid).toBe(0);

      if (process.env.GREMLIN_BENCHMARK_MINIMIZE === '1') {
        const minimized = result.cases.filter((entry) => entry.minimalStepCount !== undefined);
        expect(minimized.length).toBe(result.summary.detected);
        expect(
          minimized.some((entry) => (entry.minimalStepCount || 0) < entry.originalStepCount)
        ).toBe(true);
      }
    },
    180000
  );
});

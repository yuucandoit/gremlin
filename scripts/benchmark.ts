import { runBenchmark } from '../apps/api/src/verify/benchmark';

async function waitForServer(url: string, timeoutMs = 10000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { method: 'GET' });
      if (res.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Server did not become ready at ${url} within ${timeoutMs}ms`);
}

const targetUrl = process.env.BENCHMARK_URL || 'http://localhost:3002';
const repeats = Number(process.env.BENCHMARK_REPEATS || 2);
const minimizeDetected = process.argv.includes('--minimize');

let demoServer: any = null;

if (!process.env.BENCHMARK_URL) {
  const alreadyRunning = await fetch(targetUrl)
    .then((res) => res.ok)
    .catch(() => false);

  if (!alreadyRunning) {
    const demo = await import('../demo-app/src/index');
    demoServer = demo.default;
    await waitForServer(targetUrl);
  }
}

try {
  const result = await runBenchmark({
    targetUrl,
    repeats,
    minimizeDetected,
    maxMinimizeIterations: Number(process.env.BENCHMARK_MIN_ITERATIONS || 6),
  });

  console.log(result.scorecard);
  if (minimizeDetected) {
    console.log('\nMinimal repro sizes:');
    for (const item of result.cases.filter((entry) => entry.minimalStepCount !== undefined)) {
      console.log(`- ${item.id}: ${item.originalStepCount} -> ${item.minimalStepCount} steps`);
    }
  }
  console.log(`\nArtifacts: data/runs/${result.runId}/`);

  const minimumRecall = Number(process.env.BENCHMARK_MIN_RECALL || 0.8);
  if (result.summary.recall < minimumRecall) {
    console.error(`\n❌ Recall ${result.summary.recall.toFixed(2)} is below threshold ${minimumRecall}.`);
    process.exitCode = 1;
  }
  if (result.summary.falsePositives > 0) {
    console.error(`\n❌ ${result.summary.falsePositives} false positive(s) detected.`);
    process.exitCode = 1;
  }
  if (result.summary.flaky > 0) {
    console.error(`\n❌ ${result.summary.flaky} flaky case(s) detected.`);
    process.exitCode = 1;
  }
} finally {
  if (demoServer?.stop) {
    await demoServer.stop();
  }
}

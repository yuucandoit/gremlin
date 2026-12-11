import { describe, expect, it } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { storage } from '../src/lib/storage';
import { verifySpec } from '../src/verify/specVerifier';

describe('Playwright Spec Verifier', () => {
  it(
    'classifies stable failures, stable passes, and unexpected passes',
    async () => {
      const runId = `verify-test-${Date.now()}`;
      const specPath = join(storage.getRunDir(runId), 'regression.spec.ts');

      writeFileSync(
        specPath,
        `import { test, expect } from '@playwright/test';

test('stable pass', async () => {
  expect(1 + 1).toBe(2);
});

test('stable fail', async () => {
  expect('actual value').toBe('expected value');
});

test('unexpected pass', async () => {
  expect(true).toBe(true);
});
`,
        'utf-8'
      );

      const result = await verifySpec({
        runId,
        specPath,
        repeats: 2,
        timeoutMs: 5000,
        expectedFailurePatterns: {
          'stable pass': [],
          'stable fail': ['expected value'],
          'unexpected pass': ['this failure should have happened'],
        },
      });

      const byTitle = Object.fromEntries(result.tests.map((test) => [test.title, test]));

      expect(byTitle['stable pass'].outcome).toBe('verified-pass');
      expect(byTitle['stable fail'].outcome).toBe('verified-failure');
      expect(byTitle['stable fail'].statuses).toEqual(['failed', 'failed']);
      expect(byTitle['unexpected pass'].outcome).toBe('unexpected-pass');
      expect(result.summary.verifiedFailures).toBe(1);
      expect(result.summary.verifiedPasses).toBe(1);
      expect(result.summary.unexpectedPasses).toBe(1);

      storage.deleteRunDir(runId);
    },
    60000
  );

  it(
    'can run the same spec against a fixed URL (pass-after verification)',
    async () => {
      const server = Bun.serve({
        port: 0,
        fetch(request) {
          if (new URL(request.url).pathname === '/fixed') {
            return new Response('<html><body>Order Confirmed</body></html>', {
              headers: { 'Content-Type': 'text/html' },
            });
          }
          return new Response('<html><body>Buggy build</body></html>', {
            headers: { 'Content-Type': 'text/html' },
          });
        },
      });

      const runId = `verify-fixed-${Date.now()}`;
      const specPath = join(storage.getRunDir(runId), 'regression.spec.ts');

      writeFileSync(
        specPath,
        `import { test, expect } from '@playwright/test';

test('fixed target passes', async ({ page }) => {
  await page.goto('http://buggy.local');
  await expect(page.locator('body')).toContainText('Order Confirmed');
});
`,
        'utf-8'
      );

      try {
        const result = await verifySpec({
          runId,
          specPath,
          repeats: 1,
          timeoutMs: 5000,
          sourceUrl: 'http://buggy.local',
          targetUrl: `http://localhost:${server.port}/fixed`,
          expectedFailurePatterns: { 'fixed target passes': [] },
        });

        expect(result.tests[0].outcome).toBe('verified-pass');
        expect(result.summary.verifiedPasses).toBe(1);
      } finally {
        server.stop(true);
        storage.deleteRunDir(runId);
      }
    },
    60000
  );

  it(
    'marks a failure as invalid when the error does not match the expected bug',
    async () => {
      const runId = `verify-invalid-${Date.now()}`;
      const specPath = join(storage.getRunDir(runId), 'regression.spec.ts');

      writeFileSync(
        specPath,
        `import { test, expect } from '@playwright/test';

test('wrong reason', async () => {
  expect('selector not found').toBe('expected value');
});
`,
        'utf-8'
      );

      const result = await verifySpec({
        runId,
        specPath,
        repeats: 2,
        timeoutMs: 5000,
        expectedFailurePatterns: {
          'wrong reason': ['duplicate charge'],
        },
      });

      expect(result.tests[0].outcome).toBe('invalid-failure');
      expect(result.summary.invalidFailures).toBe(1);
      expect(result.verified).toBe(false);

      storage.deleteRunDir(runId);
    },
    60000
  );
});

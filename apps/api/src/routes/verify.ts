import { Elysia, t } from 'elysia';
import { runsRepo } from '../db/repo/runs';
import { scenariosRepo } from '../db/repo/scenarios';
import { stepsRepo } from '../db/repo/steps';
import { minimizeSteps } from '../verify/minimizeSteps';
import { verifySpec, type ExpectedFailurePatterns } from '../verify/specVerifier';
import { requireAuth } from '../middleware/requireAuth';

function deriveExpectedPatterns(scenarioId: string, runId: string): ExpectedFailurePatterns {
  const scenario = scenariosRepo.getById(scenarioId);
  if (!scenario || scenario.runId !== runId) return [];

  const violated = (scenario.checks || []).filter((check) => check.result === 'violated');
  const patterns = violated.map((check) => check.criterion).filter(Boolean);

  return patterns.length > 0 ? patterns : scenario.expect;
}

export const verifyRoutes = new Elysia({ prefix: '/runs' })
  .post(
    '/:id/verify',
    async ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const run = runsRepo.getById(id);
      if (!run) {
        set.status = 404;
        return { error: 'Run not found' };
      }

      try {
        const result = await verifySpec({
          runId: id,
          repeats: body?.repeats ?? 2,
          timeoutMs: body?.timeoutMs ?? 15000,
          expectedFailurePatterns: body?.expectedFailurePatterns as ExpectedFailurePatterns | undefined,
          sourceUrl: body?.sourceUrl || run.url,
          targetUrl: body?.targetUrl,
        });
        return result;
      } catch (err: any) {
        set.status = 500;
        return { error: err?.message || String(err) };
      }
    },
    {
      body: t.Optional(
        t.Object({
          repeats: t.Optional(t.Number()),
          timeoutMs: t.Optional(t.Number()),
          expectedFailurePatterns: t.Optional(t.Any()),
          sourceUrl: t.Optional(t.String()),
          targetUrl: t.Optional(t.String()),
        })
      ),
    }
  )

  .post(
    '/:id/minimize',
    async ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const run = runsRepo.getById(id);
      if (!run) {
        set.status = 404;
        return { error: 'Run not found' };
      }

      const scenario = scenariosRepo.getById(body?.scenarioId || '');
      if (!scenario || scenario.runId !== id) {
        set.status = 400;
        return { error: 'Scenario not found for this run' };
      }

      const allSteps = stepsRepo.listByRunId(id).filter((step) => step.scenarioId === scenario.id);
      if (allSteps.length === 0) {
        set.status = 400;
        return { error: 'Scenario has no recorded steps' };
      }

      try {
        const result = await minimizeSteps({
          runId: id,
          scenario,
          steps: allSteps,
          targetUrl: run.url,
          expectedFailurePatterns:
            (body?.expectedFailurePatterns as ExpectedFailurePatterns | undefined) ||
            deriveExpectedPatterns(scenario.id, id),
          maxIterations: body?.maxIterations ?? 12,
          timeoutMs: body?.timeoutMs ?? 15000,
        });
        return result;
      } catch (err: any) {
        set.status = 500;
        return { error: err?.message || String(err) };
      }
    },
    {
      body: t.Optional(
        t.Object({
          scenarioId: t.Optional(t.String()),
          expectedFailurePatterns: t.Optional(t.Any()),
          maxIterations: t.Optional(t.Number()),
          timeoutMs: t.Optional(t.Number()),
        })
      ),
    }
  );

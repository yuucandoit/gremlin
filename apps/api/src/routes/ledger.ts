import type { FindingLedgerStatus } from '@gremlin/shared';
import { Elysia, t } from 'elysia';
import { runsRepo } from '../db/repo/runs';
import { getProjectKey, regressionLedger } from '../report/ledger';
import { requireAuth } from '../middleware/requireAuth';

const VALID_STATUSES: FindingLedgerStatus[] = [
  'open',
  'fixed',
  'regressed',
  'false_positive',
  'wontfix',
  'triaged',
];

export const ledgerRoutes = new Elysia()
  .get('/ledger', ({ query }) => {
    const projectKey = (query as any).projectKey as string | undefined;
    const status = (query as any).status as FindingLedgerStatus | undefined;
    return regressionLedger.list(projectKey, status);
  })

  .patch(
    '/ledger/:fingerprint',
    ({ headers, params: { fingerprint }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const status = (body as any)?.status as FindingLedgerStatus | undefined;
      if (!status || !VALID_STATUSES.includes(status)) {
        set.status = 400;
        return { error: `status must be one of: ${VALID_STATUSES.join(', ')}` };
      }

      const updated = regressionLedger.updateStatus(fingerprint, status);
      if (!updated) {
        set.status = 404;
        return { error: 'Ledger entry not found' };
      }
      return updated;
    },
    {
      body: t.Object({
        status: t.String(),
      }),
    }
  )

  .get('/runs/:id/regression', ({ params: { id }, query, set }) => {
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }

    const baselineRunId = (query as any).baselineRunId as string | undefined;
    const diff = regressionLedger.getRunDiff(id, baselineRunId);
    return {
      ...diff,
      projectKey: diff.projectKey || getProjectKey(run.url),
    };
  });

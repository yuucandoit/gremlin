import type { ManualActionRequest } from '@gremlin/shared';
import { Elysia, t } from 'elysia';
import { manualSessionManager } from '../manual/session';
import { runsRepo } from '../db/repo/runs';
import { requireAuth } from '../middleware/requireAuth';

export const manualRoutes = new Elysia({ prefix: '/manual' })
  // Start a brand-new manual browser session.
  .post(
    '/',
    ({ headers, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const url = body.url?.trim();
      if (!url) {
        set.status = 400;
        return { error: 'Target URL is required' };
      }

      const id = crypto.randomUUID();
      const viewport = body.viewport || 'desktop';

      const run = runsRepo.create({
        id,
        url,
        mode: 'manual',
        personaId: 'manual',
        viewport,
        maxSteps: 100,
        timeoutMs: 0,
        autoApprove: true,
      });

      // Launching Chromium is intentionally detached from the HTTP request so the
      // dashboard can render the live view immediately while the browser boots.
      manualSessionManager.start(id, url, viewport).catch((err) => {
        console.error(`[ManualRoutes] Failed launching manual session ${id}:`, err);
      });

      set.status = 201;
      return run;
    },
    {
      body: t.Object({
        url: t.String(),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('tablet'), t.Literal('mobile')])),
      }),
    }
  )

  // Execute one manual action against the live Chromium page.
  .post(
    '/:id/actions',
    async ({ headers, params: { id }, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const run = runsRepo.getById(id);
      if (!run) {
        set.status = 404;
        return { error: 'Manual session not found' };
      }
      if (run.mode !== 'manual') {
        set.status = 400;
        return { error: 'This run is not a manual session' };
      }

      try {
        const result = await manualSessionManager.performAction(id, body as ManualActionRequest);
        return result;
      } catch (err: any) {
        set.status = 409;
        return { error: err?.message || String(err) };
      }
    },
    {
      body: t.Object({
        type: t.Union([
          t.Literal('click'),
          t.Literal('double_click'),
          t.Literal('type'),
          t.Literal('press_key'),
          t.Literal('scroll'),
          t.Literal('hover'),
          t.Literal('select'),
          t.Literal('navigate'),
          t.Literal('wait'),
        ]),
        x: t.Optional(t.Number()),
        y: t.Optional(t.Number()),
        selector: t.Optional(t.String()),
        text: t.Optional(t.String()),
        key: t.Optional(t.String()),
        deltaX: t.Optional(t.Number()),
        deltaY: t.Optional(t.Number()),
        url: t.Optional(t.String()),
        value: t.Optional(t.String()),
        ms: t.Optional(t.Number()),
        clearFirst: t.Optional(t.Boolean()),
      }),
    }
  )

  // Close the browser, synthesize findings, and generate the Playwright spec.
  .post('/:id/finish', async ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Manual session not found' };
    }

    try {
      const summary = await manualSessionManager.finish(id);
      if (!summary) {
        set.status = 404;
        return { error: 'Manual session not found' };
      }
      return summary;
    } catch (err: any) {
      set.status = 500;
      return { error: err?.message || String(err) };
    }
  })

  // Lightweight status endpoint for the dashboard's live header.
  .get('/:id/status', ({ params: { id }, set }) => {
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Manual session not found' };
    }
    return {
      runId: id,
      mode: run.mode,
      status: run.status,
      active: manualSessionManager.isActive(id),
      currentStep: run.currentStep,
      maxSteps: run.maxSteps,
    };
  });

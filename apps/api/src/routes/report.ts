import { Elysia } from 'elysia';
import { readFileSync } from 'node:fs';
import { findingsRepo } from '../db/repo/findings';
import { runsRepo } from '../db/repo/runs';
import { scenariosRepo } from '../db/repo/scenarios';
import { stepsRepo } from '../db/repo/steps';
import { storage } from '../lib/storage';
import { buildEvidenceHtml, buildEvidenceMarkdown } from '../report/evidenceReport';
import { buildRunReport } from '../report/service';

export const reportRoutes = new Elysia({ prefix: '/runs' })
  .get('/:id/report', ({ params: { id }, set }) => {
    const report = buildRunReport(id);
    if (!report) {
      set.status = 404;
      return { error: 'Run not found' };
    }
    return report;
  })

  // Download recorded Playwright test execution video (.webm)
  .get('/:id/video', ({ params: { id }, set }) => {
    const run = runsRepo.getById(id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }

    const videoPath = storage.findRecordedVideoPath(id);
    if (!videoPath) {
      set.status = 404;
      return { error: 'Video belum tersedia (akan siap setelah sesi pengujian selesai).' };
    }

    const buffer = readFileSync(videoPath);
    return new Response(buffer, {
      headers: {
        'Content-Type': 'video/webm',
        'Content-Disposition': `attachment; filename="gremlin-evidence-${id.slice(0, 8)}.webm"`,
        'Cache-Control': 'no-cache',
      },
    });
  })

  // Download full test coverage & evidence report (HTML, Markdown, or JSON)
  // Both `/evidence` and `/evidence-report` aliases are supported for full consistency with `/v1/runs/:id/evidence`
  .get('/:id/evidence-report', ({ params: { id }, query, set }) =>
    serveEvidenceReport(id, query, set)
  )
  .get('/:id/evidence', ({ params: { id }, query, set }) =>
    serveEvidenceReport(id, query, set)
  );

function serveEvidenceReport(id: string, query: any, set: any) {
  const run = runsRepo.getById(id);
  if (!run) {
    set.status = 404;
    return { error: 'Run not found' };
  }

  const scenarios = scenariosRepo.listByRunId(id);
  const findings = findingsRepo.listByRunId(id);
  const steps = stepsRepo.listByRunId(id);
  const format = String(query?.format || 'html').toLowerCase();
  const shortId = id.slice(0, 8);

  if (format === 'json') {
    return new Response(
      JSON.stringify({ run, testedScenarios: scenarios, findings, steps }, null, 2),
      {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="gremlin-report-${shortId}.json"`,
        },
      }
    );
  }

  if (format === 'md' || format === 'markdown') {
    const md = buildEvidenceMarkdown(run, scenarios, findings, steps);
    return new Response(md, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="gremlin-tested-list-${shortId}.md"`,
      },
    });
  }

  const html = buildEvidenceHtml(run, scenarios, findings, steps);
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="gremlin-evidence-report-${shortId}.html"`,
    },
  });
}

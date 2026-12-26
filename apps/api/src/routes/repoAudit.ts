import { Elysia, t } from 'elysia';
import { buildRepoAuditMarkdown, generateRepoAuditPdf, runRepoAuditJob } from '../audit/repoScanner';
import { projectsRepo } from '../db/repo/projects';
import { repoAuditsRepo } from '../db/repo/repoAudits';
import { requireAuth } from '../middleware/requireAuth';

export const repoAuditRoutes = new Elysia({ prefix: '/repo-audits' })
  .get('/', ({ query }) => {
    const projectId = typeof query?.projectId === 'string' && query.projectId ? query.projectId : undefined;
    return repoAuditsRepo.list(projectId);
  })

  .get('/:id', ({ params: { id }, set }) => {
    const audit = repoAuditsRepo.getById(id);
    if (!audit) {
      set.status = 404;
      return { error: 'Audit repository tidak ditemukan.' };
    }
    return audit;
  })

  .post(
    '/',
    ({ headers, body, set }) => {
      if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
      const project = projectsRepo.getById(body.projectId);
      if (!project) {
        set.status = 400;
        return { error: 'Project wajib dipilih terlebih dahulu.' };
      }
      if (!body.repoUrl?.trim()) {
        set.status = 400;
        return { error: 'Repository URL wajib diisi.' };
      }

      const id = crypto.randomUUID();
      const record = repoAuditsRepo.create({
        id,
        projectId: project.id,
        projectName: project.name,
        repoUrl: body.repoUrl.trim(),
        branch: body.branch?.trim() || 'main',
        auditScope: body.auditScope || 'full',
      });

      runRepoAuditJob({
        auditId: id,
        repoUrl: body.repoUrl.trim(),
        branch: body.branch?.trim() || 'main',
        auditScope: body.auditScope || 'full',
        token: body.token,
      }).catch((err) => {
        console.error(`[RepoAudit] Job ${id} failed:`, err);
      });

      set.status = 201;
      return record;
    },
    {
      body: t.Object({
        projectId: t.String(),
        repoUrl: t.String(),
        branch: t.Optional(t.String()),
        auditScope: t.Optional(t.String()),
        token: t.Optional(t.String()),
      }),
    }
  )

  .delete('/:id', ({ headers, params: { id }, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const deleted = repoAuditsRepo.delete(id);
    if (!deleted) {
      set.status = 404;
      return { error: 'Audit repository tidak ditemukan.' };
    }
    return { success: true };
  })

  .get('/:id/report.md', ({ params: { id }, set }) => {
    const audit = repoAuditsRepo.getById(id);
    if (!audit) {
      set.status = 404;
      return { error: 'Audit repository tidak ditemukan.' };
    }
    const md = buildRepoAuditMarkdown(audit);
    return new Response(md, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="gremlin-repo-audit-${id.slice(0, 8)}.md"`,
      },
    });
  })

  .get('/:id/report.pdf', async ({ params: { id }, set }) => {
    const audit = repoAuditsRepo.getById(id);
    if (!audit) {
      set.status = 404;
      return { error: 'Audit repository tidak ditemukan.' };
    }
    const pdfBytes = await generateRepoAuditPdf(audit);
    return new Response(pdfBytes, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="gremlin-repo-audit-${id.slice(0, 8)}.pdf"`,
        'Cache-Control': 'no-cache',
      },
    });
  });

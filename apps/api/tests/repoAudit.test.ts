import { describe, expect, it } from 'bun:test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { computeSecurityScore, runRepoAuditJob } from '../src/audit/repoScanner';
import { runMigrations } from '../src/db/migrate';
import { projectsRepo } from '../src/db/repo/projects';
import { repoAuditsRepo } from '../src/db/repo/repoAudits';
import { repoAuditRoutes } from '../src/routes/repoAudit';

runMigrations();

describe('Repo Security & Code Audit', () => {
  it('requires a valid projectId when creating a repo audit', async () => {
    const req = new Request('http://localhost/repo-audits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: 'non-existent-project',
        repoUrl: 'https://github.com/example/app.git',
      }),
    });
    const res = await repoAuditRoutes.handle(req);
    expect([400, 401]).toContain(res.status);
  });

  it('scans a local monorepo, extracts HTTP routes (excluding config/json), detects stack + 2-level folders, and exports MD & PDF', async () => {
    const tmpRepo = `/tmp/gremlin-sample-repo-${Date.now()}`;
    mkdirSync(`${tmpRepo}/apps/api/src/routes`, { recursive: true });
    mkdirSync(`${tmpRepo}/services/worker-ai`, { recursive: true });
    writeFileSync(
      `${tmpRepo}/apps/api/package.json`,
      JSON.stringify({ name: 'api', dependencies: { elysia: '1.0.0' } })
    );
    writeFileSync(`${tmpRepo}/apps/api/tsconfig.json`, `{"compilerOptions":{}}`);
    writeFileSync(`${tmpRepo}/services/worker-ai/requirements.txt`, `fastapi\ntransformers\n`);
    writeFileSync(
      `${tmpRepo}/apps/api/src/routes/users.ts`,
      [
        `import { Elysia } from 'elysia';`,
        `const JWT_SECRET = "super_hardcoded_secret_value_123";`,
        `export const app = new Elysia({ prefix: '/v1' })`,
        `  .get('/users', () => [])`,
        `  .post(`,
        `    '/users',`,
        `    () => ({ ok: true })`,
        `  );`,
        `export function renderBio(html: string) {`,
        `  return { dangerouslySetInnerHTML: { __html: html } };`,
        `}`,
      ].join('\n')
    );

    try {
      const project = projectsRepo.create({
        name: `Audit Test Project ${Date.now()}`,
        baseUrl: 'http://localhost:3000',
      });
      const auditId = `audit-test-${Date.now()}`;
      repoAuditsRepo.create({
        id: auditId,
        projectId: project.id,
        projectName: project.name,
        repoUrl: tmpRepo,
        branch: 'main',
        auditScope: 'full',
      });

      await runRepoAuditJob({
        auditId,
        repoUrl: tmpRepo,
        branch: 'main',
        auditScope: 'full',
      });

      const completed = repoAuditsRepo.getById(auditId)!;
      expect(completed.status).toBe('completed');
      expect(completed.techStack).toContain('ElysiaJS');
      expect(completed.techStack).toContain('FastAPI');
      expect(completed.structure.routes.some((r) => r.method === 'GET' && r.path === '/v1/users')).toBe(true);
      expect(completed.structure.routes.some((r) => r.method === 'POST' && r.path === '/v1/users')).toBe(true);
      expect(completed.structure.routes.some((r) => r.file.endsWith('.json'))).toBe(false);
      expect(completed.structure.folderStats.some((fs) => fs.path === 'apps/api')).toBe(true);
      expect(completed.checksSummary.length).toBe(10);
      expect(completed.findings.length).toBeGreaterThanOrEqual(2);
      expect(completed.securityScore).toBeLessThan(100);

      const mdRes = await repoAuditRoutes.handle(
        new Request(`http://localhost/repo-audits/${auditId}/report.md`)
      );
      expect(mdRes.status).toBe(200);
      const md = await mdRes.text();
      expect(md).toContain(project.name);
      expect(md).toContain('Matriks Pemeriksaan');
      expect(md).toContain('Snapshot Scan (HEAD only');

      const pdfRes = await repoAuditRoutes.handle(
        new Request(`http://localhost/repo-audits/${auditId}/report.pdf`)
      );
      expect(pdfRes.status).toBe(200);
      const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
      expect(pdfBytes.byteLength).toBeGreaterThan(500);
      expect(String.fromCharCode(...pdfBytes.slice(0, 4))).toBe('%PDF');
    } finally {
      rmSync(tmpRepo, { recursive: true, force: true });
    }
  });

  it('enforces hard caps (CRITICAL <= 49, HIGH <= 79) and diminishing returns on MEDIUM/LOW', () => {
    const mk = (severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW', i: number) => ({
      id: `f-${i}`,
      ruleId: 'R',
      title: 'T',
      severity,
      category: 'owasp',
      file: 'a.ts',
      line: i,
      snippet: '',
      explanation: '',
      suggestedFix: '',
    });

    // 1 CRITICAL must never score 80 -> capped at 49
    expect(computeSecurityScore([mk('CRITICAL', 1)])).toBeLessThanOrEqual(49);
    // 1 HIGH must never score 90 (Green) -> capped at 79
    expect(computeSecurityScore([mk('HIGH', 1)])).toBeLessThanOrEqual(79);
    // 10 MEDIUM -> capped at -25 penalty (score 75)
    expect(computeSecurityScore(Array.from({ length: 10 }, (_, i) => mk('MEDIUM', i)))).toBe(75);
    // 10 LOW -> capped at -10 penalty (score 90)
    expect(computeSecurityScore(Array.from({ length: 10 }, (_, i) => mk('LOW', i)))).toBe(90);
  });

  it('does not flag PyTorch self._model.eval() as COMMAND_INJECTION_RISK', async () => {
    const tmpRepo = `/tmp/gremlin-pytorch-repo-${Date.now()}`;
    mkdirSync(`${tmpRepo}/services/worker-ai/nlp`, { recursive: true });
    writeFileSync(`${tmpRepo}/services/worker-ai/requirements.txt`, `torch\ntransformers\n`);
    writeFileSync(
      `${tmpRepo}/services/worker-ai/nlp/embedder.py`,
      `class Embedder:\n    def load(self):\n        self._model.eval()\n`
    );

    try {
      const project = projectsRepo.create({
        name: `PyTorch Test ${Date.now()}`,
        baseUrl: 'http://localhost:8000',
      });
      const auditId = `audit-pytorch-${Date.now()}`;
      repoAuditsRepo.create({
        id: auditId,
        projectId: project.id,
        projectName: project.name,
        repoUrl: tmpRepo,
        branch: 'main',
        auditScope: 'full',
      });

      await runRepoAuditJob({ auditId, repoUrl: tmpRepo, branch: 'main', auditScope: 'full' });
      const completed = repoAuditsRepo.getById(auditId)!;
      expect(completed.findings.some((f) => f.ruleId === 'COMMAND_INJECTION_RISK')).toBe(false);
      expect(completed.securityScore).toBe(100);
    } finally {
      rmSync(tmpRepo, { recursive: true, force: true });
    }
  });
});

import { Elysia } from 'elysia';
import { readFileSync } from 'node:fs';
import { extractCredentialsFromText, redactCredentialsFromText } from '../agent/auth';
import { generateOnePromptTasks } from '../agent/onePromptGenerator';
import { apiKeysRepo } from '../db/repo/apiKeys';
import { findingsRepo } from '../db/repo/findings';
import { projectsRepo } from '../db/repo/projects';
import { runsRepo } from '../db/repo/runs';
import { scenariosRepo } from '../db/repo/scenarios';
import { stepsRepo } from '../db/repo/steps';
import { executeTestCaseDataDriven } from '../lib/dataRunner';
import { runQueue } from '../lib/queue';
import { sessionManager } from '../lib/session';
import { storage } from '../lib/storage';
import { buildEvidenceHtml, buildEvidenceMarkdown } from '../report/evidenceReport';
import { buildRunReport } from '../report/service';

function extractApiKey(headers: Record<string, string | undefined>): string | null {
  const xKey = headers['x-api-key'] || headers['X-API-Key'] || headers['X-Api-Key'];
  if (xKey) return xKey.trim();

  const authHeader = headers['authorization'] || headers['Authorization'];
  if (authHeader && authHeader.startsWith('Bearer grm_')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function authorizeApiKey(
  headers: Record<string, string | undefined>,
  requiredScope: string,
  set: any
) {
  const rawKey = extractApiKey(headers);
  if (!rawKey) {
    set.status = 401;
    return {
      ok: false as const,
      error: {
        error: 'Missing API Key. Pass header "X-API-Key: grm_live_..." or "Authorization: Bearer grm_live_..."',
      },
    };
  }
  const key = apiKeysRepo.verify(rawKey, requiredScope);
  if (!key) {
    set.status = 403;
    return {
      ok: false as const,
      error: {
        error: `Invalid, revoked, or insufficient scope API Key (required scope: "${requiredScope}").`,
      },
    };
  }
  return { ok: true as const, key };
}

function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Gremlin QA & Chaos Testing Open API',
      version: '1.0.0',
      description:
        'Programmatic API untuk Telegram Bot, AI Agent, dan CI/CD pipeline agar dapat men-generate skenario QA (Functional E2E, Chaos, API, Visual, A11y/Security), menjalankan pengujian otonom di Chromium, serta mengunduh bukti video & laporan hasil uji.',
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'API Key yang di-generate dari Gremlin Dashboard (/api-keys), format: grm_live_...',
        },
        BearerApiKey: {
          type: 'http',
          scheme: 'bearer',
          description: 'Alternatif: Authorization: Bearer grm_live_...',
        },
      },
    },
    security: [{ ApiKeyAuth: [] }, { BearerApiKey: [] }],
    paths: {
      '/v1/tests/generate': {
        post: {
          summary: 'Generate structured QA tasks from 1 prompt & test type',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['url', 'prompt'],
                  properties: {
                    url: { type: 'string', example: 'http://localhost:3002' },
                    prompt: { type: 'string', example: 'Uji checkout keranjang dan kupon DISCOUNT99' },
                    testType: {
                      type: 'string',
                      enum: [
                        'functional_e2e',
                        'exploratory_chaos',
                        'api_contract',
                        'visual_responsive',
                        'a11y_security',
                        'full_suite',
                      ],
                      default: 'functional_e2e',
                    },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Generated task suite' } },
        },
      },
      '/v1/tests/run': {
        post: {
          summary: 'Generate QA tasks (optional) and immediately start autonomous Chromium test run',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['url'],
                  properties: {
                    url: { type: 'string', example: 'http://localhost:3002' },
                    prompt: { type: 'string', example: 'Test alur checkout dan validasi form' },
                    testType: {
                      type: 'string',
                      enum: [
                        'functional_e2e',
                        'exploratory_chaos',
                        'api_contract',
                        'visual_responsive',
                        'a11y_security',
                        'full_suite',
                      ],
                      default: 'functional_e2e',
                    },
                    viewport: { type: 'string', enum: ['desktop', 'mobile'], default: 'desktop' },
                    personaId: { type: 'string', example: 'gremlin' },
                    maxSteps: { type: 'integer', default: 15 },
                    auth: {
                      type: 'object',
                      properties: {
                        username: { type: 'string' },
                        password: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Run enqueued with status & artifact URLs' } },
        },
      },
      '/v1/runs': {
        get: {
          summary: 'List recent QA runs',
          responses: { '200': { description: 'Array of runs' } },
        },
      },
      '/v1/runs/{id}': {
        get: {
          summary: 'Get run status, tested scenarios, findings summary, and evidence URLs',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Run detail & status' } },
        },
      },
      '/v1/runs/{id}/report': {
        get: {
          summary: 'Get full synthesized QA report and Playwright regressionSpec',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Full report JSON' } },
        },
      },
      '/v1/runs/{id}/evidence': {
        get: {
          summary: 'Download test results & list of tested scenarios (html, md, or json)',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'format', in: 'query', schema: { type: 'string', enum: ['html', 'md', 'json'], default: 'md' } },
          ],
          responses: { '200': { description: 'Evidence document' } },
        },
      },
      '/v1/runs/{id}/video': {
        get: {
          summary: 'Download recorded Playwright test execution video (.webm)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'video/webm stream' } },
        },
      },
      '/v1/projects': {
        get: {
          summary: 'List QA Projects',
          responses: { '200': { description: 'Projects list' } },
        },
      },
      '/v1/projects/{id}/test-cases/{caseId}/execute': {
        post: {
          summary: 'Execute a Data-Driven Project Test Case with Self-Healing locators',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'caseId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Data-driven execution report' } },
        },
      },
    },
  };
}

export const openApiRoutes = new Elysia({ prefix: '/v1' })
  // Public OpenAPI 3.0.3 Spec for Swagger / Postman / External Bots
  .get('/openapi.json', ({ request }) => {
    const origin = new URL(request.url).origin;
    return buildOpenApiSpec(origin);
  })

  // 1. Generate structured QA tasks from 1 prompt & testType
  .post('/tests/generate', async ({ headers, body, set }) => {
    const auth = authorizeApiKey(headers, 'tests:generate', set);
    if (!auth.ok) return auth.error;

    const { url, prompt, testType } = (body as any) || {};
    if (!url || !prompt) {
      set.status = 400;
      return { error: 'url and prompt are required' };
    }

    return generateOnePromptTasks({
      url,
      prompt,
      testType: testType || 'functional_e2e',
    });
  })

  // 2. One-call Generate + Execute QA Run (Ideal for Telegram bots & external AI agents)
  .post('/tests/run', async ({ headers, body, request, set }) => {
    const auth = authorizeApiKey(headers, 'runs:write', set);
    if (!auth.ok) return auth.error;

    const { url, prompt, testType, personaId, viewport, maxSteps, auth: targetAuth } = (body as any) || {};
    if (!url) {
      set.status = 400;
      return { error: 'url is required' };
    }

    const generated =
      prompt || testType
        ? await generateOnePromptTasks({
            url,
            prompt: prompt || `Uji fitur utama pada ${url}`,
            testType: testType || 'functional_e2e',
          })
        : null;

    const runId = crypto.randomUUID();
    const effectiveMaxSteps = maxSteps || Math.max(15, (generated?.tasks.length || 2) * 8);
    const effectiveTimeoutMs = Math.max(180000, Math.min(600000, effectiveMaxSteps * 12000));
    const run = runsRepo.create({
      id: runId,
      url,
      mode: 'auto',
      personaId: personaId || generated?.recommendedPersonaId || 'gremlin',
      maxSteps: effectiveMaxSteps,
      timeoutMs: effectiveTimeoutMs,
      viewport: viewport || generated?.recommendedViewport || 'desktop',
      autoApprove: true,
    });

    // Attach target login credentials if supplied in payload, prompt, or .env
    if (targetAuth?.username) {
      sessionManager.setCredentials(runId, {
        username: targetAuth.username,
        password: targetAuth.password || '',
      });
    } else if (prompt) {
      const extracted = extractCredentialsFromText(prompt);
      if (extracted) {
        sessionManager.setCredentials(runId, extracted);
      } else if (process.env.TEST_AUTH_USERNAME && process.env.TEST_AUTH_PASSWORD) {
        sessionManager.setCredentials(runId, {
          username: process.env.TEST_AUTH_USERNAME,
          password: process.env.TEST_AUTH_PASSWORD,
        });
      }
    } else if (process.env.TEST_AUTH_USERNAME && process.env.TEST_AUTH_PASSWORD) {
      sessionManager.setCredentials(runId, {
        username: process.env.TEST_AUTH_USERNAME,
        password: process.env.TEST_AUTH_PASSWORD,
      });
    }

    if (generated?.tasks.length) {
      generated.tasks.forEach((task, idx) => {
        scenariosRepo.create({
          id: crypto.randomUUID(),
          runId,
          idx,
          title: redactCredentialsFromText(task.title),
          goal: redactCredentialsFromText(task.goal),
          personaId: task.personaId,
          viewport: task.viewport,
          needsAuth: task.needsAuth,
          authMode: task.needsAuth ? 'requires' : 'none',
          risk: task.risk,
          maxSteps: task.maxSteps,
          expect: task.expect,
          source: 'user',
          enabled: true,
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
      });
    }

    runQueue.enqueue(runId);
    const origin = new URL(request.url).origin;

    return {
      runId: run.id,
      status: run.status,
      testType: testType || 'functional_e2e',
      tasksGenerated: generated?.tasks.length || 0,
      tasks: generated?.tasks.map((t) => ({ title: t.title, category: t.category, risk: t.risk })) || [],
      links: {
        status: `${origin}/v1/runs/${runId}`,
        report: `${origin}/v1/runs/${runId}/report`,
        evidenceMarkdown: `${origin}/v1/runs/${runId}/evidence?format=md`,
        evidenceHtml: `${origin}/v1/runs/${runId}/evidence?format=html`,
        video: `${origin}/v1/runs/${runId}/video`,
      },
    };
  })

  // 3. List runs
  .get('/runs', ({ headers, set }) => {
    const auth = authorizeApiKey(headers, 'runs:read', set);
    if (!auth.ok) return auth.error;
    return { runs: runsRepo.list() };
  })

  // 4. Get run status, tested scenarios & findings summary
  .get('/runs/:id', ({ headers, params, request, set }) => {
    const auth = authorizeApiKey(headers, 'runs:read', set);
    if (!auth.ok) return auth.error;

    const run = runsRepo.getById(params.id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }

    const scenarios = scenariosRepo.listByRunId(params.id);
    const findings = findingsRepo.listByRunId(params.id);
    const steps = stepsRepo.listByRunId(params.id);
    const origin = new URL(request.url).origin;

    return {
      run,
      summary: {
        totalScenarios: scenarios.length,
        passedScenarios: scenarios.filter((s) => s.status === 'passed').length,
        failedScenarios: scenarios.filter((s) => s.status === 'failed').length,
        totalSteps: steps.length,
        totalFindings: findings.length,
        videoAvailable: Boolean(storage.findRecordedVideoPath(params.id)),
      },
      testedScenarios: scenarios,
      findings,
      links: {
        report: `${origin}/v1/runs/${params.id}/report`,
        evidenceMarkdown: `${origin}/v1/runs/${params.id}/evidence?format=md`,
        evidenceHtml: `${origin}/v1/runs/${params.id}/evidence?format=html`,
        video: `${origin}/v1/runs/${params.id}/video`,
      },
    };
  })

  // 5. Full report + Playwright regressionSpec
  .get('/runs/:id/report', ({ headers, params, set }) => {
    const auth = authorizeApiKey(headers, 'reports:read', set);
    if (!auth.ok) return auth.error;

    const report = buildRunReport(params.id);
    if (!report) {
      set.status = 404;
      return { error: 'Run not found' };
    }
    return report;
  })

  // 6. Evidence report (Markdown / HTML / JSON)
  .get('/runs/:id/evidence', ({ headers, params, query, set }) => {
    const auth = authorizeApiKey(headers, 'reports:read', set);
    if (!auth.ok) return auth.error;

    const run = runsRepo.getById(params.id);
    if (!run) {
      set.status = 404;
      return { error: 'Run not found' };
    }

    const scenarios = scenariosRepo.listByRunId(params.id);
    const findings = findingsRepo.listByRunId(params.id);
    const steps = stepsRepo.listByRunId(params.id);
    const format = String((query as any)?.format || 'md').toLowerCase();

    if (format === 'json') {
      return { run, testedScenarios: scenarios, findings, steps };
    }
    if (format === 'html') {
      return new Response(buildEvidenceHtml(run, scenarios, findings, steps), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response(buildEvidenceMarkdown(run, scenarios, findings, steps), {
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
  })

  // 7. Recorded Video (.webm)
  .get('/runs/:id/video', ({ headers, params, set }) => {
    const auth = authorizeApiKey(headers, 'reports:read', set);
    if (!auth.ok) return auth.error;

    const videoPath = storage.findRecordedVideoPath(params.id);
    if (!videoPath) {
      set.status = 404;
      return { error: 'Video not available yet' };
    }
    const buffer = readFileSync(videoPath);
    return new Response(buffer, {
      headers: {
        'Content-Type': 'video/webm',
        'Content-Disposition': `attachment; filename="gremlin-evidence-${params.id.slice(0, 8)}.webm"`,
      },
    });
  })

  // 8. Projects & Data-Driven Execution via API Key
  .get('/projects', ({ headers, set }) => {
    const auth = authorizeApiKey(headers, 'projects:read', set);
    if (!auth.ok) return auth.error;
    return { projects: projectsRepo.list() };
  })

  .post('/projects/:id/test-cases/:caseId/execute', async ({ headers, params, body, set }) => {
    const auth = authorizeApiKey(headers, 'projects:write', set);
    if (!auth.ok) return auth.error;

    try {
      const { envProfileId } = (body as any) || {};
      return await executeTestCaseDataDriven(params.caseId, { envProfileId });
    } catch (err: any) {
      set.status = 500;
      return { error: err?.message || 'Test case execution failed' };
    }
  });

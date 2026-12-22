import { Elysia } from 'elysia';
import { generateOnePromptTasks } from '../agent/onePromptGenerator';
import {
  datasetsRepo,
  envProfilesRepo,
  projectsRepo,
  testCasesRepo,
  testObjectsRepo,
  testSuitesRepo,
} from '../db/repo/projects';
import { executeTestCaseDataDriven } from '../lib/dataRunner';
import { compileTestCaseToPlaywright, parsePlaywrightCodeToSteps } from '../report/codeSync';
import { requireAuth } from '../middleware/requireAuth';

export const projectsRoutes = new Elysia({ prefix: '/projects' })
  // --- One-Prompt AI Task Generator ---
  .post('/one-prompt/generate', async ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const { url, prompt, testType } = body as any;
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

  .post('/one-prompt/save', ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const { projectId, projectName, url, testType, tasks } = body as any;
    if (!url || !Array.isArray(tasks) || tasks.length === 0) {
      set.status = 400;
      return { error: 'url and non-empty tasks array are required' };
    }

    const project =
      (projectId ? projectsRepo.getById(projectId) : null) ||
      projectsRepo.create({
        name: projectName || `QA Suite — ${new URL(url).host}`,
        baseUrl: url,
        description: `Generated via One-Prompt Mode (${testType || 'functional_e2e'})`,
      });

    const createdCases = tasks
      .filter((t: any) => t.enabled !== false)
      .map((t: any) => {
        const steps = Array.isArray(t.steps) ? t.steps : [];
        const code = compileTestCaseToPlaywright({ title: t.title, steps }, project.baseUrl, []);
        return testCasesRepo.create({
          projectId: project.id,
          title: t.title,
          mode: 'hybrid',
          steps,
          playwrightCode: code,
          tags: [t.category || testType || 'generated'],
        });
      });

    const suite = testSuitesRepo.create({
      projectId: project.id,
      name: `One-Prompt Suite (${String(testType || 'functional_e2e').toUpperCase()})`,
      testCaseIds: createdCases.map((c) => c.id),
    });

    return {
      project,
      suite,
      testCases: createdCases,
    };
  })

  // --- Projects ---
  .get('/', () => projectsRepo.list())

  .post('/', ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const { name, baseUrl, description } = body as any;
    if (!name || !baseUrl) {
      set.status = 400;
      return { error: 'name and baseUrl are required' };
    }
    return projectsRepo.create({ name, baseUrl, description });
  })

  .get('/:id', ({ params, set }) => {
    const project = projectsRepo.getById(params.id);
    if (!project) {
      set.status = 404;
      return { error: 'Project not found' };
    }
    return {
      project,
      envProfiles: envProfilesRepo.listByProject(params.id),
      testObjects: testObjectsRepo.listByProject(params.id),
      healLogs: testObjectsRepo.listHealLogs(params.id),
      datasets: datasetsRepo.listByProject(params.id),
      testCases: testCasesRepo.listByProject(params.id),
      testSuites: testSuitesRepo.listByProject(params.id),
    };
  })

  .put('/:id', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = projectsRepo.update(params.id, body as any);
    if (!updated) {
      set.status = 404;
      return { error: 'Project not found' };
    }
    return updated;
  })

  .delete('/:id', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: projectsRepo.delete(params.id) };
  })

  // --- Environment Profiles ---
  .get('/:id/profiles', ({ params }) => envProfilesRepo.listByProject(params.id))

  .post('/:id/profiles', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const { name, baseUrl, variables, isDefault } = body as any;
    if (!name || !baseUrl) {
      set.status = 400;
      return { error: 'name and baseUrl are required' };
    }
    return envProfilesRepo.create({
      projectId: params.id,
      name,
      baseUrl,
      variables,
      isDefault,
    });
  })

  .put('/:id/profiles/:profileId', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = envProfilesRepo.update(params.profileId, body as any);
    if (!updated) {
      set.status = 404;
      return { error: 'Profile not found' };
    }
    return updated;
  })

  .delete('/:id/profiles/:profileId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: envProfilesRepo.delete(params.profileId) };
  })

  // --- Object Repository ---
  .get('/:id/objects', ({ params }) => testObjectsRepo.listByProject(params.id))

  .post('/:id/objects', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const { name, pageRoute, primarySelector, fallbackSelectors, attributes } = body as any;
    if (!name || !primarySelector) {
      set.status = 400;
      return { error: 'name and primarySelector are required' };
    }
    return testObjectsRepo.create({
      projectId: params.id,
      name,
      pageRoute,
      primarySelector,
      fallbackSelectors,
      attributes,
    });
  })

  .put('/:id/objects/:objectId', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = testObjectsRepo.update(params.objectId, body as any);
    if (!updated) {
      set.status = 404;
      return { error: 'TestObject not found' };
    }
    return updated;
  })

  .delete('/:id/objects/:objectId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: testObjectsRepo.delete(params.objectId) };
  })

  // --- Datasets (CSV / JSON) ---
  .get('/:id/datasets', ({ params }) => datasetsRepo.listByProject(params.id))

  .post('/:id/datasets', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const { name, format, rows, rawContent } = body as any;
    if (!name || !format) {
      set.status = 400;
      return { error: 'name and format ("csv" | "json") are required' };
    }
    try {
      return datasetsRepo.create({
        projectId: params.id,
        name,
        format,
        rows,
        rawContent,
      });
    } catch (err: any) {
      set.status = 400;
      return { error: `Failed to parse dataset: ${err?.message || err}` };
    }
  })

  .delete('/:id/datasets/:datasetId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: datasetsRepo.delete(params.datasetId) };
  })

  // --- Test Cases (Dual-Mode Editor) ---
  .get('/:id/test-cases', ({ params }) => testCasesRepo.listByProject(params.id))

  .post('/:id/test-cases', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const project = projectsRepo.getById(params.id);
    if (!project) {
      set.status = 404;
      return { error: 'Project not found' };
    }
    const { title, mode, steps, playwrightCode, datasetId, tags } = body as any;
    if (!title) {
      set.status = 400;
      return { error: 'title is required' };
    }
    const objects = testObjectsRepo.listByProject(params.id);
    const compiledCode =
      playwrightCode ||
      compileTestCaseToPlaywright({ title, steps: steps || [] }, project.baseUrl, objects);

    return testCasesRepo.create({
      projectId: params.id,
      title,
      mode: mode || 'hybrid',
      steps: steps || [],
      playwrightCode: compiledCode,
      datasetId: datasetId || null,
      tags: tags || [],
    });
  })

  .put('/:id/test-cases/:caseId', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const project = projectsRepo.getById(params.id);
    if (!project) {
      set.status = 404;
      return { error: 'Project not found' };
    }
    const patch = body as any;
    const existing = testCasesRepo.getById(params.caseId);
    if (!existing) {
      set.status = 404;
      return { error: 'TestCase not found' };
    }

    // Protect hand-edited custom Playwright code from silent overwrite by Step Table
    if (patch.syncCodeFromSteps && Array.isArray(patch.steps)) {
      if (existing.mode !== 'code' || patch.forceOverwriteCode) {
        const objects = testObjectsRepo.listByProject(params.id);
        patch.playwrightCode = compileTestCaseToPlaywright(
          { title: patch.title || existing.title, steps: patch.steps },
          project.baseUrl,
          objects
        );
        patch.mode = 'hybrid';
      }
    } else if (typeof patch.playwrightCode === 'string' && !patch.syncCodeFromSteps) {
      // User explicitly edited Playwright code directly: protect it from future accidental overwrites
      patch.mode = 'code';
    }

    const updated = testCasesRepo.update(params.caseId, patch);
    return updated;
  })

  // Sync Playwright Code -> Step Table safely (reports unparsed custom lines)
  .post('/:id/test-cases/:caseId/sync-from-code', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const existing = testCasesRepo.getById(params.caseId);
    if (!existing) {
      set.status = 404;
      return { error: 'TestCase not found' };
    }
    const { code, force } = (body as any) || {};
    const sourceCode = typeof code === 'string' ? code : existing.playwrightCode || '';
    const parsed = parsePlaywrightCodeToSteps(sourceCode);

    if (parsed.unparsedLines.length > 0 && !force) {
      return {
        synced: false,
        warning: `Ditemukan ${parsed.unparsedLines.length} baris kode kustom yang tidak dapat dipetakan ke Step Table tanpa kehilangan logika.`,
        unparsedLines: parsed.unparsedLines,
        previewSteps: parsed.steps,
      };
    }

    const updated = testCasesRepo.update(existing.id, {
      steps: parsed.steps,
      playwrightCode: sourceCode,
      mode: 'hybrid',
    });
    return {
      synced: true,
      unparsedLines: parsed.unparsedLines,
      testCase: updated,
    };
  })

  .delete('/:id/test-cases/:caseId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: testCasesRepo.delete(params.caseId) };
  })

  // Compile Step Table -> Playwright Code on demand
  .post('/:id/test-cases/:caseId/compile', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const project = projectsRepo.getById(params.id);
    const testCase = testCasesRepo.getById(params.caseId);
    if (!project || !testCase) {
      set.status = 404;
      return { error: 'Project or TestCase not found' };
    }
    const objects = testObjectsRepo.listByProject(params.id);
    const code = compileTestCaseToPlaywright(testCase, project.baseUrl, objects);
    testCasesRepo.update(testCase.id, { playwrightCode: code });
    return { playwrightCode: code };
  })

  // Execute Test Case (Data-Driven + Self-Healing)
  .post('/:id/test-cases/:caseId/execute', async ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    try {
      const { envProfileId } = (body as any) || {};
      const report = await executeTestCaseDataDriven(params.caseId, { envProfileId });
      return report;
    } catch (err: any) {
      set.status = 500;
      return { error: err?.message || 'Execution failed' };
    }
  })

  // --- Test Suites ---
  .get('/:id/suites', ({ params }) => testSuitesRepo.listByProject(params.id))

  .post('/:id/suites', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const { name, envProfileId, browserMatrix, testCaseIds } = body as any;
    if (!name) {
      set.status = 400;
      return { error: 'name is required' };
    }
    return testSuitesRepo.create({
      projectId: params.id,
      name,
      envProfileId,
      browserMatrix,
      testCaseIds,
    });
  })

  .put('/:id/suites/:suiteId', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = testSuitesRepo.update(params.suiteId, body as any);
    if (!updated) {
      set.status = 404;
      return { error: 'TestSuite not found' };
    }
    return updated;
  })

  .delete('/:id/suites/:suiteId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: testSuitesRepo.delete(params.suiteId) };
  });

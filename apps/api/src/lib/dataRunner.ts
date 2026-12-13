import type {
  AgentAction,
  DataDrivenIterationResult,
  SelfHealEvent,
  TestCaseExecutionReport,
  TestCaseStep,
} from '@gremlin/shared';
import { chromium } from 'playwright';
import { executeAction } from '../agent/act';
import {
  datasetsRepo,
  envProfilesRepo,
  projectsRepo,
  testCasesRepo,
} from '../db/repo/projects';
import { runQueue } from './queue';

/**
 * Replaces {{var}} and {{row.col}} / {{env.KEY}} placeholders in a string.
 */
export function interpolateTemplate(
  input: string,
  envVars: Record<string, string>,
  rowVars: Record<string, string | number | boolean>
): string {
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) => {
    if (key.startsWith('row.')) {
      const col = key.slice(4);
      if (col in rowVars) return String(rowVars[col]);
    }
    if (key.startsWith('env.')) {
      const envKey = key.slice(4);
      if (envKey in envVars) return String(envVars[envKey]);
    }
    if (key in rowVars) return String(rowVars[key]);
    if (key in envVars) return String(envVars[key]);
    return match;
  });
}

export function interpolateAction(
  step: TestCaseStep,
  envVars: Record<string, string>,
  rowVars: Record<string, string | number | boolean>
): AgentAction {
  const cloned = JSON.parse(JSON.stringify(step.action)) as any;
  const sub = (v?: string) => (typeof v === 'string' ? interpolateTemplate(v, envVars, rowVars) : v);

  if (typeof cloned.url === 'string') cloned.url = sub(cloned.url);
  if (typeof cloned.text === 'string') cloned.text = sub(cloned.text);
  if (typeof cloned.value === 'string') cloned.value = sub(cloned.value);
  if (typeof cloned.filePath === 'string') cloned.filePath = sub(cloned.filePath);
  if (typeof cloned.promptText === 'string') cloned.promptText = sub(cloned.promptText);

  if (step.value !== undefined) {
    const interpolatedVal = sub(step.value)!;
    if (cloned.type === 'type') cloned.text = interpolatedVal;
    if (cloned.type === 'select') cloned.value = interpolatedVal;
    if (cloned.type === 'navigate') cloned.url = interpolatedVal;
    if (cloned.type === 'upload_file') cloned.filePath = interpolatedVal;
    if (cloned.type === 'iframe_action' && cloned.innerAction === 'type') cloned.text = interpolatedVal;
  }

  return cloned as AgentAction;
}

/**
 * Executes a Katalon-style TestCase across all rows of its bound Dataset (or once if no dataset).
 * Uses Object Repository self-healing and Env Profile variable injection.
 */
export async function executeTestCaseDataDriven(
  testCaseId: string,
  options: { envProfileId?: string; headless?: boolean } = {}
): Promise<TestCaseExecutionReport> {
  const testCase = testCasesRepo.getById(testCaseId);
  if (!testCase) {
    throw new Error(`TestCase ${testCaseId} not found`);
  }

  const project = projectsRepo.getById(testCase.projectId);
  if (!project) {
    throw new Error(`Project ${testCase.projectId} not found`);
  }

  const profiles = envProfilesRepo.listByProject(project.id);
  const envProfile =
    (options.envProfileId ? envProfilesRepo.getById(options.envProfileId) : null) ||
    profiles.find((p) => p.isDefault) ||
    profiles[0];

  const baseUrl = envProfile?.baseUrl || project.baseUrl;
  const envVars: Record<string, string> = {
    BASE_URL: baseUrl,
    ...(envProfile?.variables || {}),
  };

  const dataset = testCase.datasetId ? datasetsRepo.getById(testCase.datasetId) : null;
  const rows: Record<string, string | number | boolean>[] =
    dataset && dataset.rows.length > 0 ? dataset.rows : [{}];

  const sortedSteps = [...testCase.steps]
    .filter((s) => !s.disabled)
    .sort((a, b) => a.order - b.order);

  const iterations: DataDrivenIterationResult[] = [];

  await runQueue.withBrowserSlot(async () => {
    const browser = await chromium.launch({ headless: options.headless ?? true });

    try {
      for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
        const rowData = rows[rowIndex];
        const iterStart = Date.now();
        let stepsExecuted = 0;
        let healedCount = 0;
        const healEvents: SelfHealEvent[] = [];
        let status: 'passed' | 'failed' = 'passed';
        let errorMsg: string | undefined;

        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();

        try {
          await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });

          for (const step of sortedSteps) {
            const action = interpolateAction(step, envVars, rowData);
            const result = await executeAction(page, action, {
              objectId: step.objectId,
            });
            stepsExecuted++;

            if (result.healResult?.healed) {
              healedCount++;
              healEvents.push({
                projectId: project.id,
                objectId: result.healResult.objectId ?? null,
                originalSelector: result.healResult.originalSelector,
                newSelector: result.healResult.usedSelector,
                strategy: result.healResult.strategy,
                stepOrder: step.order,
                createdAt: new Date().toISOString(),
              });
            }

            if (!result.success) {
              status = 'failed';
              errorMsg = `Step #${step.order} (${action.type}) failed: ${result.error}`;
              break;
            }

            if (step.assertion) {
              const expectedText = interpolateTemplate(step.assertion, envVars, rowData);
              const bodyText = await page.locator('body').innerText().catch(() => '');
              if (!bodyText.includes(expectedText)) {
                status = 'failed';
                errorMsg = `Step #${step.order} assertion failed: expected page to contain "${expectedText}"`;
                break;
              }
            }
          }
        } catch (err: any) {
          status = 'failed';
          errorMsg = err?.message || String(err);
        } finally {
          await context.close().catch(() => {});
        }

        iterations.push({
          rowIndex,
          rowData,
          status,
          durationMs: Date.now() - iterStart,
          stepsExecuted,
          healedCount,
          healEvents,
          error: errorMsg,
        });
      }
    } finally {
      await browser.close().catch(() => {});
    }
  });

  const passedIterations = iterations.filter((i) => i.status === 'passed').length;

  return {
    testCaseId: testCase.id,
    title: testCase.title,
    envProfileName: envProfile?.name,
    totalIterations: iterations.length,
    passedIterations,
    failedIterations: iterations.length - passedIterations,
    iterations,
  };
}

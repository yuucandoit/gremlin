import type { CheckSpec, Finding, Scenario, Step } from '@gremlin/shared';
import { compileScenarioChecks, DEFAULT_CONSOLE_IGNORE } from '../checks/compiler';
import {
  auditA11yInPage,
  auditClippedTextInPage,
  auditContrastInPage,
  auditHorizontalOverflowInPage,
} from '../checks/domAudits';
import { storage } from '../lib/storage';

export interface ExportSpecOptions {
  scenarios?: Scenario[];
}

function actorLabel(step: Step): string {
  return step.actor === 'human' ? 'HUMAN CO-PILOT' : 'GREMLIN AI';
}

function stepLines(steps: Step[], deadClickGuard = false): string[] {
  const generatedSteps: string[] = [];

  for (const step of steps) {
    const act = step.action;
    const label = actorLabel(step);

    switch (act.type) {
      case 'navigate':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Navigate`);
        generatedSteps.push(`  await page.goto(${JSON.stringify(act.url)}, { waitUntil: 'domcontentloaded' });`);
        break;

      case 'click':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Click`);
        if (deadClickGuard) {
          generatedSteps.push(
            `  await clickWithDeadClickGuard(page, ${JSON.stringify(act.selector)}, networkEntries, ${JSON.stringify(
              `Step ${step.stepNumber}`
            )});`
          );
        } else {
          generatedSteps.push(`  await page.locator(${JSON.stringify(act.selector)}).first().click();`);
        }
        break;

      case 'double_click':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Double Click`);
        if (deadClickGuard) {
          generatedSteps.push(
            `  await clickWithDeadClickGuard(page, ${JSON.stringify(act.selector)}, networkEntries, ${JSON.stringify(
              `Step ${step.stepNumber}`
            )}, true);`
          );
        } else {
          generatedSteps.push(`  await page.locator(${JSON.stringify(act.selector)}).first().dblclick({ delay: 50 });`);
        }
        break;

      case 'type':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Type`);
        if (act.clearFirst) {
          generatedSteps.push(`  await page.locator(${JSON.stringify(act.selector)}).first().fill('');`);
        }
        generatedSteps.push(
          `  await page.locator(${JSON.stringify(act.selector)}).first().pressSequentially(${JSON.stringify(act.text)});`
        );
        break;

      case 'press_key':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Press Key`);
        if (act.selector) {
          generatedSteps.push(`  await page.locator(${JSON.stringify(act.selector)}).first().focus();`);
        }
        generatedSteps.push(`  await page.keyboard.press(${JSON.stringify(act.key)});`);
        break;

      case 'hover':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Hover`);
        generatedSteps.push(`  await page.locator(${JSON.stringify(act.selector)}).first().hover();`);
        break;

      case 'select':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Select Option`);
        generatedSteps.push(
          `  await page.locator(${JSON.stringify(act.selector)}).first().selectOption(${JSON.stringify(act.value)});`
        );
        break;

      case 'wait':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Wait`);
        generatedSteps.push(`  await page.waitForTimeout(${act.ms});`);
        break;

      case 'scroll':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Scroll ${act.direction}`);
        generatedSteps.push(
          `  await page.mouse.wheel(0, ${act.direction === 'down' ? act.amount ?? 400 : -(act.amount ?? 400)});`
        );
        break;

      case 'upload_file':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Upload File`);
        generatedSteps.push(
          `  await page.locator(${JSON.stringify(act.selector)}).first().setInputFiles(${JSON.stringify(act.filePath)});`
        );
        break;

      case 'expect_download':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Expect Download`);
        generatedSteps.push(`  await Promise.all([`);
        generatedSteps.push(`    page.waitForEvent('download'),`);
        generatedSteps.push(`    page.locator(${JSON.stringify(act.triggerSelector)}).first().click(),`);
        generatedSteps.push(`  ]);`);
        break;

      case 'handle_dialog':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Handle Dialog (${act.response})`);
        generatedSteps.push(
          `  page.once('dialog', async (d) => { await d.${act.response === 'accept' ? `accept(${act.promptText ? JSON.stringify(act.promptText) : ''})` : 'dismiss()'}; });`
        );
        break;

      case 'drag_and_drop':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Drag and Drop`);
        generatedSteps.push(
          `  await page.dragAndDrop(${JSON.stringify(act.sourceSelector)}, ${JSON.stringify(act.targetSelector)});`
        );
        break;

      case 'switch_tab':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Switch Tab`);
        generatedSteps.push(`  const pages = page.context().pages();`);
        generatedSteps.push(`  await pages[${act.tabIndex ?? 'pages.length - 1'}]?.bringToFront();`);
        break;

      case 'iframe_action':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: iFrame ${act.innerAction}`);
        generatedSteps.push(
          act.innerAction === 'type'
            ? `  await page.frameLocator(${JSON.stringify(act.frameSelector)}).locator(${JSON.stringify(act.selector)}).first().fill(${JSON.stringify(act.text || '')});`
            : `  await page.frameLocator(${JSON.stringify(act.frameSelector)}).locator(${JSON.stringify(act.selector)}).first().click();`
        );
        break;

      case 'finish':
        generatedSteps.push(`  // Step ${step.stepNumber} [${label}]: Finish (${act.reason})`);
        break;

      default:
        generatedSteps.push(
          `  // Step ${step.stepNumber} [${label}]: Unsupported action ${(act as any).type}`
        );
    }
  }

  return generatedSteps;
}

function telemetryBlock(): string {
  return `    const consoleErrors: string[] = [];
    const serverErrors: number[] = [];
    const networkFailures: string[] = [];
    const networkEntries: NetworkEntry[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message || String(err));
    });
    page.on('request', (req) => {
      networkEntries.push({
        method: req.method(),
        url: req.url(),
        status: 0,
      });
    });
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(res.status());
    });
    page.on('requestfailed', (req) => {
      networkFailures.push(\`\${req.method()} \${req.url()} (\${req.failure()?.errorText || 'unknown'})\`);
    });`;
}

function helperBlock(): string {
  return `type NetworkEntry = { method: string; url: string; status: number };

function matchesUrl(url: string, pattern?: string): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(pattern, 'i').test(url);
  } catch {
    return url.toLowerCase().includes(pattern.toLowerCase());
  }
}

async function clickWithDeadClickGuard(
  page: Page,
  selector: string,
  networkEntries: NetworkEntry[],
  label: string,
  doubleClick = false
): Promise<void> {
  const before = await page.evaluate(() => ({
    url: location.href,
    html: document.body?.innerHTML || '',
  }));
  const networkBefore = networkEntries.length;

  if (doubleClick) {
    await page.locator(selector).first().dblclick({ delay: 50 });
  } else {
    await page.locator(selector).first().click();
  }
  await page.waitForTimeout(300);

  const after = await page.evaluate(() => ({
    url: location.href,
    html: document.body?.innerHTML || '',
  }));

  const changed =
    before.url !== after.url ||
    before.html !== after.html ||
    networkEntries.length > networkBefore;

  expect(
    changed,
    \`Dead click detected on \${label} (\${selector}): no DOM change, URL change, or network request\`
  ).toBe(true);
}

const auditHorizontalOverflowInPage = ${auditHorizontalOverflowInPage.toString()};

const auditClippedTextInPage = ${auditClippedTextInPage.toString()};

const auditContrastInPage = ${auditContrastInPage.toString()};

const auditA11yInPage = ${auditA11yInPage.toString()};`;
}

function checkAssertions(scenario: Scenario, steps: Step[]): string[] {
  const checks = compileScenarioChecks(scenario);
  const hasClicks = steps.some(
    (step) => step.action.type === 'click' || step.action.type === 'double_click'
  );
  const assertions: string[] = [];
  let counter = 0;

  for (const check of checks) {
    const index = counter++;
    const description = JSON.stringify(check.description);

    switch (check.kind) {
      case 'no_5xx':
        assertions.push(`    expect(serverErrors, ${description}).toHaveLength(0);`);
        break;

      case 'no_console_error': {
        const ignore = JSON.stringify([...new Set([...DEFAULT_CONSOLE_IGNORE, ...(check.ignore || [])])]);
        assertions.push(
          `    expect(consoleErrors.filter((msg) => !${ignore}.some((pattern) => msg.includes(pattern))), ${description}).toHaveLength(0);`
        );
        break;
      }

      case 'no_network_error':
        assertions.push(`    expect(networkFailures, ${description}).toHaveLength(0);`);
        break;

      case 'no_dead_click':
        if (hasClicks) {
          assertions.push(
            `    // ${description}: every click above is wrapped with clickWithDeadClickGuard().`
          );
        } else {
          assertions.push(
            `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (no click was executed)' });`
          );
        }
        break;

      case 'no_stuck_loop':
        assertions.push(
          `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (validated by Gremlin runtime telemetry)' });`
        );
        break;

      case 'no_horizontal_overflow':
        assertions.push(`    const overflowAudit_${index} = await page.evaluate(auditHorizontalOverflowInPage);`);
        assertions.push(
          `    expect(overflowAudit_${index}.ok, ${description} + ': ' + overflowAudit_${index}.evidence).toBe(true);`
        );
        break;

      case 'no_clipped_text':
        assertions.push(`    const clippedAudit_${index} = await page.evaluate(auditClippedTextInPage);`);
        assertions.push(
          `    expect(clippedAudit_${index}.violations, ${description}).toHaveLength(${check.maxViolations ?? 0});`
        );
        break;

      case 'a11y_contrast':
        assertions.push(`    const contrastAudit_${index} = await page.evaluate(auditContrastInPage);`);
        assertions.push(
          `    expect(contrastAudit_${index}.violations, ${description}).toHaveLength(${check.maxViolations ?? 0});`
        );
        break;

      case 'a11y_basic':
        assertions.push(`    const a11yAudit_${index} = await page.evaluate(auditA11yInPage);`);
        assertions.push(
          `    expect(a11yAudit_${index}.violations, ${description}).toHaveLength(${check.maxViolations ?? 0});`
        );
        break;

      case 'visible':
      case 'not_visible': {
        if (!check.selector) {
          assertions.push(
            `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (no selector)' });`
          );
          break;
        }
        const expected = check.kind === 'visible';
        assertions.push(
          `    expect(await page.locator(${JSON.stringify(check.selector)}).first().isVisible(), ${description}).toBe(${expected});`
        );
        break;
      }

      case 'text_contains':
      case 'text_not_contains':
      case 'text_equals':
      case 'text_matches':
      case 'text_not_matches': {
        if (!check.selector) {
          assertions.push(
            `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (no selector)' });`
          );
          break;
        }
        assertions.push(
          `    const text_${index} = (await page.locator(${JSON.stringify(check.selector)}).first().innerText()).trim();`
        );
        if (check.kind === 'text_contains') {
          assertions.push(
            `    expect(text_${index}, ${description}).toContain(${JSON.stringify(check.value || '')});`
          );
        } else if (check.kind === 'text_not_contains') {
          assertions.push(
            `    expect(text_${index}, ${description}).not.toContain(${JSON.stringify(check.value || '')});`
          );
        } else if (check.kind === 'text_equals') {
          assertions.push(
            `    expect(text_${index}, ${description}).toBe(${JSON.stringify(check.value || '')});`
          );
        } else if (check.kind === 'text_matches') {
          assertions.push(
            `    expect(text_${index}, ${description}).toMatch(new RegExp(${JSON.stringify(check.pattern || '')}, 'i'));`
          );
        } else {
          assertions.push(
            `    expect(text_${index}, ${description}).not.toMatch(new RegExp(${JSON.stringify(check.pattern || '')}, 'i'));`
          );
        }
        break;
      }

      case 'url_matches':
        assertions.push(
          `    expect(page.url(), ${description}).toMatch(new RegExp(${JSON.stringify(check.pattern || '')}, 'i'));`
        );
        break;

      case 'network_count': {
        const method = JSON.stringify(check.method || '');
        const urlMatches = JSON.stringify(check.urlMatches || '');
        assertions.push(
          `    const matchingRequests_${index} = networkEntries.filter((entry) => (${method} ? entry.method === ${method} : true) && matchesUrl(entry.url, ${urlMatches}));`
        );
        if (check.min !== undefined) {
          assertions.push(
            `    expect(matchingRequests_${index}.length, ${description} + ' (minimum ${check.min})').toBeGreaterThanOrEqual(${check.min});`
          );
        }
        if (check.max !== undefined) {
          assertions.push(
            `    expect(matchingRequests_${index}.length, ${description} + ' (maximum ${check.max})').toBeLessThanOrEqual(${check.max});`
          );
        }
        if (check.min === undefined && check.max !== undefined) {
          assertions.push(
            `    if (matchingRequests_${index}.length === 0) test.info().annotations.push({ type: 'unverified', description: ${description} + ' (endpoint was not exercised)' });`
          );
        }
        break;
      }

      case 'element_not_clipped': {
        if (!check.selector) {
          assertions.push(
            `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (no selector)' });`
          );
          break;
        }
        assertions.push(
          `    const clip_${index} = await page.locator(${JSON.stringify(check.selector)}).first().evaluate((el) => { const htmlEl = el as HTMLElement; return { clipped: htmlEl.scrollHeight > htmlEl.clientHeight + 2 || htmlEl.scrollWidth > htmlEl.clientWidth + 2, textOverflow: getComputedStyle(htmlEl).textOverflow }; });`
        );
        assertions.push(
          `    expect(clip_${index}.clipped && clip_${index}.textOverflow !== 'ellipsis', ${description}).toBe(false);`
        );
        break;
      }

      case 'element_enabled':
      case 'element_disabled': {
        if (!check.selector) {
          assertions.push(
            `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (no selector)' });`
          );
          break;
        }
        const expected = check.kind === 'element_enabled';
        assertions.push(
          `    expect(await page.locator(${JSON.stringify(check.selector)}).first().isEnabled(), ${description}).toBe(${expected});`
        );
        break;
      }

      case 'element_clickable': {
        if (!check.selector) {
          assertions.push(
            `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (no selector)' });`
          );
          break;
        }
        assertions.push(
          `    const clickTrial_${index} = await page.locator(${JSON.stringify(check.selector)}).first().click({ trial: true, timeout: ${check.timeoutMs ?? 2000} }).then(() => null).catch((err) => err.message);`
        );
        assertions.push(`    expect(clickTrial_${index}, ${description}).toBeNull();`);
        break;
      }

      case 'element_not_obstructed': {
        if (!check.selector) {
          assertions.push(
            `    test.info().annotations.push({ type: 'unverified', description: ${description} + ' (no selector)' });`
          );
          break;
        }
        const selector = JSON.stringify(check.selector);
        assertions.push(
          `    const target_${index} = page.locator(${selector}).first();`,
          `    await target_${index}.evaluate((el) => el.scrollIntoView({ block: 'end', inline: 'nearest' })).catch(() => {});`,
          `    await page.waitForTimeout(100);`,
          `    const obstruction_${index} = await target_${index}.evaluate((el) => { const rect = el.getBoundingClientRect(); const x = Math.min(window.innerWidth - 1, Math.max(0, rect.left + rect.width / 2)); const y = Math.min(window.innerHeight - 1, Math.max(0, rect.top + rect.height / 2)); const top = document.elementFromPoint(x, y) as HTMLElement | null; return { obstructed: !top || !(top === el || el.contains(top) || top.contains(el)), topTag: top?.tagName.toLowerCase() || null, topId: top?.id || null }; }).catch(() => ({ obstructed: true, topTag: null, topId: null }));`,
          `    expect(obstruction_${index}.obstructed, ${description} + ' (obstructed by <' + (obstruction_${index}.topTag || 'unknown') + '>)').toBe(false);`
        );
        break;
      }

      case 'manual_review':
      default:
        assertions.push(
          `    test.info().annotations.push({ type: 'unverified', description: ${description} });`
        );
        break;
    }
  }

  return assertions;
}

function scenarioTest(
  scenario: Scenario,
  targetUrl: string,
  steps: Step[],
  viewport?: 'desktop' | 'tablet' | 'mobile'
): string {
  const checks = compileScenarioChecks(scenario);
  const hasDeadClickCheck = checks.some((check) => check.kind === 'no_dead_click');
  const generatedSteps = stepLines(steps, hasDeadClickCheck);
  const assertions = checkAssertions(scenario, steps);
  const vp = scenario.viewport || viewport;
  const vpLine =
    vp === 'mobile'
      ? 'await page.setViewportSize({ width: 390, height: 844 });\n    '
      : vp === 'tablet'
        ? 'await page.setViewportSize({ width: 768, height: 1024 });\n    '
        : '';

  return `  test(${JSON.stringify(scenario.title)}, async ({ page }) => {
${telemetryBlock()}

    // Initial navigation
    ${vpLine}await page.goto(${JSON.stringify(
    targetUrl
  )}, { waitUntil: 'networkidle' });

${generatedSteps.length > 0 ? generatedSteps.join('\n\n') : '    // No executable steps were recorded for this scenario.'}

    // Deterministic assertions compiled from scenario expectations
${assertions.length > 0 ? assertions.join('\n') : "    // No deterministic checks were compiled for this scenario."}
  });`;
}

function legacyTest(
  runId: string,
  targetUrl: string,
  steps: Step[],
  findings: Finding[],
  viewport?: 'desktop' | 'tablet' | 'mobile'
): string {
  const primaryFinding = findings[0];
  const testTitle = primaryFinding ? `Regression: ${primaryFinding.title}` : `Regression Run ${runId}`;
  const vpLine =
    viewport === 'mobile'
      ? 'await page.setViewportSize({ width: 390, height: 844 });\n    '
      : viewport === 'tablet'
        ? 'await page.setViewportSize({ width: 768, height: 1024 });\n    '
        : '';
  const generatedSteps = stepLines(steps);

  return `  test(${JSON.stringify(testTitle)}, async ({ page }) => {
${telemetryBlock()}

    // Initial navigation
    ${vpLine}await page.goto('${targetUrl}', { waitUntil: 'networkidle' });

${generatedSteps.join('\n\n')}

    // Baseline telemetry assertions
    expect(serverErrors, 'Server should not return HTTP 5xx errors').toHaveLength(0);
    expect(consoleErrors, 'Client application should not throw unhandled errors').toHaveLength(0);
  });`;
}

export function exportRegressionSpec(
  runId: string,
  targetUrl: string,
  steps: Step[],
  findings: Finding[],
  viewport?: 'desktop' | 'tablet' | 'mobile',
  scenarios?: Scenario[]
): string {
  const executableScenarios = (scenarios || []).filter((scenario) =>
    steps.some((step) => step.scenarioId === scenario.id)
  );

  const tests =
    executableScenarios.length > 0
      ? executableScenarios
          .map((scenario) =>
            scenarioTest(
              scenario,
              targetUrl,
              steps.filter((step) => step.scenarioId === scenario.id),
              viewport
            )
          )
          .join('\n\n')
      : legacyTest(runId, targetUrl, steps, findings, viewport);

  const specContent = `/**
 * Gremlin Autonomous QA Test Runner
 * Auto-generated Regression Spec for Run: ${runId}
 * Target URL: ${targetUrl}
 * Generated At: ${new Date().toISOString()}
 * Findings Count: ${findings.length}
 * Scenarios: ${executableScenarios.length || 'legacy single-flow'}
 *
 * Deterministic checks are compiled from each scenario's expectations.
 * Criteria that cannot be proven deterministically are reported as Playwright
 * annotations instead of being silently treated as passed.
 */

import { test, expect, type Page } from '@playwright/test';

${helperBlock()}

test.describe('Gremlin Automated Regression Suite', () => {
${tests}
});
`;

  storage.saveRegressionSpec(runId, specContent);
  return specContent;
}

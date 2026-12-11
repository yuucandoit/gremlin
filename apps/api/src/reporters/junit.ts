import type { Finding, RunReport } from '@gremlin/shared';

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function findingFailureBody(finding: Finding): string {
  const lines = [
    finding.description,
    '',
    `Severity: ${finding.severity}`,
    `Category: ${finding.category}`,
    `Fingerprint: ${finding.fingerprint || 'n/a'}`,
    `Suggested fix: ${finding.suggestedFix}`,
  ];
  if (finding.reproductionSteps.length > 0) {
    lines.push('', 'Reproduction:', ...finding.reproductionSteps);
  }
  if (finding.evidence && Object.keys(finding.evidence).length > 0) {
    lines.push('', 'Evidence:', JSON.stringify(finding.evidence, null, 2).slice(0, 4000));
  }
  return lines.join('\n');
}

/**
 * JUnit XML for GitLab/Jenkins/GitHub Actions test reporters.
 * Scenarios become test cases; findings become failure elements.
 */
export function buildJUnitReport(report: RunReport): string {
  const scenarios = (report.scenarios || []).filter(
    (scenario) => scenario.enabled || scenario.status !== 'pending'
  );
  const findings = report.findings || [];
  const cases: string[] = [];
  let failures = 0;
  let skipped = 0;

  const usedFindingIds = new Set<string>();

  const findingForScenario = (scenarioId: string) =>
    findings.filter((finding) => finding.scenarioId === scenarioId);

  for (const scenario of scenarios) {
    const scenarioFindings = findingForScenario(scenario.id);
    scenarioFindings.forEach((finding) => usedFindingIds.add(finding.id));

    const failureXml = scenarioFindings
      .map((finding) => {
        failures += 1;
        return `      <failure message="${escapeXml(`[${finding.severity}] ${finding.title}`)}" type="${escapeXml(
          `gremlin.${finding.category}`
        )}">${escapeXml(findingFailureBody(finding))}</failure>`;
      })
      .join('\n');

    const skippedXml =
      scenario.status === 'skipped' || scenario.status === 'blocked'
        ? `      <skipped message="${escapeXml(scenario.verdict || scenario.status)}"/>\n`
        : '';

    if (skippedXml) skipped += 1;

    cases.push(
      `    <testcase classname="gremlin.scenario" name="${escapeXml(scenario.title)}" time="0">\n` +
        skippedXml +
        (failureXml ? `${failureXml}\n` : '') +
        `    </testcase>`
    );
  }

  // Findings not bound to a scenario (e.g. manual runs / cross-scenario crash).
  for (const finding of findings) {
    if (usedFindingIds.has(finding.id)) continue;
    failures += 1;
    cases.push(
      `    <testcase classname="${escapeXml(`gremlin.${finding.category}`)}" name="${escapeXml(
        finding.title
      )}" time="0">\n` +
        `      <failure message="${escapeXml(`[${finding.severity}] ${finding.title}`)}" type="${escapeXml(
          `gremlin.${finding.category}`
        )}">${escapeXml(findingFailureBody(finding))}</failure>\n` +
        `    </testcase>`
    );
  }

  if (cases.length === 0) {
    cases.push(`    <testcase classname="gremlin" name="No defects detected" time="0"/>`);
  }

  const tests = cases.length;
  const regression = report.regression?.summary;

  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="Gremlin QA" tests="${tests}" failures="${failures}" skipped="${skipped}" time="0">
  <testsuite name="Gremlin QA" tests="${tests}" failures="${failures}" skipped="${skipped}" time="0">
    <properties>
      <property name="gremlin.runId" value="${escapeXml(report.run.id)}"/>
      <property name="gremlin.projectKey" value="${escapeXml(report.regression?.projectKey || report.run.url)}"/>
      <property name="gremlin.newFindings" value="${regression?.new ?? 0}"/>
      <property name="gremlin.regressedFindings" value="${regression?.regressed ?? 0}"/>
      <property name="gremlin.fixedFindings" value="${regression?.fixed ?? 0}"/>
    </properties>
${cases.join('\n')}
  </testsuite>
</testsuites>
`;
}

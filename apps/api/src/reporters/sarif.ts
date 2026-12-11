import type { Finding, RunReport, Severity } from '@gremlin/shared';

function sarifLevel(severity: Severity): 'error' | 'warning' | 'note' {
  if (severity === 'CRITICAL' || severity === 'HIGH') return 'error';
  if (severity === 'MEDIUM') return 'warning';
  return 'note';
}

function ruleForCategory(category: string) {
  return {
    id: `gremlin/${category}`,
    name: `Gremlin ${category} defect`,
    shortDescription: { text: `Gremlin ${category} finding` },
    fullDescription: {
      text: `Defects discovered by Gremlin deterministic QA checks in the ${category} category.`,
    },
    help: {
      text: 'Review the finding evidence, reproduction steps, and suggested fix in the Gremlin run report.',
    },
    properties: { tags: ['qa', 'gremlin', category] },
  };
}

function findingProperties(finding: Finding, report: RunReport) {
  const regressionFinding = report.regression?.findings.find(
    (item) => item.finding.id === finding.id
  );
  return {
    severity: finding.severity,
    category: finding.category,
    fingerprint: finding.fingerprint || null,
    lifecycle: regressionFinding?.lifecycle || null,
    ledgerStatus: regressionFinding?.ledger.status || null,
    suggestedFix: finding.suggestedFix,
    runId: report.run.id,
    projectKey: report.regression?.projectKey || report.run.url,
    reproductionSteps: finding.reproductionSteps,
  };
}

/**
 * SARIF 2.1.0 report for GitHub code scanning / Azure DevOps.
 */
export function buildSarifReport(report: RunReport): string {
  const categories = [...new Set(report.findings.map((finding) => finding.category))];
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'Gremlin',
            informationUri: 'https://github.com/',
            version: '0.1.0',
            rules: categories.map(ruleForCategory),
          },
        },
        invocations: [
          {
            executionSuccessful: report.run.status === 'completed',
            exitCode: report.run.status === 'completed' ? 0 : 1,
            properties: {
              runId: report.run.id,
              url: report.run.url,
              mode: report.run.mode,
            },
          },
        ],
        properties: {
          runId: report.run.id,
          projectKey: report.regression?.projectKey || report.run.url,
          regressionSummary: report.regression?.summary || null,
        },
        results: report.findings.map((finding) => ({
          ruleId: `gremlin/${finding.category}`,
          level: sarifLevel(finding.severity),
          message: {
            text: `[${finding.severity}] ${finding.title}\n\n${finding.description}`,
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: report.run.url,
                },
                region: {
                  startLine: Math.max(1, finding.firstDetectedStep || 1),
                  startColumn: 1,
                },
              },
            },
          ],
          partialFingerprints: {
            gremlinFingerprint: finding.fingerprint || finding.id,
          },
          properties: findingProperties(finding, report),
        })),
      },
    ],
  };

  return JSON.stringify(sarif, null, 2);
}

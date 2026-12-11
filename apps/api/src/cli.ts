#!/usr/bin/env bun
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runAgentLoop } from './agent/loop';
import { PERSONAS } from './agent/personas';
import { runMigrations } from './db/migrate';
import { runsRepo } from './db/repo/runs';
import { sessionManager } from './lib/session';
import { storage } from './lib/storage';
import { buildRunReport } from './report/service';
import { buildJUnitReport } from './reporters/junit';
import { buildSarifReport } from './reporters/sarif';
import type { RunReport, Severity } from '@gremlin/shared';

type FailOn = 'critical' | 'high' | 'medium' | 'low' | 'none' | 'new';

interface CliOptions {
  url: string;
  persona: string;
  viewport: 'desktop' | 'mobile';
  maxSteps: number;
  timeoutMs: number;
  failOn: FailOn;
  baseline?: string;
  reporters: Set<string>;
  out?: string;
  authUser?: string;
  authPass?: string;
  loginUrl?: string;
  authTimeoutMs: number;
  json: boolean;
}

const HELP = `
Gremlin CI Runner
=================

Usage:
  bun run gremlin -- --url <target-url> [options]

Required:
  --url <url>                 Target application URL

Run options:
  --persona <id>              gremlin | shopper | skeptic | speed_demon | keyboard_navigator
  --viewport <desktop|mobile> Default: desktop
  --max-steps <n>             Default: 20
  --timeout-ms <ms>           Default: 60000
  --auth-user <value>         Upfront login username/email
  --auth-pass <value>         Upfront login password
  --login-url <url>           Optional explicit login URL
  --auth-timeout-ms <ms>      Default: 15000

CI options:
  --fail-on <level>           critical | high | medium | low | none | new (default: high)
  --baseline <runId>          Compare findings against a baseline run
  --reporter <list>           junit,sarif,json (default: all)
  --out <dir>                 Output directory (default: data/runs/<runId>/ci)
  --json                      Print machine-readable JSON summary

Exit codes:
  0  no blocking findings
  1  blocking finding / new regression
  2  infrastructure or run failure
`;

function parseArgs(argv: string[]): { options?: CliOptions; help?: boolean; error?: string } {
  const args = new Map<string, string | true>();

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (!arg.startsWith('--')) continue;

    const key = arg.slice(2);
    const next = argv[index + 1];
    if (next && !next.startsWith('--')) {
      args.set(key, next);
      index++;
    } else {
      args.set(key, true);
    }
  }

  const url = args.get('url');
  if (typeof url !== 'string' || !url) {
    return { error: 'Missing required --url <target-url>.' };
  }

  const failOn = String(args.get('fail-on') || 'high').toLowerCase() as FailOn;
  if (!['critical', 'high', 'medium', 'low', 'none', 'new'].includes(failOn)) {
    return { error: `Invalid --fail-on value: ${failOn}` };
  }

  const viewport = String(args.get('viewport') || 'desktop').toLowerCase();
  if (viewport !== 'desktop' && viewport !== 'mobile') {
    return { error: '--viewport must be desktop or mobile.' };
  }

  const reporterList = String(args.get('reporter') || 'junit,sarif,json')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  const validReporters = new Set(['junit', 'sarif', 'json']);
  for (const reporter of reporterList) {
    if (!validReporters.has(reporter)) {
      return { error: `Unknown reporter: ${reporter}` };
    }
  }

  const numeric = (key: string, fallback: number) => {
    const raw = args.get(key);
    if (typeof raw !== 'string') return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };

  return {
    options: {
      url: url.replace(/\/$/, ''),
      persona: String(args.get('persona') || 'gremlin'),
      viewport: viewport as 'desktop' | 'mobile',
      maxSteps: numeric('max-steps', 20),
      timeoutMs: numeric('timeout-ms', 60000),
      failOn,
      baseline: typeof args.get('baseline') === 'string' ? String(args.get('baseline')) : undefined,
      reporters: new Set(reporterList),
      out: typeof args.get('out') === 'string' ? String(args.get('out')) : undefined,
      authUser: typeof args.get('auth-user') === 'string' ? String(args.get('auth-user')) : undefined,
      authPass: typeof args.get('auth-pass') === 'string' ? String(args.get('auth-pass')) : undefined,
      loginUrl: typeof args.get('login-url') === 'string' ? String(args.get('login-url')) : undefined,
      authTimeoutMs: numeric('auth-timeout-ms', 15000),
      json: args.get('json') === true,
    },
  };
}

const SEVERITY_RANK: Record<Severity, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export function determineExitCode(report: RunReport, failOn: FailOn): number {
  if (report.run.status !== 'completed') return 2;

  const regression = report.regression?.summary;
  if (failOn === 'none') return 0;

  if (failOn === 'new') {
    return (regression?.new || 0) + (regression?.regressed || 0) > 0 ? 1 : 0;
  }

  const threshold = SEVERITY_RANK[failOn.toUpperCase() as Severity];
  const blocking = report.findings.some((finding) => SEVERITY_RANK[finding.severity] >= threshold);
  return blocking ? 1 : 0;
}

function printHumanSummary(report: RunReport, files: string[], exitCode: number): void {
  const regression = report.regression?.summary;
  console.log('');
  console.log('👾 Gremlin CI Run');
  console.log('=================');
  console.log(`Run ID     : ${report.run.id}`);
  console.log(`Target     : ${report.run.url}`);
  console.log(`Status     : ${report.run.status}`);
  console.log(`Steps      : ${report.stats.totalSteps}`);
  console.log(`Signals    : ${report.stats.totalSignals}`);
  console.log(`Findings   : ${report.stats.totalFindings}`);
  console.log(
    `Severity   : CRITICAL=${report.stats.criticalCount} HIGH=${report.stats.highCount} MEDIUM=${report.stats.mediumCount} LOW=${report.stats.lowCount}`
  );

  if (regression) {
    console.log(
      `Regression : new=${regression.new} known=${regression.known} regressed=${regression.regressed} fixed=${regression.fixed}`
    );
  }

  if (report.findings.length > 0) {
    console.log('\nFindings:');
    for (const finding of report.findings) {
      const lifecycle =
        report.regression?.findings.find((item) => item.finding.id === finding.id)?.lifecycle ||
        'unknown';
      console.log(
        `- [${finding.severity}] [${lifecycle}] ${finding.title} (${finding.fingerprint || 'no-fingerprint'})`
      );
    }
  }

  if (files.length > 0) {
    console.log('\nArtifacts:');
    for (const file of files) console.log(`- ${file}`);
  }

  console.log(`\nExit code: ${exitCode}`);
}

async function main(): Promise<number> {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(HELP.trim());
    return 0;
  }
  if (parsed.error || !parsed.options) {
    console.error(`❌ ${parsed.error || 'Invalid arguments'}`);
    console.error(HELP.trim());
    return 2;
  }

  const options = parsed.options;
  if (!PERSONAS[options.persona]) {
    console.error(`❌ Unknown persona '${options.persona}'. Available: ${Object.keys(PERSONAS).join(', ')}`);
    return 2;
  }

  process.env.GREMLIN_AUTH_TIMEOUT_MS = String(options.authTimeoutMs);
  runMigrations();

  const runId = `cli-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  runsRepo.create({
    id: runId,
    url: options.url,
    mode: 'auto',
    personaId: options.persona,
    viewport: options.viewport,
    maxSteps: options.maxSteps,
    timeoutMs: options.timeoutMs,
    autoApprove: true,
  });

  if (options.authUser) {
    sessionManager.setCredentials(runId, {
      username: options.authUser,
      password: options.authPass || '',
      loginUrl: options.loginUrl,
    });
  }

  try {
    await runAgentLoop(runId);
  } catch (err: any) {
    console.error(`❌ Gremlin run failed: ${err?.message || String(err)}`);
    return 2;
  }

  const report = buildRunReport(runId, options.baseline || null);
  if (!report) {
    console.error('❌ Run report could not be built.');
    return 2;
  }

  const outDir = options.out || join(storage.getRunDir(runId), 'ci');
  mkdirSync(outDir, { recursive: true });

  const files: string[] = [];
  const reportJson = JSON.stringify(report, null, 2);

  if (options.reporters.has('json')) {
    const file = join(outDir, 'gremlin-report.json');
    writeFileSync(file, reportJson, 'utf-8');
    files.push(file);
  }

  if (options.reporters.has('junit')) {
    const file = join(outDir, 'junit.xml');
    writeFileSync(file, buildJUnitReport(report), 'utf-8');
    files.push(file);
  }

  if (options.reporters.has('sarif')) {
    const file = join(outDir, 'gremlin.sarif');
    writeFileSync(file, buildSarifReport(report), 'utf-8');
    files.push(file);
  }

  const exitCode = determineExitCode(report, options.failOn);

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          runId,
          status: report.run.status,
          exitCode,
          stats: report.stats,
          regression: report.regression?.summary || null,
          findings: report.findings.map((finding) => ({
            id: finding.id,
            fingerprint: finding.fingerprint,
            title: finding.title,
            severity: finding.severity,
            category: finding.category,
            lifecycle:
              report.regression?.findings.find((item) => item.finding.id === finding.id)?.lifecycle ||
              null,
          })),
          artifacts: files,
        },
        null,
        2
      )
    );
  } else {
    printHumanSummary(report, files, exitCode);
  }

  return exitCode;
}

if (import.meta.main) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 2;
    });
}

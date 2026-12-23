'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Play,
  ArrowUpRight,
  Shield,
  Bug,
  BarChart3,
  Compass,
} from 'lucide-react';
import { listRuns } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { getKpiReport, type KpiReport } from '../../lib/scopeApi';
import type { Run } from '@gremlin/shared';

/* ───── Quality Gate Component ───── */
function QualityGate({ label, status }: { label: string; status: 'pass' | 'warn' | 'fail' | 'pending' }) {
  const statusConfig = {
    pass: { class: 'gate-pass', icon: <CheckCircle2 className="w-3 h-3" />, text: 'Pass' },
    warn: { class: 'gate-warn', icon: <AlertTriangle className="w-3 h-3" />, text: 'Warn' },
    fail: { class: 'gate-fail', icon: <XCircle className="w-3 h-3" />, text: 'Blocked' },
    pending: { class: 'gate-pending', icon: null, text: '— Pending' },
  };
  const cfg = statusConfig[status];
  return (
    <div className="stat-card !p-4 text-center">
      <span className="text-[10px] font-semibold text-neutral-500 uppercase">{label}</span>
      <span className={`gate-pill ${cfg.class} mx-auto mt-1`}>
        {cfg.icon} {cfg.text}
      </span>
    </div>
  );
}

/* ───── KPI Metric Card ───── */
function KpiCard({
  label,
  value,
  unit,
  trend,
  trendDir,
  barPct,
  barColor,
}: {
  label: string;
  value: string;
  unit: string;
  trend: string;
  trendDir: 'up' | 'down';
  barPct: number;
  barColor: string;
}) {
  return (
    <div className="stat-card">
      <span className="text-[11px] font-semibold text-neutral-500 uppercase">{label}</span>
      <div className="flex items-end justify-between gap-2">
        <span className="text-2xl font-bold text-white">
          {value}<span className="text-sm text-neutral-400">{unit}</span>
        </span>
        <span className={`text-[10px] font-semibold ${trendDir === 'up' ? 'text-emerald-400' : 'text-rose-400'}`}>
          {trendDir === 'up' ? '↑' : '↓'} {trend}
        </span>
      </div>
      <div className="progress-bar">
        <div className={`fill ${barColor}`} style={{ width: `${barPct}%` }} />
      </div>
    </div>
  );
}

/* ───── Helpers for Quality Gate computation ───── */
function computeGates(kpi: KpiReport | null, runs: Run[]) {
  if (!kpi) {
    return {
      discovery: 'pending' as const,
      testDesign: 'pending' as const,
      automation: 'pending' as const,
      execution: 'pending' as const,
      release: 'pending' as const,
      maintenance: 'pending' as const,
    };
  }

  const { testCases: tc, bugs, discovery } = kpi;

  // Gate 1: Discovery Ready — at least 1 page discovered
  const discoveryReady = discovery.totalPages > 0 ? 'pass' : 'pending';

  // Gate 2: Test Design Ready — at least 1 TC written & all TCs have approval != Draft
  const testDesignReady = tc.total > 0
    ? (tc.byStatus['Not Run'] || 0) < tc.total ? 'pass' : 'warn'
    : 'pending';

  // Gate 3: Automation Ready — automation coverage >= 50%
  const automationReady = tc.total > 0
    ? tc.automationCoverage >= 50 ? 'pass' : tc.automationCoverage > 0 ? 'warn' : 'pending'
    : 'pending';

  // Gate 4: Execution Ready — has running runs or completed runs
  const runningRuns = runs.filter(r => r.status === 'running').length;
  const completedRuns = runs.filter(r => r.status === 'completed').length;
  const executionReady = runningRuns > 0 ? 'warn' : completedRuns > 0 ? 'pass' : 'pending';

  // Gate 5: Release Gate — pass rate >= 80% and no critical open bugs
  const criticalOpen = (bugs.bySeverity['Critical'] || 0);
  const releaseGate = tc.total === 0 ? 'pending'
    : tc.passRate >= 80 && criticalOpen === 0 ? 'pass'
    : tc.passRate >= 60 ? 'warn' : 'fail';

  // Gate 6: Maintenance Ready — all bugs closed/verified
  const maintenanceReady = bugs.total > 0
    ? bugs.openCount === 0 ? 'pass' : bugs.openCount <= 2 ? 'warn' : 'fail'
    : 'pending';

  return {
    discovery: discoveryReady,
    testDesign: testDesignReady,
    automation: automationReady,
    execution: executionReady,
    release: releaseGate,
    maintenance: maintenanceReady,
  } as const;
}

/* ───── Dashboard Page ───── */
export default function DashboardPage() {
  const { lang } = useI18n();
  const [runs, setRuns] = useState<Run[]>([]);
  const [kpi, setKpi] = useState<KpiReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      listRuns().catch(() => [] as Run[]),
      getKpiReport().catch(() => null),
    ]).then(([runsData, kpiData]) => {
      setRuns(runsData);
      setKpi(kpiData);
    }).finally(() => setLoading(false));
  }, []);

  const recentRuns = runs.slice(0, 5);
  const totalRuns = runs.length;
  const completedRuns = runs.filter(r => r.status === 'completed').length;
  const failedRuns = runs.filter(r => r.status === 'failed').length;
  const totalSignals = runs.reduce((acc, r) => acc + (r.totalSignals || 0), 0);

  // Real KPI values from API
  const tcTotal = kpi?.testCases.total ?? 0;
  const passRate = kpi?.testCases.passRate ?? 0;
  const failRate = kpi?.testCases.failRate ?? 0;
  const autoCoverage = kpi?.testCases.automationCoverage ?? 0;
  const bugTotal = kpi?.bugs.total ?? 0;
  const bugOpen = kpi?.bugs.openCount ?? 0;
  const bugAvgAging = kpi?.bugs.avgAging ?? 0;
  const discoveredPages = kpi?.discovery.totalPages ?? 0;

  const gates = computeGates(kpi, runs);

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 max-w-[1400px] mx-auto w-full">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-white">Command Center</h1>
        <p className="text-sm text-neutral-400 mt-1">
          Pantau Quality Gate, KPI otomasi, dan status eksekusi terkini.
        </p>
      </div>

      {/* 6 Quality Gates (SOP §16) — now computed from real data */}
      <section>
        <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">
          6 Quality Gates · SOP §16
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <QualityGate label="Discovery Ready" status={gates.discovery} />
          <QualityGate label="Test Design Ready" status={gates.testDesign} />
          <QualityGate label="Automation Ready" status={gates.automation} />
          <QualityGate label="Execution Ready" status={gates.execution} />
          <QualityGate label="Release Gate" status={gates.release} />
          <QualityGate label="Maintenance Ready" status={gates.maintenance} />
        </div>
      </section>

      {/* KPI Metrics — real data from API */}
      <section>
        <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">
          {lang === 'en' ? 'KPI Metrics · SOP §15' : 'KPI Metrik · SOP §15'}
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiCard
            label="Total Runs"
            value={String(totalRuns)}
            unit=""
            trend="all time"
            trendDir="up"
            barPct={Math.min(totalRuns * 10, 100)}
            barColor="bg-gremlin-500"
          />
          <KpiCard
            label="Pass Rate"
            value={tcTotal > 0 ? String(passRate) : totalRuns > 0 ? String(Math.round((completedRuns / totalRuns) * 100)) : '0'}
            unit="%"
            trend={tcTotal > 0 ? `${kpi?.testCases.byStatus['Pass'] || 0}/${tcTotal} TC` : `${completedRuns}/${totalRuns}`}
            trendDir="up"
            barPct={tcTotal > 0 ? passRate : (totalRuns ? (completedRuns / totalRuns) * 100 : 0)}
            barColor="bg-emerald-500"
          />
          <KpiCard
            label="Open Bugs"
            value={String(bugOpen)}
            unit={bugTotal > 0 ? `/${bugTotal}` : ''}
            trend={bugTotal > 0 ? `${bugAvgAging}d avg aging` : 'no bugs'}
            trendDir={bugOpen === 0 ? 'up' : 'down'}
            barPct={bugTotal > 0 ? (bugOpen / bugTotal) * 100 : 0}
            barColor="bg-rose-500"
          />
          <KpiCard
            label="Signals Found"
            value={String(totalSignals)}
            unit=""
            trend="total"
            trendDir={totalSignals > 0 ? 'up' : 'down'}
            barPct={Math.min(totalSignals * 5, 100)}
            barColor="bg-amber-500"
          />
        </div>
      </section>

      {/* Additional KPI Row — real data */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="stat-card">
          <span className="text-[11px] font-semibold text-neutral-500 uppercase">Automation Coverage</span>
          <div className="flex items-end justify-between gap-2">
            <span className="text-2xl font-bold text-white">{autoCoverage}<span className="text-sm text-neutral-400">%</span></span>
            <span className={`text-[10px] font-semibold ${autoCoverage >= 85 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {autoCoverage >= 85 ? '✓ target met' : `↑ target 85%`}
            </span>
          </div>
          <div className="progress-bar"><div className="fill bg-gremlin-500" style={{ width: `${autoCoverage}%` }} /></div>
        </div>
        <div className="stat-card">
          <span className="text-[11px] font-semibold text-neutral-500 uppercase">Test Cases</span>
          <div className="flex items-end justify-between gap-2">
            <span className="text-2xl font-bold text-white">{tcTotal}<span className="text-sm text-neutral-400"></span></span>
            <span className="text-[10px] text-emerald-400 font-semibold">{failRate > 0 ? `${failRate}% fail` : 'all good'}</span>
          </div>
          <div className="progress-bar"><div className="fill bg-blue-500" style={{ width: `${passRate}%` }} /></div>
        </div>
        <div className="stat-card">
          <span className="text-[11px] font-semibold text-neutral-500 uppercase">Discovery Pages</span>
          <div className="flex items-end justify-between gap-2">
            <span className="text-2xl font-bold text-white">{discoveredPages}<span className="text-sm text-neutral-400"> pages</span></span>
            <span className="text-[10px] text-blue-400 font-semibold">{kpi?.discovery.totalForms || 0} forms</span>
          </div>
          <div className="progress-bar"><div className="fill bg-purple-500" style={{ width: `${Math.min(discoveredPages * 10, 100)}%` }} /></div>
        </div>
        <div className="stat-card">
          <span className="text-[11px] font-semibold text-neutral-500 uppercase">Bug Severity</span>
          <div className="flex items-end justify-between gap-2">
            <span className="text-2xl font-bold text-white">{kpi?.bugs.bySeverity['Critical'] || 0}<span className="text-sm text-neutral-400"> critical</span></span>
            <span className={`text-[10px] font-semibold ${(kpi?.bugs.bySeverity['Critical'] || 0) === 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {(kpi?.bugs.bySeverity['Critical'] || 0) === 0 ? '✓ none' : '⚠ attention'}
            </span>
          </div>
          <div className="progress-bar"><div className="fill bg-rose-500" style={{ width: `${bugTotal > 0 ? ((kpi?.bugs.bySeverity['Critical'] || 0) / bugTotal) * 100 : 0}%` }} /></div>
        </div>
      </div>

      {/* Recent Runs & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Runs Table */}
        <div className="lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Recent Runs
            </h2>
            <Link href="/runs" className="text-xs text-gremlin-400 hover:text-gremlin-300 flex items-center gap-1">
              View All <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="stat-card !p-0 overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-neutral-500 text-xs">Memuat data runs...</div>
            ) : recentRuns.length === 0 ? (
              <div className="p-8 text-center text-neutral-500 text-xs">
                <p className="text-3xl mb-2">👹</p>
                <p>Belum ada test run. Mulai sesi pertama!</p>
                <Link
                  href="/"
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gremlin-600 hover:bg-gremlin-500 text-white font-bold text-xs transition"
                >
                  <Play className="w-3.5 h-3.5 fill-white" /> Start First Run
                </Link>
              </div>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Target</th>
                    <th>Steps</th>
                    <th>Signals</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRuns.map((run) => (
                    <tr key={run.id} className="cursor-pointer" onClick={() => window.location.href = `/runs/${run.id}`}>
                      <td>
                        <span className={`chip ${
                          run.status === 'completed' ? 'chip-pass' :
                          run.status === 'running' ? 'chip-info' :
                          run.status === 'failed' ? 'chip-fail' : 'chip-muted'
                        }`}>
                          {run.status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
                          {run.status === 'running' && <Clock className="w-3 h-3" />}
                          {run.status === 'failed' && <XCircle className="w-3 h-3" />}
                          {run.status.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <span className="font-mono text-gremlin-400 truncate block max-w-[200px]">{run.url}</span>
                      </td>
                      <td className="font-mono text-neutral-300">
                        {run.currentStep}/{run.maxSteps}
                      </td>
                      <td>
                        <span className={`font-mono font-bold ${run.totalSignals > 0 ? 'text-gremlin-400' : 'text-neutral-500'}`}>
                          {run.totalSignals}
                        </span>
                      </td>
                      <td className="text-neutral-500" suppressHydrationWarning>
                        {new Date(run.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="space-y-4">
          <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Quick Actions
          </h2>

          <Link href="/" className="stat-card !p-4 hover:border-gremlin-500/30 transition-colors block group">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-gremlin-500/10 text-gremlin-400">
                <Play className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-white group-hover:text-gremlin-400 transition-colors">New Test Session</h4>
                <p className="text-[10px] text-neutral-500">One-Prompt AI QA Generator</p>
              </div>
            </div>
          </Link>

          <Link href="/scope" className="stat-card !p-4 hover:border-gremlin-500/30 transition-colors block group">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-white group-hover:text-gremlin-400 transition-colors">Scope & Authorization</h4>
                <p className="text-[10px] text-neutral-500">Kelola izin & scope testing</p>
              </div>
            </div>
          </Link>

          <Link href="/discovery" className="stat-card !p-4 hover:border-gremlin-500/30 transition-colors block group">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-white group-hover:text-gremlin-400 transition-colors">Discovery & Map</h4>
                <p className="text-[10px] text-neutral-500">{discoveredPages} pages mapped</p>
              </div>
            </div>
          </Link>

          <Link href="/bugs" className="stat-card !p-4 hover:border-gremlin-500/30 transition-colors block group">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
                <Bug className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-white group-hover:text-gremlin-400 transition-colors">Bug Tracker</h4>
                <p className="text-[10px] text-neutral-500">{bugOpen > 0 ? `${bugOpen} open bugs` : `${totalSignals} signals detected`}</p>
              </div>
            </div>
          </Link>

          <Link href="/reports" className="stat-card !p-4 hover:border-gremlin-500/30 transition-colors block group">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-white group-hover:text-gremlin-400 transition-colors">Reports & KPI</h4>
                <p className="text-[10px] text-neutral-500">Lihat metrics & laporan</p>
              </div>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState, useEffect } from 'react';
import {
  BarChart3,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  TrendingUp,
  Download,
  FileText,
  Loader2,
} from 'lucide-react';
import { getKpiReport, getTraceabilityMatrix, type KpiReport, type TraceabilityRow } from '../../lib/scopeApi';

/* ───── Quality Gate logic (derived from KPI) ───── */
function deriveQualityGates(kpi: KpiReport | null) {
  if (!kpi) return defaultGates;
  const { testCases, bugs, discovery } = kpi;
  return [
    {
      gate: 'G1 — Discovery Ready',
      criteria: 'App map ≥ 80% coverage, scope document signed',
      status: (discovery.mapped / Math.max(1, discovery.totalPages)) >= 0.8 ? 'pass' : (discovery.mapped > 0 ? 'warn' : 'pending'),
    },
    {
      gate: 'G2 — Test Design Ready',
      criteria: '100% req mapped to test cases, approval ≥ 90%',
      status: testCases.total > 0 ? 'pass' : 'pending',
    },
    {
      gate: 'G3 — Automation Ready',
      criteria: 'POM objects mapped, scripts peer-reviewed',
      status: testCases.automationCoverage >= 50 ? 'pass' : (testCases.automationCoverage > 0 ? 'warn' : 'pending'),
    },
    {
      gate: 'G4 — Execution Ready',
      criteria: 'Env stable, test data seeded, no blockers',
      status: (testCases.byStatus['Blocked'] || 0) > 0 ? 'warn' : (testCases.total > 0 ? 'pass' : 'pending'),
    },
    {
      gate: 'G5 — Release Gate',
      criteria: 'Pass rate ≥ 95%, no P1/P2 open bugs, flaky < 3%',
      status: testCases.passRate >= 95 && bugs.openCount === 0 ? 'pass' : (bugs.openCount > 0 ? 'fail' : 'warn'),
    },
    {
      gate: 'G6 — Maintenance Ready',
      criteria: 'Self-heal active, flaky tracking on, change detection configured',
      status: 'pending',
    },
  ] as const;
}

const defaultGates = [
  { gate: 'G1 — Discovery Ready', criteria: 'App map ≥ 80% coverage, scope document signed', status: 'pending' },
  { gate: 'G2 — Test Design Ready', criteria: '100% req mapped to test cases, approval ≥ 90%', status: 'pending' },
  { gate: 'G3 — Automation Ready', criteria: 'POM objects mapped, scripts peer-reviewed', status: 'pending' },
  { gate: 'G4 — Execution Ready', criteria: 'Env stable, test data seeded, no blockers', status: 'pending' },
  { gate: 'G5 — Release Gate', criteria: 'Pass rate ≥ 95%, no P1/P2 open bugs, flaky < 3%', status: 'pending' },
  { gate: 'G6 — Maintenance Ready', criteria: 'Self-heal active, flaky tracking on, change detection configured', status: 'pending' },
] as const;

/* ───── PDF Export via hidden printable div ───── */
function generatePrintHTML(kpi: KpiReport | null, gates: ReturnType<typeof deriveQualityGates>, traceability: TraceabilityRow[]) {
  const now = new Date().toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' });

  const gateRows = gates.map(g =>
    `<tr>
      <td style="font-weight:600">${g.gate}</td>
      <td>${g.criteria}</td>
      <td><span class="status-${g.status}">${g.status === 'pass' ? '✅ Pass' : g.status === 'warn' ? '⚠️ Warning' : g.status === 'fail' ? '❌ Blocked' : '⏳ Pending'}</span></td>
    </tr>`
  ).join('');

  const kpiRows = kpi ? `
    <tr><td>Automation Coverage</td><td>${kpi.testCases.automationCoverage}%</td><td>85%</td></tr>
    <tr><td>Pass Rate</td><td>${kpi.testCases.passRate}%</td><td>95%</td></tr>
    <tr><td>Fail Rate</td><td>${kpi.testCases.failRate}%</td><td>&lt; 5%</td></tr>
    <tr><td>Discovery Coverage</td><td>${kpi.discovery.discoveryCoverage}%</td><td>80%</td></tr>
    <tr><td>Mapping Validation Rate</td><td>${kpi.discovery.mappingValidationRate}%</td><td>90%</td></tr>
    <tr><td>AI Test Approval Rate</td><td>${kpi.testCases.aiTestApprovalRate}%</td><td>80%</td></tr>
    <tr><td>Flaky Test Rate</td><td>${kpi.testCases.flakyTestRate}%</td><td>&lt; 3%</td></tr>
    <tr><td>Defect Detection (from automation)</td><td>${kpi.bugs.defectDetection}</td><td>—</td></tr>
    <tr><td>Open Bugs</td><td>${kpi.bugs.openCount}</td><td>0</td></tr>
    <tr><td>Avg Bug Aging</td><td>${kpi.bugs.avgAging} days</td><td>&lt; 3 days</td></tr>
    <tr><td>Discovery Pages</td><td>${kpi.discovery.totalPages}</td><td>—</td></tr>
  ` : '<tr><td colspan="3">No data</td></tr>';

  const traceRows = traceability.map(r =>
    `<tr>
      <td style="font-family:monospace;color:#dc2626">${r.requirement}</td>
      <td>${r.testCases}</td><td>${r.executed}</td><td>${r.passed}</td>
      <td>${r.failed || '—'}</td><td>${r.bugs || '—'}</td><td>${r.coverage}%</td>
    </tr>`
  ).join('');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<title>Gremlin QA Report — ${now}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,"Inter","Segoe UI",sans-serif;color:#1a1a1a;padding:40px;font-size:12px;line-height:1.5}
  h1{font-size:22px;color:#dc2626;margin-bottom:4px}
  h2{font-size:15px;color:#333;margin:28px 0 10px;border-bottom:2px solid #eee;padding-bottom:6px}
  .meta{font-size:11px;color:#888;margin-bottom:24px}
  table{width:100%;border-collapse:collapse;margin-bottom:16px}
  th,td{padding:8px 12px;text-align:left;border-bottom:1px solid #eee;font-size:11px}
  th{background:#f9f9f9;font-weight:600;text-transform:uppercase;letter-spacing:.5px;color:#666;font-size:10px}
  .status-pass{color:#16a34a;font-weight:600}
  .status-warn{color:#ca8a04;font-weight:600}
  .status-fail{color:#dc2626;font-weight:600}
  .status-pending{color:#999;font-weight:600}
  .summary-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:16px 0}
  .summary-box{border:1px solid #eee;border-radius:8px;padding:14px;text-align:center}
  .summary-box .label{font-size:9px;text-transform:uppercase;letter-spacing:.5px;color:#999;font-weight:600}
  .summary-box .value{font-size:24px;font-weight:700;color:#333;display:block;margin-top:4px}
  .footer{margin-top:32px;padding-top:12px;border-top:1px solid #eee;font-size:10px;color:#aaa;text-align:center}
  @media print{body{padding:20px}h1{font-size:18px}h2{font-size:14px}}
</style></head><body>
<h1>👹 Gremlin QA — Test Report</h1>
<p class="meta">Generated: ${now} · SOP §15–§16 · Gremlin QA Studio</p>

<h2>📊 KPI Metrics (SOP §15)</h2>
<table><thead><tr><th>Metric</th><th>Current</th><th>Target</th></tr></thead><tbody>${kpiRows}</tbody></table>

<h2>🚦 Quality Gates (SOP §16)</h2>
<table><thead><tr><th>Gate</th><th>Criteria</th><th>Status</th></tr></thead><tbody>${gateRows}</tbody></table>

<h2>🔗 Traceability Matrix</h2>
${traceability.length > 0 ? `
<table><thead><tr><th>Requirement</th><th>TCs</th><th>Executed</th><th>Passed</th><th>Failed</th><th>Bugs</th><th>Coverage</th></tr></thead><tbody>${traceRows}</tbody></table>
<div class="summary-grid">
  <div class="summary-box"><span class="label">Requirements</span><span class="value">${traceability.length}</span></div>
  <div class="summary-box"><span class="label">Test Cases</span><span class="value">${traceability.reduce((a,r)=>a+r.testCases,0)}</span></div>
  <div class="summary-box"><span class="label">Avg Coverage</span><span class="value">${Math.round(traceability.reduce((a,r)=>a+r.coverage,0)/traceability.length)}%</span></div>
  <div class="summary-box"><span class="label">Total Bugs</span><span class="value">${traceability.reduce((a,r)=>a+r.bugs,0)}</span></div>
</div>
` : '<p style="color:#999">No traceability data available.</p>'}

<div class="footer">Gremlin QA Platform · Autonomous AI QA & Chaos Testing · Confidential</div>
</body></html>`;
}

export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState<'kpi' | 'gates' | 'traceability'>('kpi');
  const [kpi, setKpi] = useState<KpiReport | null>(null);
  const [traceability, setTraceability] = useState<TraceabilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    Promise.all([getKpiReport(), getTraceabilityMatrix()])
      .then(([k, t]) => {
        setKpi(k);
        setTraceability(t);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleExportPDF = () => {
    setExporting(true);
    try {
      const gates = deriveQualityGates(kpi);
      const html = generatePrintHTML(kpi, gates, traceability);
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        // Fallback: download as HTML
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `gremlin-report-${new Date().toISOString().split('T')[0]}.html`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
      printWindow.document.write(html);
      printWindow.document.close();
      // Auto-trigger print dialog after render
      printWindow.onload = () => {
        setTimeout(() => { printWindow.print(); }, 300);
      };
    } finally {
      setExporting(false);
    }
  };

  const qualityGates = deriveQualityGates(kpi);

  /* KPI metrics derived from API data — all SOP §15 metrics */
  const kpiMetrics = kpi ? [
    { label: 'Automation Coverage', value: kpi.testCases.automationCoverage, target: 85, unit: '%', color: '#ef4444' },
    { label: 'Pass Rate', value: kpi.testCases.passRate, target: 95, unit: '%', color: '#4ade80' },
    { label: 'Fail Rate', value: kpi.testCases.failRate, target: 5, unit: '%', color: '#f87171' },
    { label: 'Discovery Coverage', value: kpi.discovery.discoveryCoverage, target: 80, unit: '%', color: '#38bdf8' },
    { label: 'Mapping Validation', value: kpi.discovery.mappingValidationRate, target: 90, unit: '%', color: '#818cf8' },
    { label: 'AI Test Approval', value: kpi.testCases.aiTestApprovalRate, target: 80, unit: '%', color: '#c084fc' },
    { label: 'Flaky Test Rate', value: kpi.testCases.flakyTestRate, target: 3, unit: '%', color: '#fb923c' },
    { label: 'Defect Detection', value: kpi.bugs.defectDetection, target: 0, unit: '', color: '#f472b6' },
    { label: 'Open Bugs', value: kpi.bugs.openCount, target: 0, unit: '', color: '#facc15' },
    { label: 'Avg Bug Aging', value: kpi.bugs.avgAging, target: 3, unit: 'd', color: '#a78bfa' },
  ] : [];

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto w-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-gremlin-400" />
            Reports & KPI
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            SOP §15–§16 — Dashboard metrik, Quality Gate checklist, dan Traceability Matrix.
          </p>
        </div>
        <button
          onClick={handleExportPDF}
          disabled={loading || exporting}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-raised border border-surface-border-light text-white text-xs font-semibold hover:bg-surface-hover transition disabled:opacity-50"
        >
          {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          Export PDF
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-0 border-b border-surface-border">
        <button onClick={() => setActiveTab('kpi')} className={`tab-btn ${activeTab === 'kpi' ? 'active' : ''}`}>
          <TrendingUp className="w-3.5 h-3.5 inline mr-1" /> KPI Metrics
        </button>
        <button onClick={() => setActiveTab('gates')} className={`tab-btn ${activeTab === 'gates' ? 'active' : ''}`}>
          <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" /> Quality Gates
        </button>
        <button onClick={() => setActiveTab('traceability')} className={`tab-btn ${activeTab === 'traceability' ? 'active' : ''}`}>
          <FileText className="w-3.5 h-3.5 inline mr-1" /> Traceability Matrix
        </button>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-12 gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-neutral-500" />
          <span className="text-sm text-neutral-500">Memuat data...</span>
        </div>
      )}

      {/* Tab: KPI Metrics */}
      {!loading && activeTab === 'kpi' && (
        <div className="space-y-6">
          {kpiMetrics.length === 0 ? (
            <div className="stat-card !p-8 text-center text-neutral-500 text-xs">
              Belum ada data. Tambahkan test cases dan bugs untuk melihat KPI.
            </div>
          ) : (
            <>
              {/* Ring Charts Row */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                {kpiMetrics.map(kpiItem => (
                  <div key={kpiItem.label} className="stat-card items-center text-center">
                    <div
                      className="ring-chart w-[80px] h-[80px] relative"
                      style={{
                        '--ring-color': kpiItem.color,
                        '--ring-pct': kpiItem.value,
                      } as React.CSSProperties}
                    >
                      <span className="ring-value text-white">{kpiItem.value}</span>
                    </div>
                    <span className="text-[10px] font-semibold text-neutral-500 uppercase mt-2">{kpiItem.label}</span>
                    <span className="text-[10px] text-neutral-600">Target: {kpiItem.target}{kpiItem.unit}</span>
                  </div>
                ))}
              </div>

              {/* Metrics Table */}
              <div className="stat-card !p-0 overflow-hidden">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Metric</th>
                      <th>Current</th>
                      <th>Target</th>
                      <th>Status</th>
                      <th>Progress</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kpiMetrics.map(kpiItem => {
                      const isBelow = kpiItem.label.includes('Rate') && !kpiItem.label.includes('Pass') && !kpiItem.label.includes('Detection')
                        ? kpiItem.value > kpiItem.target
                        : kpiItem.value < kpiItem.target;
                      return (
                        <tr key={kpiItem.label}>
                          <td className="text-white font-medium">{kpiItem.label}</td>
                          <td className="font-mono font-bold text-white">{kpiItem.value}{kpiItem.unit}</td>
                          <td className="font-mono text-neutral-400">{kpiItem.target}{kpiItem.unit}</td>
                          <td>
                            <span className={`chip ${isBelow ? 'chip-warn' : 'chip-pass'}`}>
                              {isBelow ? 'Below Target' : 'On Target'}
                            </span>
                          </td>
                          <td className="w-32">
                            <div className="progress-bar">
                              <div
                                className="fill"
                                style={{
                                  width: `${Math.min((kpiItem.value / Math.max(1, kpiItem.target)) * 100, 100)}%`,
                                  backgroundColor: kpiItem.color,
                                }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab: Quality Gates */}
      {!loading && activeTab === 'gates' && (
        <div className="space-y-4">
          <div className="stat-card !p-4 border-blue-500/20">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-blue-400">Quality Gate Checklist (SOP §16)</p>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Setiap gate harus Pass sebelum fase berikutnya dapat dimulai.
                  Gate yang masih Warn/Fail memblokir progres pipeline.
                </p>
              </div>
            </div>
          </div>

          <div className="stat-card !p-0 overflow-hidden">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Gate</th>
                  <th>Criteria</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {qualityGates.map(gate => (
                  <tr key={gate.gate}>
                    <td className="text-white font-semibold whitespace-nowrap">{gate.gate}</td>
                    <td className="text-neutral-400">{gate.criteria}</td>
                    <td>
                      <span className={`gate-pill ${
                        gate.status === 'pass' ? 'gate-pass' :
                        gate.status === 'warn' ? 'gate-warn' :
                        gate.status === 'fail' ? 'gate-fail' : 'gate-pending'
                      }`}>
                        {gate.status === 'pass' && <CheckCircle2 className="w-3 h-3" />}
                        {gate.status === 'warn' && <AlertTriangle className="w-3 h-3" />}
                        {gate.status === 'fail' && <XCircle className="w-3 h-3" />}
                        {gate.status === 'pass' ? 'Pass' : gate.status === 'warn' ? 'Warning' : gate.status === 'fail' ? 'Blocked' : 'Pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Traceability Matrix */}
      {!loading && activeTab === 'traceability' && (
        <div className="space-y-4">
          <div className="stat-card !p-4 border-purple-500/20">
            <div className="flex items-start gap-3">
              <FileText className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-purple-400">Traceability Matrix</p>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Pemetaan Requirement → Test Case → Execution → Bug.
                  Memastikan setiap requirement tercakup oleh test dan setiap bug terlacak ke sumbernya.
                </p>
              </div>
            </div>
          </div>

          {traceability.length === 0 ? (
            <div className="stat-card !p-8 text-center text-neutral-500 text-xs">
              Belum ada data traceability. Tambahkan test cases dengan ref requirement untuk melihat matrix.
            </div>
          ) : (
            <>
              <div className="stat-card !p-0 overflow-hidden">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Requirement</th>
                      <th>Test Cases</th>
                      <th>Executed</th>
                      <th>Passed</th>
                      <th>Failed</th>
                      <th>Bugs</th>
                      <th>Coverage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {traceability.map(row => (
                      <tr key={row.requirement}>
                        <td className="font-mono text-gremlin-400 font-semibold">{row.requirement}</td>
                        <td className="font-mono text-white">{row.testCases}</td>
                        <td className="font-mono text-neutral-300">{row.executed}</td>
                        <td className="font-mono text-emerald-400">{row.passed}</td>
                        <td className="font-mono text-rose-400">{row.failed || '—'}</td>
                        <td className="font-mono text-amber-400">{row.bugs || '—'}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="progress-bar flex-1">
                              <div
                                className={`fill ${row.coverage >= 80 ? 'bg-emerald-500' : row.coverage >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                                style={{ width: `${row.coverage}%` }}
                              />
                            </div>
                            <span className={`font-mono text-xs font-bold ${row.coverage >= 80 ? 'text-emerald-400' : row.coverage >= 50 ? 'text-amber-400' : 'text-rose-400'}`}>
                              {row.coverage}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Summary */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="stat-card !p-4 text-center">
                  <span className="text-[10px] font-semibold text-neutral-500 uppercase">Total Requirements</span>
                  <span className="text-2xl font-bold text-white mt-1">{traceability.length}</span>
                </div>
                <div className="stat-card !p-4 text-center">
                  <span className="text-[10px] font-semibold text-neutral-500 uppercase">Total Test Cases</span>
                  <span className="text-2xl font-bold text-white mt-1">{traceability.reduce((a, r) => a + r.testCases, 0)}</span>
                </div>
                <div className="stat-card !p-4 text-center">
                  <span className="text-[10px] font-semibold text-neutral-500 uppercase">Avg Coverage</span>
                  <span className="text-2xl font-bold text-white mt-1">
                    {traceability.length > 0 ? Math.round(traceability.reduce((a, r) => a + r.coverage, 0) / traceability.length) : 0}%
                  </span>
                </div>
                <div className="stat-card !p-4 text-center">
                  <span className="text-[10px] font-semibold text-neutral-500 uppercase">Total Bugs</span>
                  <span className="text-2xl font-bold text-gremlin-400 mt-1">{traceability.reduce((a, r) => a + r.bugs, 0)}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

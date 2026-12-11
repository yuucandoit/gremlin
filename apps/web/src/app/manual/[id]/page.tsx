'use client';

import type { RunReport } from '@gremlin/shared';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  ListTree,
  MousePointerClick,
  Radio,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  finishManualSession,
  getRun,
  getRunReport,
} from '../../../lib/api';
import { useRunEvents } from '../../../lib/useRunEvents';
import { ManualLiveView } from '../../../components/ManualLiveView';
import { ManualActionPanel } from '../../../components/ManualActionPanel';
import { StepTimeline } from '../../../components/StepTimeline';

export default function ManualSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const resolved = use(params);
  const runId = resolved.id;

  const [initialData, setInitialData] = useState<any>(null);
  const [report, setReport] = useState<RunReport | null>(null);
  const [rightTab, setRightTab] = useState<'steps' | 'signals'>('steps');
  const [selectedSelector, setSelectedSelector] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const liveState = useRunEvents(runId, initialData?.run);
  const currentRun = liveState.run || initialData?.run;

  const steps = liveState.steps.length > 0 ? liveState.steps : initialData?.steps || [];
  const signals = liveState.signals.length > 0 ? liveState.signals : initialData?.signals || [];
  const findings = liveState.findings.length > 0 ? liveState.findings : initialData?.findings || [];
  const latestScreenshotPath = steps[steps.length - 1]?.screenshotPath;

  const isRunning = currentRun?.status === 'running';
  const isQueued = currentRun?.status === 'queued';
  const isCompleted = currentRun?.status === 'completed';
  const isFailed = currentRun?.status === 'failed';
  const specCode = report?.regressionSpec || '';

  const fetchData = async () => {
    try {
      const data = await getRun(runId);
      setInitialData(data);
      if (data.run.status === 'completed') {
        const reportData = await getRunReport(runId);
        setReport(reportData);
      }
    } catch (err) {
      console.error('[ManualSession] Failed to fetch manual run:', err);
    }
  };

  useEffect(() => {
    fetchData();
  }, [runId]);

  useEffect(() => {
    if (isCompleted && !report) {
      getRunReport(runId)
        .then(setReport)
        .catch(() => {});
    }
  }, [isCompleted, report, runId]);

  const handleFinish = async () => {
    setFinishError(null);
    setFinishing(true);
    try {
      await finishManualSession(runId);
      await fetchData();
    } catch (err: any) {
      setFinishError(err?.message || 'Gagal menyelesaikan sesi manual.');
    } finally {
      setFinishing(false);
    }
  };

  const copySpec = async () => {
    if (!specCode) return;
    await navigator.clipboard.writeText(specCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadSpec = () => {
    if (!specCode) return;
    const blob = new Blob([specCode], { type: 'text/typescript' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `manual-${runId.slice(0, 8)}.spec.ts`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = () => {
    if (isCompleted) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" /> Completed
        </span>
      );
    }
    if (isFailed) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-rose-300">
          <XCircle className="h-3.5 w-3.5" /> Failed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-cyan-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
        {currentRun?.status || 'Starting'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-border/80 pb-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/manual"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-400 transition hover:bg-slate-800/80 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Manual
          </Link>
          <span className="text-slate-600">/</span>
          <div className="flex items-center gap-2">
            <span className="text-lg">🖱️</span>
            <span className="font-mono text-sm font-bold text-white">Manual #{runId.slice(0, 8)}</span>
            {statusBadge()}
            <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] text-cyan-300">
              Human-in-the-loop
            </span>
            {currentRun?.viewport && (
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                {currentRun.viewport === 'mobile' ? '📱 390×844' : '🖥️ 1280×800'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[11px] text-slate-400 sm:flex">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            {steps.length} steps · {signals.length} signals · {findings.length} findings
          </span>

          {!isCompleted && (
            <button
              type="button"
              onClick={handleFinish}
              disabled={finishing || isQueued}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {finishing ? (
                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-emerald-300 border-t-transparent" />
              ) : (
                <Square className="h-3.5 w-3.5 fill-emerald-300" />
              )}
              {finishing ? 'Menyusun Hasil...' : 'Selesaikan & Buat Hasil'}
            </button>
          )}

          {isCompleted && (
            <Link
              href={`/runs/${runId}`}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Full Report
            </Link>
          )}
        </div>
      </div>

      {finishError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-900/80 bg-rose-950/50 px-4 py-3 text-xs text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          {finishError}
        </div>
      )}

      {/* Result card */}
      {isCompleted && (
        <div className="space-y-5 rounded-2xl border-2 border-gremlin-500/40 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-6 shadow-2xl">
          <div className="flex flex-col justify-between gap-4 border-b border-border/80 pb-4 md:flex-row md:items-center">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Hasil Sesi Manual
                </span>
                <span className="font-mono text-xs text-slate-400">{steps.length} langkah terekam</span>
              </div>
              <h2 className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-white">
                {findings.length > 0 ? (
                  <>
                    🚨 {findings.length} Bug / Defect ditemukan
                    <span className="text-sm font-normal text-slate-400">dari aksi manual Anda</span>
                  </>
                ) : (
                  <>
                    ✅ Sesi selesai tanpa defect kritis
                    <span className="text-sm font-normal text-slate-400">— telemetry bersih</span>
                  </>
                )}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copySpec}
                disabled={!specCode}
                className="flex items-center gap-2 rounded-xl bg-gremlin-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-gremlin-500/20 transition hover:bg-gremlin-400 disabled:opacity-50"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Tersalin!' : 'Salin Playwright Spec'}
              </button>
              <button
                type="button"
                onClick={downloadSpec}
                disabled={!specCode}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              >
                <Download className="h-4 w-4 text-sky-400" />
                Unduh .spec.ts
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Langkah', value: report?.stats.totalSteps ?? steps.length, color: 'text-white' },
              { label: 'Signals', value: report?.stats.totalSignals ?? signals.length, color: 'text-amber-300' },
              { label: 'Findings', value: report?.stats.totalFindings ?? findings.length, color: 'text-rose-300' },
              {
                label: 'Critical',
                value: report?.stats.criticalCount ?? findings.filter((f: any) => f.severity === 'CRITICAL').length,
                color: 'text-rose-400',
              },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {stat.label}
                </div>
                <div className={`mt-1 font-mono text-xl font-bold ${stat.color}`}>{stat.value}</div>
              </div>
            ))}
          </div>

          {findings.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Defect dari sesi manual
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {findings.slice(0, 4).map((finding: any) => (
                  <div
                    key={finding.id}
                    className="rounded-xl border border-border bg-slate-950/60 p-3.5"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="rounded border border-rose-500/30 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-rose-300">
                        {finding.severity}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">Step #{finding.firstDetectedStep}</span>
                    </div>
                    <div className="line-clamp-1 text-xs font-bold text-slate-200">{finding.title}</div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{finding.description}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300">
              Tidak ada console error, HTTP 5xx, atau dead click yang tercatat selama sesi manual ini.
            </div>
          )}

          {specCode && (
            <details className="rounded-xl border border-slate-800 bg-slate-950/60">
              <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-xs font-semibold text-slate-300">
                <Terminal className="h-4 w-4 text-gremlin-400" />
                Lihat Playwright Regression Spec ({steps.length} steps)
              </summary>
              <pre className="max-h-72 overflow-auto border-t border-slate-800 p-4 font-mono text-[11px] leading-relaxed text-slate-300">
                <code>{specCode}</code>
              </pre>
            </details>
          )}
        </div>
      )}

      {/* Live session layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <ManualLiveView
            runId={runId}
            targetUrl={currentRun?.url || 'http://localhost:3002'}
            currentUrl={currentRun?.url}
            status={currentRun?.status || 'queued'}
            viewport={currentRun?.viewport}
            latestScreenshotPath={latestScreenshotPath}
            onActionDone={fetchData}
            onSelectorPicked={setSelectedSelector}
          />

          {!isCompleted ? (
            <ManualActionPanel
              runId={runId}
              disabled={!isRunning}
              selectedSelector={selectedSelector}
              onActionDone={() => fetchData()}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Sesi manual sudah ditutup. Browser Chromium telah dimatikan dan hasil telah disimpan.
              </div>
              <Link href={`/runs/${runId}`} className="flex items-center gap-1.5 font-semibold text-gremlin-400 hover:text-gremlin-300">
                Buka laporan lengkap <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>

        {/* Right column: recorded steps, signals, and result */}
        <div className="lg:col-span-4">
          <div className="flex max-h-[calc(100vh-120px)] flex-col rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <ListTree className="h-4 w-4 text-gremlin-400" />
                <h3 className="text-sm font-bold text-white">Hasil & Rekaman</h3>
              </div>
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                {steps.length} steps
              </span>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRightTab('steps')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  rightTab === 'steps'
                    ? 'border-gremlin-500/40 bg-gremlin-500/10 text-gremlin-300'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                }`}
              >
                <MousePointerClick className="h-3.5 w-3.5" /> Steps
              </button>
              <button
                type="button"
                onClick={() => setRightTab('signals')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  rightTab === 'signals'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                }`}
              >
                <Radio className="h-3.5 w-3.5" /> Signals ({signals.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {rightTab === 'steps' ? (
                steps.length > 0 ? (
                  <StepTimeline runId={runId} steps={steps} signals={signals} />
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center text-xs text-slate-500">
                    <MousePointerClick className="mx-auto mb-2 h-7 w-7 opacity-50" />
                    Belum ada step. Klik layar Chromium atau gunakan action composer untuk mulai.
                  </div>
                )
              ) : signals.length > 0 ? (
                <div className="space-y-2">
                  {signals.map((signal: any) => (
                    <div
                      key={signal.id}
                      className="rounded-xl border border-border bg-slate-900/70 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                          {signal.type}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">Step #{signal.stepNumber}</span>
                      </div>
                      <p className="mt-1 break-words font-mono text-[11px] text-slate-300">{signal.message}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center text-xs text-slate-500">
                  <ShieldAlert className="mx-auto mb-2 h-7 w-7 opacity-50" />
                  Belum ada console error, HTTP 5xx, atau dead click yang terdeteksi.
                </div>
              )}
            </div>

            {isQueued && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-300">
                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-300 border-t-transparent" />
                Chromium sedang menyala...
              </div>
            )}

            {isRunning && (
              <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-[11px] text-slate-400">
                <FileCode2 className="mr-1 inline h-3.5 w-3.5 text-sky-400" />
                Tekan <strong className="text-slate-200">Selesaikan & Buat Hasil</strong> untuk menutup browser,
                menyusun findings, dan membuat regression spec.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

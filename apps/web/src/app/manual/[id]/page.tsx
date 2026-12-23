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
  FileSpreadsheet,
  FileText,
  ListTree,
  MousePointerClick,
  Radio,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal,
  Video,
  XCircle,
} from 'lucide-react';
import {
  API_BASE,
  finishManualSession,
  getRun,
  getRunReport,
} from '../../../lib/api';
import { useRunEvents } from '../../../lib/useRunEvents';
import { ManualLiveView } from '../../../components/ManualLiveView';
import { ManualActionPanel } from '../../../components/ManualActionPanel';
import { StepTimeline } from '../../../components/StepTimeline';
import { useI18n } from '../../../lib/i18n';

export default function ManualSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = useI18n();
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
        <span className="chip chip-pass">
          <CheckCircle2 className="h-3 w-3" /> Completed
        </span>
      );
    }
    if (isFailed) {
      return (
        <span className="chip chip-fail">
          <XCircle className="h-3 w-3" /> Failed
        </span>
      );
    }
    return (
      <span className="chip chip-info">
        <span className="h-2 w-2 animate-pulse rounded-full bg-blue-400" />
        {currentRun?.status || 'Starting'}
      </span>
    );
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-surface-border pb-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition hover:bg-surface-hover hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> New Test
          </Link>
          <span className="text-muted-foreground">/ </span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-lg">🖱️</span>
            <span className="font-mono text-sm font-bold text-foreground">Manual #{runId.slice(0, 8)}</span>
            {statusBadge()}
            <span className="chip chip-info text-[10px]">Human-in-the-loop</span>
            {currentRun?.viewport && (
              <span className="chip chip-muted text-[10px] font-mono">
                {currentRun.viewport === 'mobile'
                  ? '📱 390×844'
                  : currentRun.viewport === 'tablet'
                    ? '🌐 768×1024'
                    : '🖥️ 1280×800'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-lg border border-surface-border bg-surface-card px-3 py-1.5 font-mono text-[11px] text-muted-foreground sm:flex">
            <Sparkles className="h-3.5 w-3.5 text-cyan-500" />
            {steps.length} steps · {signals.length} signals · {findings.length} findings
          </span>

          {!isCompleted && (
            <button
              type="button"
              onClick={handleFinish}
              disabled={finishing || isQueued}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gremlin-500/10 border border-gremlin-500/20 text-gremlin-400 text-xs font-semibold hover:bg-gremlin-500/20 transition disabled:opacity-50"
            >
              {finishing ? (
                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-gremlin-400 border-t-transparent" />
              ) : (
                <Square className="h-3.5 w-3.5 fill-current" />
              )}
              {finishing ? t('manual.finishingBtn') : t('manual.finishBtn')}
            </button>
          )}

          {isCompleted && (
            <Link
              href={`/runs/${runId}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-raised border border-surface-border text-foreground text-xs font-semibold hover:bg-surface-hover transition"
            >
              <ExternalLink className="h-3.5 w-3.5" /> {t('manual.fullReport')}
            </Link>
          )}
        </div>
      </div>

      {finishError && (
        <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          {finishError}
        </div>
      )}

      {/* Result card */}
      {isCompleted && (
        <div className="space-y-5 stat-card !p-6 border-gremlin-500/30 !border-2">
          <div className="flex flex-col justify-between gap-4 border-b border-surface-border pb-4 md:flex-row md:items-center">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <span className="chip chip-pass text-[10px]">
                  <CheckCircle2 className="h-3 w-3" /> {t('manual.resultBadge')}
                </span>
                <span className="font-mono text-xs text-muted-foreground">{steps.length} {t('manual.stepsRecorded')}</span>
              </div>
              <h2 className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-foreground">
                {findings.length > 0 ? (
                  <>
                    🚨 {findings.length} Bug / Defect ditemukan
                    <span className="text-sm font-normal text-muted-foreground">dari aksi manual Anda</span>
                  </>
                ) : (
                  <>
                    ✅ Sesi selesai tanpa defect kritis
                    <span className="text-sm font-normal text-muted-foreground">— telemetry bersih</span>
                  </>
                )}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`${API_BASE}/runs/${runId}/report.xls`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface-hover"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                Excel
              </a>
              <a
                href={`${API_BASE}/runs/${runId}/report.pdf`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface-hover"
              >
                <FileText className="h-3.5 w-3.5 text-red-400" />
                PDF
              </a>
              <a
                href={`${API_BASE}/runs/${runId}/video`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface-hover"
              >
                <Video className="h-3.5 w-3.5 text-blue-400" />
                Video
              </a>
              <button
                type="button"
                onClick={copySpec}
                disabled={!specCode}
                className="inline-flex items-center gap-2 rounded-lg bg-gremlin-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-gremlin-500/15 transition hover:bg-gremlin-500 disabled:opacity-50"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t('common.copied') : t('manual.copySpec')}
              </button>
              <button
                type="button"
                onClick={downloadSpec}
                disabled={!specCode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-xs font-medium text-foreground transition hover:bg-surface-hover disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-gremlin-400" />
                Unduh .spec.ts
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Langkah', value: report?.stats.totalSteps ?? steps.length, color: 'text-foreground' },
              { label: 'Signals', value: report?.stats.totalSignals ?? signals.length, color: 'text-amber-500' },
              { label: 'Findings', value: report?.stats.totalFindings ?? findings.length, color: 'text-destructive' },
              {
                label: 'Critical',
                value: report?.stats.criticalCount ?? findings.filter((f: any) => f.severity === 'CRITICAL').length,
                color: 'text-destructive',
              },
            ].map((stat) => (
              <div key={stat.label} className="stat-card !p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {stat.label}
                </div>
                <div className={`mt-1 font-mono text-xl font-bold ${stat.color}`}>{stat.value}</div>
              </div>
            ))}
          </div>

          {findings.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Defect dari sesi manual
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {findings.slice(0, 4).map((finding: any) => (
                  <div
                    key={finding.id}
                    className="stat-card !p-3.5"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="chip chip-fail text-[9px]">{finding.severity}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">Step #{finding.firstDetectedStep}</span>
                    </div>
                    <div className="line-clamp-1 text-xs font-bold text-foreground">{finding.title}</div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{finding.description}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-400">
              Tidak ada console error, HTTP 5xx, atau dead click yang tercatat selama sesi manual ini.
            </div>
          )}

          {specCode && (
            <details className="stat-card !p-0 overflow-hidden">
              <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-xs font-semibold text-foreground hover:bg-surface-hover transition">
                <Terminal className="h-4 w-4 text-gremlin-400" />
                Lihat Playwright Regression Spec ({steps.length} steps)
              </summary>
              <pre className="max-h-72 overflow-auto border-t border-surface-border p-4 font-mono text-[11px] leading-relaxed text-secondary-foreground bg-surface-dim">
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
            <div className="stat-card !p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-gremlin-400" />
                {t('manual.closedNotice')}
              </div>
              <Link href={`/runs/${runId}`} className="flex items-center gap-1.5 font-semibold text-gremlin-400 hover:text-gremlin-300">
                {t('manual.openFullReport')} <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>

        {/* Right column: recorded steps, signals, and result */}
        <div className="lg:col-span-4">
          <div className="detail-panel max-h-[calc(100vh-120px)] overflow-hidden flex flex-col">
            <div className="mb-4 flex items-center justify-between border-b border-surface-border pb-3">
              <div className="flex items-center gap-2">
                <ListTree className="h-4 w-4 text-gremlin-400" />
                <h3 className="text-sm font-bold text-foreground">{t('manual.resultsAndRec')}</h3>
              </div>
              <span className="chip chip-muted text-[10px] font-mono">{steps.length} steps</span>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRightTab('steps')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  rightTab === 'steps'
                    ? 'border-gremlin-500/30 bg-gremlin-500/10 text-gremlin-400'
                    : 'border-surface-border bg-surface-raised text-muted-foreground hover:text-foreground'
                }`}
              >
                <MousePointerClick className="h-3.5 w-3.5" /> Steps
              </button>
              <button
                type="button"
                onClick={() => setRightTab('signals')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  rightTab === 'signals'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                    : 'border-surface-border bg-surface-raised text-muted-foreground hover:text-foreground'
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
                  <div className="stat-card !p-8 text-center text-xs text-muted-foreground border-dashed">
                    <MousePointerClick className="mx-auto mb-2 h-7 w-7 opacity-50" />
                    Belum ada step. Klik layar Chromium atau gunakan action composer untuk mulai.
                  </div>
                )
              ) : signals.length > 0 ? (
                <div className="space-y-2">
                  {signals.map((signal: any) => (
                    <div key={signal.id} className="stat-card !p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase text-amber-500">
                          {signal.type}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">Step #{signal.stepNumber}</span>
                      </div>
                      <p className="mt-1 break-words font-mono text-[11px] text-secondary-foreground">{signal.message}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="stat-card !p-8 text-center text-xs text-muted-foreground border-dashed">
                  <ShieldAlert className="mx-auto mb-2 h-7 w-7 opacity-50" />
                  Belum ada console error, HTTP 5xx, atau dead click yang terdeteksi.
                </div>
              )}
            </div>

            {isQueued && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-500">
                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" />
                {t('manual.startingChromium')}
              </div>
            )}

            {isRunning && (
              <div className="mt-4 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-[11px] text-muted-foreground">
                <FileCode2 className="mr-1 inline h-3.5 w-3.5 text-gremlin-400" />
                Tekan <strong className="text-foreground">Selesaikan & Buat Hasil</strong> untuk menutup browser,
                menyusun findings, dan membuat regression spec.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

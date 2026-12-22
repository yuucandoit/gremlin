'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  ListTree,
  Monitor,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Video,
  XCircle,
  Zap,
} from 'lucide-react';
import { API_BASE, cancelRun, deleteRun, getRun, getRunReport, pauseRun, resumeRun, verifyRunSpec } from '../../../lib/api';
import { useRunEvents } from '../../../lib/useRunEvents';
import { LiveBrowserView } from '../../../components/LiveBrowserView';
import { StepTimeline } from '../../../components/StepTimeline';
import { FindingCard } from '../../../components/FindingCard';
import { ScenarioPlanManager } from '../../../components/ScenarioPlanManager';
import { AuthPromptModal } from '../../../components/AuthPromptModal';

export default function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const runId = resolvedParams.id;

  const [activeTab, setActiveTab] = useState<'findings' | 'signals' | 'spec'>('findings');
  const [initialData, setInitialData] = useState<any>(null);
  const [specCode, setSpecCode] = useState<string>('');
  const [regression, setRegression] = useState<any>(null);
  const [copiedSpec, setCopiedSpec] = useState(false);
  const [verifyingSpec, setVerifyingSpec] = useState(false);
  const [verificationResult, setVerificationResult] = useState<any>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showBrowserStream, setShowBrowserStream] = useState(true);
  const [selectedStep, setSelectedStep] = useState<any | null>(null);
  const [aiModelLabel, setAiModelLabel] = useState<string>('Configured LLM');

  useEffect(() => {
    fetch(`${API_BASE}/health`)
      .then((r) => r.json())
      .then((h) => {
        if (h?.ai?.model) setAiModelLabel(h.ai.model);
      })
      .catch(() => {});
  }, []);

  // Subscribe to live SSE events
  const liveState = useRunEvents(runId, initialData?.run);

  const fetchFullReport = async () => {
    try {
      const data = await getRun(runId);
      setInitialData(data);
      if (data.run.status === 'completed') {
        const report = await getRunReport(runId);
        setSpecCode(report.regressionSpec);
        setRegression(report.regression || null);
      }
    } catch (err) {
      console.error('Failed fetching run data:', err);
    }
  };

  useEffect(() => {
    fetchFullReport();
  }, [runId]);

  // Sync regression spec when completed
  useEffect(() => {
    if (liveState.run?.status === 'completed' && !specCode) {
      getRunReport(runId)
        .then((r) => {
          setSpecCode(r.regressionSpec);
          setRegression(r.regression || null);
        })
        .catch(() => {});
    }
  }, [liveState.run?.status, runId, specCode]);

  const currentRun = liveState.run || initialData?.run;
  const steps = liveState.steps.length > 0 ? liveState.steps : initialData?.steps || [];
  const signals = liveState.signals.length > 0 ? liveState.signals : initialData?.signals || [];
  const findings = liveState.findings.length > 0 ? liveState.findings : initialData?.findings || [];
  const scenarios = liveState.scenarios.length > 0 ? liveState.scenarios : initialData?.scenarios || [];
  const coverage = initialData?.coverage;

  const isRunning = currentRun?.status === 'running' || currentRun?.status === 'queued';
  const isPaused = currentRun?.status === 'paused';

  // Get current step thought & latest screenshot for fallback
  const lastStep = steps[steps.length - 1];
  const currentThought = liveState.currentProgress?.message || lastStep?.thought;
  const latestScreenshotPath = lastStep?.screenshotPath;

  const copySpec = () => {
    if (!specCode) return;
    navigator.clipboard.writeText(specCode);
    setCopiedSpec(true);
    setTimeout(() => setCopiedSpec(false), 2000);
  };

  const downloadSpec = () => {
    if (!specCode) return;
    const blob = new Blob([specCode], { type: 'text/typescript' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `regression-${runId.slice(0, 8)}.spec.ts`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerifySpec = async () => {
    setVerifyingSpec(true);
    setVerificationError(null);
    try {
      const result = await verifyRunSpec(runId, { repeats: 2 });
      setVerificationResult(result);
    } catch (err: any) {
      setVerificationError(err?.message || String(err));
    } finally {
      setVerifyingSpec(false);
    }
  };

  const handlePause = async () => {
    try {
      await pauseRun(runId);
      fetchFullReport();
    } catch (err) {
      console.error('Pause failed:', err);
    }
  };

  const handleResume = async () => {
    try {
      await resumeRun(runId);
      fetchFullReport();
    } catch (err) {
      console.error('Resume failed:', err);
    }
  };

  const handleCancel = async () => {
    try {
      await cancelRun(runId);
      fetchFullReport();
    } catch (err) {
      console.error('Cancel failed:', err);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Are you sure you want to delete Run #${runId.slice(0, 8)} and all associated artifacts?`)) return;
    try {
      setDeleting(true);
      await deleteRun(runId);
      router.push('/runs');
    } catch (err) {
      console.error('Delete failed:', err);
      alert('Failed to delete run.');
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 p-6">
      {/* Manual Auth Modal (only when explicitly requested by user; never auto-pops "Form Login Terdeteksi") */}
      {showAuthModal && (
        <AuthPromptModal
          runId={runId}
          url={currentRun?.url}
          onSuccess={() => {
            setShowAuthModal(false);
            fetchFullReport();
          }}
          onClose={() => {
            setShowAuthModal(false);
            fetchFullReport();
          }}
        />
      )}

      {/* Top Header Navigation */}
      <div className="flex items-center justify-between pb-2 border-b border-border/80">
        <div className="flex items-center gap-3">
          <Link
            href="/runs"
            className="text-xs font-semibold text-neutral-400 hover:text-white flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-neutral-800/80 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to History
          </Link>
          <span className="text-neutral-600">/</span>
          <div className="flex items-center gap-2">
            <span className="text-lg"></span>
            <span className="font-bold text-sm text-white font-mono">
              Run #{runId.slice(0, 8)}
            </span>
            {currentRun && (
              <span
                className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                  currentRun.status === 'paused'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse'
                    : currentRun.status === 'running'
                      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30 animate-pulse'
                      : currentRun.status === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                }`}
              >
                {currentRun.status === 'paused' ? 'PLAYGROUND (PAUSED)' : currentRun.status}
              </span>
            )}
            {currentRun && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700 font-mono">
                Persona: {currentRun.personaId}
              </span>
            )}
            {currentRun?.mode === 'manual' && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-mono flex items-center gap-1">
                <span>🖱️</span> Manual Session
              </span>
            )}
            {currentRun?.viewport && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700 font-mono flex items-center gap-1">
                <span>{currentRun.viewport === 'mobile' ? '📱' : '🖥️'}</span>
                <span>{currentRun.viewport === 'mobile' ? 'Mobile (390×844)' : 'Desktop (1280×800)'}</span>
              </span>
            )}
            <span className="text-[11px] px-2.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 font-mono flex items-center gap-1">
              <span>✨</span> AI Engine: {aiModelLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isRunning && (
            <>
              <span className="flex items-center gap-1.5 text-xs font-mono text-gremlin-400 bg-gremlin-950/60 border border-gremlin-900/60 px-3 py-1 rounded-full">
                <span className="w-2 h-2 rounded-full bg-gremlin-500 animate-ping" />
                LIVE TELEMETRY ACTIVE
              </span>
              <button
                onClick={handleCancel}
                className="text-xs px-3 py-1 rounded-lg bg-rose-950/70 text-rose-300 border border-rose-900/70 hover:bg-rose-900 transition font-semibold cursor-pointer"
              >
                Abort Run
              </button>
            </>
          )}

          {/* Quick Login Form Auto-fill Trigger */}
          <button
            onClick={() => setShowAuthModal(true)}
            className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 hover:border-amber-400 hover:text-amber-300 text-amber-400 transition font-medium flex items-center gap-1.5 cursor-pointer"
            title="Buka bantuan isi form login akun"
          >
            <span>🔐</span>
            <span>Isi Login</span>
          </button>

          <button
            onClick={handleDelete}
            disabled={deleting}
            className="text-xs px-2.5 py-1 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-rose-900 hover:text-rose-400 text-neutral-400 transition font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Delete this run and its artifacts"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{deleting ? 'Deleting...' : 'Delete'}</span>
          </button>
        </div>
      </div>

      {/* 3-Phase Live Pipeline Stepper */}
      {(() => {
        const cp = liveState.currentPhase;
        const activePhase = cp?.phase;
        const isDone = currentRun?.status === 'completed';

        const phaseNum =
          cp?.phaseNumber ||
          (activePhase?.startsWith('phase1') || activePhase === 'authenticating' || activePhase === 'analyzing' || activePhase === 'planning'
            ? 1
            : activePhase?.startsWith('phase2') || activePhase === 'testing' || activePhase === 'sub_discovery'
            ? 2
            : activePhase === 'phase3_report' || activePhase === 'reporting'
            ? 3
            : isDone
            ? 3
            : 1);

        const phase1SubLabel =
          activePhase === 'phase1_login'
            ? '1.1 Login (Discovery)...'
            : activePhase === 'phase1_analyze'
            ? '1.2 Analisa & Deteksi Fitur...'
            : activePhase === 'phase1_logout'
            ? '1.3 Logout (Clean State)...'
            : activePhase === 'phase1_plan'
            ? '1.4 AI Mencerna Path & Plan...'
            : phaseNum > 1 || isDone
            ? `${liveState.discoveredMenus.length || scenarios.length} fitur dipetakan`
            : 'Login → Analisa → Logout → Plan';

        const phase2SubLabel =
          activePhase === 'phase2_login'
            ? `2.1 Login (Fitur ${cp?.featureIndex || 1}/${cp?.featureTotal || scenarios.length})`
            : activePhase === 'phase2_test'
            ? `2.2 Uji Fitur ${cp?.featureIndex || 1}/${cp?.featureTotal || scenarios.length}`
            : activePhase === 'phase2_logout'
            ? `2.3 Logout (Fitur ${cp?.featureIndex || 1}/${cp?.featureTotal || scenarios.length})`
            : activePhase === 'phase2_recap'
            ? '2.4 Rekap & Finalisasi Video...'
            : phaseNum > 2 || isDone
            ? `${steps.length} aksi terekam & direkap`
            : 'Loop: Login → Fitur → Logout';

        const phase3SubLabel =
          activePhase === 'phase3_report'
            ? 'Membuat Excel, PDF & Video...'
            : isDone
            ? 'Excel, PDF & Video siap diunduh'
            : 'Excel, PDF & Video';

        const stages = [
          {
            id: 'phase1',
            label: 'Fase 1: Discovery & Planning',
            badge: 'NO REC',
            desc: phase1SubLabel,
            status: isDone || phaseNum > 1 ? 'done' : isRunning ? 'active' : 'pending',
          },
          {
            id: 'phase2',
            label: 'Fase 2: Eksekusi & Rekaman',
            badge: '● REC',
            desc: phase2SubLabel,
            status: isDone || phaseNum > 2 ? 'done' : phaseNum === 2 && isRunning ? 'active' : 'pending',
          },
          {
            id: 'phase3',
            label: 'Fase 3: Export Laporan',
            badge: 'XLS / PDF / MP4',
            desc: phase3SubLabel,
            status: isDone ? 'done' : phaseNum === 3 && isRunning ? 'active' : 'pending',
          },
        ];

        return (
          <div className="space-y-3">
            <div className="bg-card/70 border border-border rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              {stages.map((stage, idx, arr) => (
                <div key={stage.id} className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 ${
                      stage.status === 'done'
                        ? 'bg-gremlin-500/15 text-gremlin-400 border border-gremlin-500/30'
                        : stage.status === 'active'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 animate-pulse ring-2 ring-amber-500/20'
                        : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                    }`}
                  >
                    {stage.status === 'done' ? '✓' : idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-semibold text-xs truncate ${
                          stage.status === 'active'
                            ? 'text-amber-300'
                            : stage.status === 'done'
                            ? 'text-neutral-200'
                            : 'text-neutral-500'
                        }`}
                      >
                        {stage.label}
                      </span>
                      <span
                        className={`text-[9px] font-mono px-1.5 py-0.2 rounded border shrink-0 ${
                          stage.id === 'phase2' && stage.status === 'active'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                            : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                        }`}
                      >
                        {stage.badge}
                      </span>
                    </div>
                    <div className="text-[10px] text-neutral-400 truncate">{stage.desc}</div>
                  </div>
                  {idx < arr.length - 1 && (
                    <div className="hidden xl:block text-neutral-700 ml-auto mr-1">›</div>
                  )}
                </div>
              ))}
            </div>

            {/* Live Agent Status & Phase Detail Banner */}
            {(cp || liveState.discoveredMenus.length > 0) && (
              <div className="bg-neutral-900/70 border border-neutral-800 rounded-xl px-4 py-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {cp?.recording ? (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border bg-rose-500/20 text-rose-300 border-rose-500/40 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping" />
                        REC FASE 2
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md border shrink-0 ${
                          phaseNum === 1
                            ? 'bg-gremlin-500/10 text-gremlin-300 border-gremlin-500/30'
                            : phaseNum === 3
                            ? 'bg-gremlin-500/10 text-gremlin-300 border-gremlin-500/30'
                            : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                        }`}
                      >
                        {isRunning && <span className="w-1.5 h-1.5 rounded-full bg-current animate-ping" />}
                        {phaseNum === 1 ? 'FASE 1 • NO REC' : phaseNum === 3 ? 'FASE 3 • REPORT' : 'FASE 2'}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-neutral-100 truncate">
                      {cp?.title || 'Analisis Menu Aplikasi'}
                    </span>
                  </div>

                  {cp?.testMode && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700 shrink-0">
                      {cp.testMode === 'mixed'
                        ? 'Mode: 1x Negative + 1x Positive'
                        : cp.testMode === 'negative'
                        ? 'Mode: Negative Test'
                        : 'Mode: Positive Verification'}
                    </span>
                  )}
                </div>

                {cp?.detail && (
                  <p className="text-xs text-neutral-400 leading-relaxed">{cp.detail}</p>
                )}

                {liveState.discoveredMenus.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-mono text-neutral-500 uppercase mr-1">Fitur Terdeteksi:</span>
                    {liveState.discoveredMenus.slice(0, 10).map((menu) => (
                      <span
                        key={menu}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-neutral-800/90 text-neutral-200 border border-neutral-700/80"
                      >
                        {menu}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* 🎯 HERO RESULT CARD: Executive QA Bug Summary & 1-Click CI/CD Playwright Spec */}
      {currentRun?.status === 'completed' && (
        <div className="bg-gradient-to-br from-neutral-900 via-neutral-900 to-neutral-950 border-2 border-gremlin-500/30 rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border/80">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-extrabold uppercase px-2.5 py-1 rounded bg-gremlin-500/20 text-gremlin-400 border border-gremlin-500/30 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Audit Otonom Selesai
                </span>
                <span className="text-xs text-neutral-400 font-mono">
                  {steps.length} langkah dievaluasi
                </span>
              </div>
              <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
                {findings.length > 0 ? (
                  <>
                    <span className="text-rose-400">🚨 Ditemukan {findings.length} Bug / Defect</span>
                    <span className="text-sm font-normal text-neutral-400">pada target web</span>
                  </>
                ) : (
                  <>
                    <span className="text-gremlin-300">✅ Web Bersih &amp; Stabil</span>
                    <span className="text-sm font-normal text-neutral-400">— Tidak ada crash kritis terdeteksi</span>
                  </>
                )}
              </h2>
              {regression && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-gremlin-500/10 text-gremlin-300 border border-gremlin-500/20">
                    NEW {regression.summary.new}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                    KNOWN {regression.summary.known}
                  </span>
                  <span className={`px-2 py-0.5 rounded border ${regression.summary.regressed > 0 ? 'bg-rose-500/10 text-rose-300 border-rose-500/30' : 'bg-neutral-800 text-neutral-400 border-neutral-700'}`}>
                    REGRESSED {regression.summary.regressed}
                  </span>
                  <span className={`px-2 py-0.5 rounded border ${regression.summary.fixed > 0 ? 'bg-gremlin-500/10 text-gremlin-300 border-gremlin-500/30' : 'bg-neutral-800 text-neutral-400 border-neutral-700'}`}>
                    FIXED {regression.summary.fixed}
                  </span>
                </div>
              )}
            </div>

            {/* Fase 3 Quick 1-Click Downloads: Excel, PDF, Video & HTML */}
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`${API_BASE}/runs/${runId}/report.xls`}
                download={`gremlin-report-${runId.slice(0, 8)}.xls`}
                className="px-3.5 py-2 rounded-lg bg-gremlin-600 hover:bg-gremlin-500 text-white font-semibold text-xs flex items-center gap-1.5 transition"
                title="Unduh laporan Excel 4 sheet (.xls)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel (.xls)</span>
              </a>

              <a
                href={`${API_BASE}/runs/${runId}/report.pdf`}
                download={`gremlin-report-${runId.slice(0, 8)}.pdf`}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center gap-1.5 transition"
                title="Unduh laporan PDF siap cetak (.pdf)"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF (.pdf)</span>
              </a>

              <a
                href={`${API_BASE}/runs/${runId}/video`}
                download={`gremlin-evidence-${runId.slice(0, 8)}.webm`}
                className="px-3.5 py-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs flex items-center gap-1.5 transition"
                title="Unduh rekaman video pengujian Fase 2 (.webm)"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Video (.webm)</span>
              </a>

              <a
                href={`${API_BASE}/runs/${runId}/evidence-report?format=html`}
                download={`gremlin-evidence-report-${runId.slice(0, 8)}.html`}
                className="px-3.5 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium text-xs border border-border flex items-center gap-1.5 transition"
                title="Unduh laporan HTML interaktif"
              >
                <FileText className="w-3.5 h-3.5 text-gremlin-400" />
                <span>Unduh Laporan &amp; List Test (.html)</span>
              </a>

              <a
                href={`${API_BASE}/runs/${runId}/evidence-report?format=md`}
                download={`gremlin-tested-list-${runId.slice(0, 8)}.md`}
                className="px-3 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium text-xs border border-border flex items-center gap-1.5 transition"
                title="Unduh daftar skenario & checklist pengujian (.md)"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                <span>List Test (.md)</span>
              </a>

              <button
                onClick={copySpec}
                disabled={!specCode}
                className="px-3 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium text-xs border border-border flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                {copiedSpec ? <Check className="w-3.5 h-3.5 text-gremlin-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSpec ? 'Tersalin!' : 'Salin Playwright'}</span>
              </button>

              <button
                onClick={downloadSpec}
                disabled={!specCode}
                className="px-3 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium text-xs border border-border flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                title="Download file regression.spec.ts"
              >
                <Download className="w-3.5 h-3.5 text-gremlin-400" />
                <span>.spec.ts</span>
              </button>
            </div>
          </div>

          {/* Quick Defect Preview Cards */}
          {findings.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-neutral-300 uppercase tracking-wider">
                Daftar Bug yang Perlu Ditindaklanjuti:
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {findings.slice(0, 3).map((f: any, idx: number) => (
                  <div
                    key={f.id || idx}
                    onClick={() => setActiveTab('findings')}
                    className="p-3.5 rounded-xl bg-neutral-950/70 border border-border hover:border-rose-500/40 cursor-pointer transition flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded ${
                            f.severity === 'CRITICAL'
                              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              : f.severity === 'HIGH'
                              ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                              : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                          }`}
                        >
                          {f.severity}
                        </span>
                        <span className="text-[10px] text-neutral-500 font-mono">Step #{f.stepNumber}</span>
                      </div>
                      <div className="font-bold text-xs text-neutral-200 line-clamp-1">{f.title}</div>
                      <p className="text-[11px] text-neutral-400 line-clamp-2 mt-1">{f.description}</p>
                    </div>
                    <div className="text-[10px] text-rose-400 font-medium mt-2 flex items-center gap-1">
                      <span>Lihat detail & fix ›</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-gremlin-950/30 border border-gremlin-500/20 text-xs text-gremlin-300">
              💡 Tidak ditemukan uncaught JavaScript error, dead click, atau respons HTTP 500 selama sesi penjelajahan {steps.length} langkah ini.
            </div>
          )}

          {/* Collapsible Toggle for Live Browser Stream to save vertical space */}
          <div className="pt-2 flex items-center justify-between text-xs text-neutral-400 border-t border-border/50">
            <span>Rekaman layar browser sesi ini dapat dilihat di bawah.</span>
            <button
              type="button"
              onClick={() => setShowBrowserStream(!showBrowserStream)}
              className="text-gremlin-400 hover:text-gremlin-300 font-medium flex items-center gap-1 cursor-pointer"
            >
              {showBrowserStream ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Sembunyikan Layar Browser
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Tampilkan Layar Browser
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Split Layout */}
      {/* Kiri/Tengah: Layar Live Chromium + Card Bawah */}
      {/* Kanan: List Step dan Menu */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Kolom Kiri/Tengah (7 cols on lg, 8 cols on xl) */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-6">
          {/* 1. Layar Live Chromium / Time-Travel Step Snapshot */}
          {showBrowserStream && (
            <div className="space-y-2">
              {selectedStep && (
                <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-accent border border-primary/40 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-foreground">
                      Step #{selectedStep.stepNumber}
                    </span>
                    <span className="text-muted-foreground truncate">
                      ({selectedStep.action?.type}) — {selectedStep.thought}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStep(null)}
                    className="shrink-0 px-2.5 py-1 rounded-md bg-primary text-primary-foreground font-semibold text-[11px] hover:bg-primary/90 transition cursor-pointer"
                  >
                    {isRunning ? 'Kembali ke Live' : 'Kembali ke Terbaru'}
                  </button>
                </div>
              )}
              <LiveBrowserView
                runId={runId}
                targetUrl={currentRun?.url || 'http://localhost:3002'}
                currentUrl={currentRun?.url}
                isRunning={selectedStep ? false : isRunning}
                isPaused={selectedStep ? false : isPaused}
                onPause={handlePause}
                onResume={handleResume}
                onManualAction={fetchFullReport}
                onRequestLogin={() => setShowAuthModal(true)}
                currentThought={selectedStep?.thought || currentThought}
                latestScreenshotPath={selectedStep?.screenshotPath || latestScreenshotPath}
                currentStep={selectedStep?.stepNumber || steps.length}
                maxSteps={currentRun?.maxSteps || 20}
                viewport={currentRun?.viewport}
              />
            </div>
          )}

          {/* 2. Bawah Layar Live: Card Detail, Metrik & Findings */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xl space-y-6">
            {/* Header Card & Metrics Summary */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-gremlin-500" />
                  Exploratory Session Telemetry & Findings
                </h2>
                {currentRun && (
                  <p className="text-xs font-mono text-gremlin-400 truncate max-w-md">
                    Target: <span className="underline">{currentRun.url}</span>
                  </p>
                )}
              </div>

              {/* Metrics Counters */}
              <div className="flex items-center gap-3">
                <div className="px-3.5 py-2 bg-neutral-900/80 rounded-xl border border-neutral-800 text-center">
                  <div className="text-[10px] uppercase font-semibold text-neutral-400">Steps</div>
                  <div className="text-base font-bold font-mono text-white">
                    {steps.length} / {currentRun?.maxSteps || 20}
                  </div>
                </div>

                <div className="px-3.5 py-2 bg-neutral-900/80 rounded-xl border border-neutral-800 text-center">
                  <div className="text-[10px] uppercase font-semibold text-neutral-400">Signals</div>
                  <div
                    className={`text-base font-bold font-mono ${
                      signals.length > 0 ? 'text-amber-400' : 'text-neutral-300'
                    }`}
                  >
                    {signals.length}
                  </div>
                </div>

                <div className="px-3.5 py-2 bg-neutral-900/80 rounded-xl border border-neutral-800 text-center">
                  <div className="text-[10px] uppercase font-semibold text-neutral-400">Bugs</div>
                  <div
                    className={`text-base font-bold font-mono ${
                      findings.length > 0 ? 'text-rose-400' : 'text-neutral-300'
                    }`}
                  >
                    {findings.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Scenario Plan & Coverage Backbone */}
            <ScenarioPlanManager
              runId={runId}
              scenarios={scenarios}
              coverage={coverage}
              runStatus={currentRun?.status || 'queued'}
              onRefresh={fetchFullReport}
            />

            {/* Sub-Navigation Tabs under the live screen */}
            <div className="flex border-b border-border gap-2">
              <button
                onClick={() => setActiveTab('findings')}
                className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
                  activeTab === 'findings'
                    ? 'border-rose-400 text-rose-400 bg-neutral-900/80'
                    : 'border-transparent text-neutral-400 hover:text-white'
                }`}
              >
                <ShieldAlert className="w-4 h-4" /> Bug Findings ({findings.length})
              </button>

              <button
                onClick={() => setActiveTab('signals')}
                className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
                  activeTab === 'signals'
                    ? 'border-amber-400 text-amber-400 bg-neutral-900/80'
                    : 'border-transparent text-neutral-400 hover:text-white'
                }`}
              >
                <Radio className="w-4 h-4" /> Telemetry Signals ({signals.length})
              </button>

              <button
                onClick={() => setActiveTab('spec')}
                className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
                  activeTab === 'spec'
                    ? 'border-gremlin-500 text-gremlin-400 bg-neutral-900/80'
                    : 'border-transparent text-neutral-400 hover:text-white'
                }`}
              >
                <Code2 className="w-4 h-4" /> Playwright Regression Spec
              </button>
            </div>

            {/* Tab 1: Findings */}
            {activeTab === 'findings' && (
              <div className="space-y-4 pt-1">
                {findings.length === 0 ? (
                  <div className="p-10 text-center bg-neutral-900/40 border border-border rounded-xl">
                    <CheckCircle2 className="w-8 h-8 text-gremlin-400 mx-auto mb-2 opacity-80" />
                    <h4 className="font-semibold text-neutral-200 text-sm">
                      No Defect Findings Detected Yet
                    </h4>
                    <p className="text-xs text-neutral-400 mt-1">
                      {isRunning
                        ? 'Gremlin agent is still exploring... Bugs will be synthesized once anomalies are detected.'
                        : 'No critical crashes, dead clicks, or server errors detected in this session.'}
                    </p>
                  </div>
                ) : (
                  findings.map((f: any) => (
                    <FindingCard
                      key={f.id}
                      finding={f}
                      lifecycle={
                        regression?.findings?.find((item: any) => item.finding.id === f.id)?.lifecycle
                      }
                    />
                  ))
                )}
              </div>
            )}

            {/* Tab 2: Telemetry Signals */}
            {activeTab === 'signals' && (
              <div className="space-y-3 pt-1">
                {signals.length === 0 ? (
                  <div className="p-8 text-center text-neutral-500 bg-neutral-900/40 rounded-xl border border-border text-xs">
                    No runtime telemetry errors captured.
                  </div>
                ) : (
                  signals.map((sig: any) => (
                    <div
                      key={sig.id}
                      className="bg-neutral-900/80 border border-border rounded-xl p-4 flex items-start gap-3 shadow-sm"
                    >
                      <div
                        className={`p-2 rounded-lg ${
                          sig.type === 'console_error' || sig.type === 'unhandled_rejection'
                            ? 'bg-rose-500/10 text-rose-400'
                            : sig.type === 'http_5xx'
                              ? 'bg-orange-500/10 text-orange-400'
                              : 'bg-amber-500/10 text-amber-400'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold font-mono text-neutral-300 uppercase">
                            {sig.type}
                          </span>
                          <span className="text-[10px] text-neutral-500 font-mono" suppressHydrationWarning>
                            Step #{sig.stepNumber} • {new Date(sig.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-200 font-mono mt-1 break-words">
                          {sig.message}
                        </p>
                        {sig.data && (
                          <pre className="mt-2 text-[11px] bg-neutral-950 p-2.5 rounded border border-neutral-800 text-neutral-400 overflow-x-auto">
                            {JSON.stringify(sig.data, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab 3: Playwright Regression Spec */}
            {activeTab === 'spec' && (
              <div className="space-y-4 pt-1">
                <div className="flex items-center justify-between bg-neutral-900/80 border border-border p-3.5 rounded-xl">
                  <div>
                    <h4 className="text-xs font-semibold text-neutral-200 flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-gremlin-400" /> Executable Playwright Test
                    </h4>
                    <p className="text-[11px] text-neutral-400 mt-0.5">
                      Auto-saved at <code className="text-gremlin-400">data/runs/{runId}/regression.spec.ts</code>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleVerifySpec}
                      disabled={!specCode || verifyingSpec}
                      className="px-3 py-1.5 rounded-lg bg-gremlin-500/10 border border-gremlin-500/30 hover:bg-gremlin-500/20 text-gremlin-300 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                      title="Jalankan spec 2x dan verifikasi apakah failure-nya stabil dan sesuai bug"
                    >
                      <ShieldCheck className={`w-3.5 h-3.5 ${verifyingSpec ? 'animate-pulse' : ''}`} />
                      {verifyingSpec ? 'Memverifikasi...' : 'Verify Repro'}
                    </button>
                    <button
                      onClick={copySpec}
                      disabled={!specCode}
                      className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      {copiedSpec ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-gremlin-400" /> Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy Test Code
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {verificationError && (
                  <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-300 text-xs">
                    Verifikasi gagal: {verificationError}
                  </div>
                )}

                {verificationResult && (
                  <div className="p-4 rounded-xl bg-neutral-900/80 border border-neutral-800 space-y-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-semibold text-white flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-gremlin-400" /> Spec Verification
                      </span>
                      <span className="font-mono text-neutral-400">{verificationResult.evidence}</span>
                    </div>
                    <div className="space-y-1.5">
                      {(verificationResult.tests || []).map((test: any, index: number) => (
                        <div key={index} className="flex items-start gap-2 text-xs">
                          {test.outcome === 'verified-failure' ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                          ) : test.outcome === 'verified-pass' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-gremlin-400 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <span className="text-neutral-200">{test.title}</span>
                            <span className="ml-2 font-mono text-[10px] text-neutral-500">{test.outcome}</span>
                            {test.firstError && (
                              <p className="text-[10px] text-neutral-500 font-mono truncate">{test.firstError}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {specCode ? (
                  <pre className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-neutral-300 text-xs font-mono overflow-x-auto leading-relaxed max-h-96">
                    <code>{specCode}</code>
                  </pre>
                ) : (
                  <div className="p-10 text-center bg-neutral-900/40 border border-border rounded-xl text-neutral-400 text-xs">
                    Regression spec will be generated automatically once the exploration session concludes.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Kolom Kanan: List Step dan Menu (5 cols on lg, 4 cols on xl) */}
        <div className="lg:col-span-5 xl:col-span-4 sticky top-20">
          <div className="bg-card border border-border rounded-2xl p-5 shadow-xl flex flex-col max-h-[calc(100vh-100px)]">
            {/* Header List Step & Menu */}
            <div className="pb-4 mb-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListTree className="w-4 h-4 text-gremlin-400" />
                <h3 className="font-bold text-sm text-white">Execution Steps & Audit</h3>
              </div>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                {steps.length} {steps.length === 1 ? 'Step' : 'Steps'}
              </span>
            </div>

            {/* Scrollable Timeline Container */}
            <div className="flex-1 overflow-y-auto pr-1">
              <StepTimeline
                runId={runId}
                steps={steps}
                signals={signals}
                selectedStepNumber={selectedStep?.stepNumber ?? null}
                onSelectStep={(step) => {
                  if (selectedStep?.stepNumber === step.stepNumber) {
                    setSelectedStep(null);
                  } else {
                    setSelectedStep(step);
                    setShowBrowserStream(true);
                  }
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

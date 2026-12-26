'use client';

import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileText,
  FolderTree,
  Info,
  Lightbulb,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { SearchableSelect, type SearchableOption } from '../../../components/SearchableSelect';
import { API_BASE } from '../../../lib/api';
import { useI18n } from '../../../lib/i18n';

interface RepoAuditFinding {
  id: string;
  ruleId: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  category: string;
  file: string;
  line: number;
  snippet: string;
  explanation: string;
  suggestedFix: string;
}

interface RepoDismissedFinding {
  ruleId: string;
  file: string;
  line: number;
  reason: string;
}

interface RepoAdvisory {
  title: string;
  area: string;
  recommendation: string;
}

interface RepoCheckSummaryItem {
  ruleId: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'PASS' | 'FAIL';
  failCount: number;
}

interface RepoRouteEndpoint {
  method: string;
  path: string;
  file: string;
  line: number;
}

interface RepoAuditDetail {
  id: string;
  projectId: string;
  projectName: string;
  repoUrl: string;
  branch: string;
  auditScope: string;
  status: 'running' | 'completed' | 'failed';
  techStack: string[];
  structure: {
    rootDirs: string[];
    folderStats?: Array<{ path: string; files: number }>;
    routes?: RepoRouteEndpoint[];
    apiFiles?: string[];
    routeFiles: string[];
    extensions: Record<string, number>;
  };
  findings: RepoAuditFinding[];
  dismissed?: RepoDismissedFinding[];
  advisories?: RepoAdvisory[];
  checksSummary?: RepoCheckSummaryItem[];
  summary: string | null;
  securityScore: number;
  filesScanned: number;
  totalFiles: number;
  aiVerified: boolean;
  error: string | null;
  createdAt: string;
}

const RULE_SHORT_LABELS: Record<string, string> = {
  SECRET_AWS_KEY: 'AWS Access Key',
  SECRET_TOKEN_LITERAL: 'API / Private Token',
  SECRET_HARDCODED_CREDENTIAL: 'Hardcoded Credentials',
  SQL_INJECTION_RISK: 'SQL Injection',
  COMMAND_INJECTION_RISK: 'Command / Eval',
  XSS_UNSAFE_HTML: 'Unsafe HTML / XSS',
  CORS_WILDCARD: 'CORS Wildcard',
  WEAK_CRYPTO_MD5_SHA1: 'Weak Crypto',
  PATH_TRAVERSAL_RISK: 'Path Traversal',
  SSRF_RISK: 'SSRF',
};

function methodBadgeClass(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
    case 'POST':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'PUT':
    case 'PATCH':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    case 'DELETE':
      return 'bg-red-500/15 text-red-400 border-red-500/30';
    default:
      return 'bg-surface-raised text-muted-foreground border-surface-border';
  }
}

export default function RepoAuditDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, lang } = useI18n();
  const [audit, setAudit] = useState<RepoAuditDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'findings' | 'dismissed' | 'advisories'>('findings');
  const [severityFilter, setSeverityFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScoreTooltip, setShowScoreTooltip] = useState(false);

  const fetchAudit = async () => {
    try {
      const res = await fetch(`${API_BASE}/repo-audits/${id}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setAudit(data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAudit();
  }, [id]);

  useEffect(() => {
    if (audit?.status !== 'running') return;
    const timer = setInterval(fetchAudit, 2000);
    return () => clearInterval(timer);
  }, [audit?.status, id]);

  const severityOptions: SearchableOption[] = [
    { value: '', label: lang === 'en' ? 'All Severities' : 'Semua Severity' },
    { value: 'CRITICAL', label: 'CRITICAL' },
    { value: 'HIGH', label: 'HIGH' },
    { value: 'MEDIUM', label: 'MEDIUM' },
    { value: 'LOW', label: 'LOW' },
  ];

  const categoryOptions: SearchableOption[] = useMemo(() => {
    const cats = Array.from(new Set((audit?.findings || []).map((f) => f.category)));
    return [
      { value: '', label: lang === 'en' ? 'All Categories' : 'Semua Kategori' },
      ...cats.map((c) => ({ value: c, label: c.toUpperCase() })),
    ];
  }, [audit?.findings, lang]);

  const filteredFindings = useMemo(() => {
    return (audit?.findings || []).filter((f) => {
      if (severityFilter && f.severity !== severityFilter) return false;
      if (categoryFilter && f.category !== categoryFilter) return false;
      return true;
    });
  }, [audit?.findings, severityFilter, categoryFilter]);

  const copyFix = async (findingId: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(findingId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin text-gremlin-500" />
        {t('common.loading')}
      </div>
    );
  }

  if (!audit) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-sm text-muted-foreground">Audit tidak ditemukan.</p>
        <Link href="/repo-audit" className="text-xs text-gremlin-400 hover:underline">
          ← {t('common.back')}
        </Link>
      </div>
    );
  }

  const folderStats = audit.structure.folderStats || [];
  const routes = audit.structure.routes || [];
  const apiFiles = audit.structure.apiFiles || audit.structure.routeFiles || [];
  const dismissedList = audit.dismissed || [];
  const advisoriesList = audit.advisories || [];
  const checksSummary = audit.checksSummary || [];

  const criticalCount = audit.findings.filter((f) => f.severity === 'CRITICAL').length;
  const highCount = audit.findings.filter((f) => f.severity === 'HIGH').length;
  const mediumCount = audit.findings.filter((f) => f.severity === 'MEDIUM').length;
  const lowCount = audit.findings.filter((f) => f.severity === 'LOW').length;
  const criticalPenalty = criticalCount * 20;
  const highPenalty = highCount * 10;
  const mediumPenalty = Math.min(25, mediumCount * 5);
  const lowPenalty = Math.min(10, lowCount * 2);
  const rawScore = 100 - criticalPenalty - highPenalty - mediumPenalty - lowPenalty;
  const capApplied =
    criticalCount > 0 && rawScore > 49
      ? 49
      : criticalCount === 0 && highCount > 0 && rawScore > 79
        ? 79
        : null;
  const scoreReason =
    audit.findings.length === 0
      ? lang === 'en'
        ? `Score 100/100 because 0 active vulnerabilities passed validation across ${checksSummary.length || 10} security rules (${dismissedList.length} false positive eliminated by AI, ${advisoriesList.length} hardening advisory).`
        : `Skor 100/100 karena 0 kerentanan aktif lolos validasi di ${checksSummary.length || 10} aturan keamanan (${dismissedList.length} false positive dieliminasi AI, ${advisoriesList.length} saran hardening).`
      : capApplied === 49
        ? `Skor dikunci maksimal 49/100 karena ditemukan ${criticalCount} temuan CRITICAL.`
        : capApplied === 79
          ? `Skor dikunci maksimal 79/100 karena ditemukan ${highCount} temuan HIGH.`
          : `Skor dihitung dari 100 dikurangi total penalti ${criticalPenalty + highPenalty + mediumPenalty + lowPenalty} poin dari ${audit.findings.length} temuan aktif.`;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-surface-border pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link href="/repo-audit" className="inline-flex items-center gap-1 hover:text-foreground">
              <ArrowLeft className="w-3.5 h-3.5" />
              {t('repoAudit.title')}
            </Link>
            <span>/</span>
            <span className="font-semibold text-foreground">{audit.projectName}</span>
          </div>
          <h1 className="font-mono text-sm sm:text-base font-semibold text-foreground truncate">
            {audit.repoUrl} <span className="text-muted-foreground">({audit.branch})</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href={`/projects/${audit.projectId}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-surface-raised px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-hover"
          >
            <FolderTree className="w-3.5 h-3.5 text-gremlin-400" />
            {lang === 'en' ? 'Open Project' : 'Buka Project'}
          </Link>
          <a
            href={`${API_BASE}/repo-audits/${audit.id}/report.pdf`}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-surface-raised px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-hover"
          >
            <FileText className="w-3.5 h-3.5 text-red-400" />
            PDF
          </a>
          <a
            href={`${API_BASE}/repo-audits/${audit.id}/report.md`}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-surface-raised px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-hover"
          >
            <Download className="w-3.5 h-3.5 text-gremlin-400" />
            Markdown (.md)
          </a>
        </div>
      </div>

      {audit.status === 'running' && (
        <div className="rounded-xl border border-gremlin-500/30 bg-gremlin-500/10 p-4 flex items-center gap-3 text-xs text-gremlin-300">
          <Loader2 className="w-4 h-4 animate-spin text-gremlin-400 shrink-0" />
          <span>
            {lang === 'en'
              ? 'Cloning repository, extracting routes & stack, and reviewing vulnerabilities...'
              : 'Sedang clone repository, mengekstrak route & tech stack, dan menganalisa kerentanan...'}
          </span>
        </div>
      )}

      {audit.status === 'failed' && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-2.5 text-xs text-red-300">
          <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Audit gagal dijalankan</div>
            <div className="font-mono text-[11px] mt-1">{audit.error}</div>
          </div>
        </div>
      )}

      {/* Prominent Security Score + Itemized Cause Waterfall */}
      <div className="rounded-xl border border-surface-border bg-surface-card p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Big Score + Status */}
        <div className="lg:col-span-4 space-y-2 border-b lg:border-b-0 lg:border-r border-surface-border pb-4 lg:pb-0 lg:pr-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground uppercase font-semibold">
              Security Score
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                audit.aiVerified
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25'
                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/25'
              }`}
            >
              {audit.aiVerified ? 'AI Verified' : 'Static Fallback'}
            </span>
          </div>

          <div className="flex items-baseline gap-2 relative">
            <span
              className={`text-4xl font-bold tracking-tight ${
                audit.securityScore >= 80
                  ? 'text-emerald-400'
                  : audit.securityScore >= 50
                    ? 'text-amber-400'
                    : 'text-red-400'
              }`}
            >
              {audit.securityScore}
            </span>
            <span className="text-sm text-muted-foreground">/ 100</span>

            {/* Interactive Formula Tooltip */}
            <div
              className="relative inline-flex items-center"
              onMouseEnter={() => setShowScoreTooltip(true)}
              onMouseLeave={() => setShowScoreTooltip(false)}
            >
              <button
                type="button"
                onClick={() => setShowScoreTooltip((v) => !v)}
                aria-label="Rumus Security Score"
                className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-surface-raised px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:border-gremlin-500/40 transition"
              >
                <Info className="w-3 h-3 text-gremlin-400" />
                <span>Rumus</span>
              </button>

              {showScoreTooltip && (
                <div className="absolute left-0 top-full mt-2 z-40 w-80 rounded-lg border border-surface-border bg-surface-card p-3.5 shadow-2xl text-[11px] space-y-2">
                  <div className="font-semibold text-foreground">
                    Rumus &amp; Cara Hitung Security Score
                  </div>
                  <div className="space-y-1 text-muted-foreground font-mono text-[10.5px]">
                    <div className="flex justify-between">
                      <span>Skor Awal</span>
                      <span className="text-foreground">100</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-red-400">CRITICAL (-20, Cap ≤ 49)</span>
                      <span>-{criticalPenalty}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-orange-400">HIGH (-10, Cap ≤ 79)</span>
                      <span>-{highPenalty}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-amber-400">MEDIUM (-5, maks -25)</span>
                      <span>-{mediumPenalty}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-blue-400">LOW (-2, maks -10)</span>
                      <span>-{lowPenalty}</span>
                    </div>
                    <div className="border-t border-surface-border pt-1 flex justify-between text-foreground font-semibold">
                      <span>Hitungan Mentah</span>
                      <span>{Math.max(0, rawScore)} / 100</span>
                    </div>
                    {capApplied && (
                      <div className="flex justify-between text-red-400 font-semibold">
                        <span>Hard Cap ({criticalCount > 0 ? 'CRITICAL' : 'HIGH'})</span>
                        <span>→ {audit.securityScore} / 100</span>
                      </div>
                    )}
                  </div>
                  <p className="text-[10.5px] text-muted-foreground leading-relaxed border-t border-surface-border pt-1.5">
                    Rentang: <span className="text-emerald-400">80–100 Aman</span> ·{' '}
                    <span className="text-amber-400">50–79 Perlu Perbaikan</span> ·{' '}
                    <span className="text-red-400">0–49 Risiko Tinggi</span>.
                  </p>
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-foreground/90 leading-relaxed">{scoreReason}</p>

          <div className="pt-1 flex flex-wrap gap-3 text-[11px] text-muted-foreground font-mono">
            <span>
              Files: <strong className="text-foreground">{audit.filesScanned}</strong>/{audit.totalFiles || audit.filesScanned}
            </span>
            <span>·</span>
            <span>Snapshot HEAD (CVE belum dicek)</span>
          </div>
        </div>

        {/* Right: Clear Itemized Waterfall ("Kenapa dapat skor ini?") */}
        <div className="lg:col-span-8 space-y-2">
          <div className="text-xs font-semibold text-foreground">
            {lang === 'en' ? 'Why did it get this score?' : 'Kenapa dapat skor ini? (Rincian Penyebab)'}
          </div>

          <div className="rounded-lg border border-surface-border bg-background divide-y divide-surface-border text-xs">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-muted-foreground">Skor awal audit</span>
              <span className="font-mono font-semibold text-foreground">100</span>
            </div>

            {audit.findings.length === 0 ? (
              <div className="flex items-center justify-between px-3 py-2 text-emerald-400">
                <span>✓ Tidak ada temuan kerentanan aktif ({checksSummary.length || 10} aturan lolos)</span>
                <span className="font-mono font-semibold">0</span>
              </div>
            ) : (
              audit.findings.map((f) => {
                const pts =
                  f.severity === 'CRITICAL' ? 20 : f.severity === 'HIGH' ? 10 : f.severity === 'MEDIUM' ? 5 : 2;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setActiveTab('findings');
                      document.getElementById(`finding-${f.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-surface-raised transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold shrink-0 ${
                          f.severity === 'CRITICAL'
                            ? 'bg-red-500/20 text-red-400'
                            : f.severity === 'HIGH'
                              ? 'bg-orange-500/20 text-orange-400'
                              : f.severity === 'MEDIUM'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-blue-500/20 text-blue-400'
                        }`}
                      >
                        {f.severity}
                      </span>
                      <span className="truncate text-foreground">{f.title}</span>
                      <span className="font-mono text-[10px] text-muted-foreground truncate shrink-0">
                        ({f.file}:{f.line})
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-red-400 shrink-0">-{pts}</span>
                  </button>
                );
              })
            )}

            {capApplied && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 bg-red-500/5 text-red-300">
                <div className="space-y-0.5">
                  <div>
                    Batas maksimal (Hard Cap) karena ada temuan {criticalCount > 0 ? 'CRITICAL' : 'HIGH'}
                  </div>
                  <div className="text-[11px] text-red-300/80">
                    {criticalCount > 0
                      ? `Hitungan mentah ${rawScore}/100, namun ≥ 1 temuan CRITICAL (kebocoran secret/RCE) langsung masuk zona merah (< 50) agar risiko fatal tidak tampak aman.`
                      : `Hitungan mentah ${rawScore}/100, namun ≥ 1 temuan HIGH dibatasi maksimal 79 (zona kuning) agar tidak masuk kategori aman (≥ 80).`}
                  </div>
                </div>
                <span className="font-mono font-semibold shrink-0">→ maks {capApplied}</span>
              </div>
            )}

            {dismissedList.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('dismissed')}
                className="w-full flex items-center justify-between px-3 py-2 text-left text-muted-foreground hover:bg-surface-raised transition"
              >
                <span>ℹ {dismissedList.length} kandidat dieliminasi AI (false positive — klik untuk lihat)</span>
                <span className="font-mono">0</span>
              </button>
            )}

            {advisoriesList.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('advisories')}
                className="w-full flex items-center justify-between px-3 py-2 text-left text-amber-300/90 hover:bg-surface-raised transition"
              >
                <span>💡 {advisoriesList.length} rekomendasi hardening non-kerentanan (klik untuk lihat)</span>
                <span className="font-mono">0</span>
              </button>
            )}

            <div className="flex items-center justify-between px-3 py-2 bg-surface-raised font-semibold">
              <span className="text-foreground">Skor Akhir</span>
              <span className="font-mono text-foreground">{audit.securityScore} / 100</span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Meta Strip: Tech Stack & Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-surface-border bg-surface-card p-4">
          <div className="text-[11px] text-muted-foreground uppercase font-semibold">Tech Stack</div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {audit.techStack.length > 0 ? (
              audit.techStack.map((tech) => (
                <span
                  key={tech}
                  className="rounded border border-surface-border bg-surface-raised px-1.5 py-0.5 text-[10px] font-mono text-foreground"
                >
                  {tech}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">-</span>
            )}
          </div>
        </div>

        <div className="md:col-span-2 rounded-xl border border-surface-border bg-surface-card p-4 text-xs leading-relaxed text-foreground/90">
          <div className="text-[11px] text-gremlin-400 uppercase font-semibold mb-1">AI Summary</div>
          {audit.summary || '-'}
        </div>
      </div>

      {/* Audit Checks Matrix */}
      {checksSummary.length > 0 && (
        <div className="rounded-xl border border-surface-border bg-surface-card p-4 space-y-2.5">
          <div className="text-xs font-semibold text-foreground">
            Audit Checks Matrix ({checksSummary.length} Aturan OWASP &amp; Secrets)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {checksSummary.map((chk) => (
              <div
                key={chk.ruleId}
                className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[11px] ${
                  chk.status === 'PASS'
                    ? 'border-surface-border bg-background text-muted-foreground'
                    : 'border-red-500/30 bg-red-500/10 text-red-300'
                }`}
              >
                <span className="truncate text-[11px] font-medium" title={chk.title}>
                  {RULE_SHORT_LABELS[chk.ruleId] || chk.ruleId}
                </span>
                {chk.status === 'PASS' ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3 h-3" /> Pass
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-red-400 shrink-0">
                    {chk.failCount} Fail
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2-Level Folder Structure & Real Extracted HTTP Routes */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-surface-border bg-surface-card p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <FolderTree className="w-4 h-4 text-gremlin-400" />
            Struktur Folder (2 Level)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {folderStats.length > 0 ? (
              folderStats.map((fs) => (
                <span
                  key={fs.path}
                  className="inline-flex items-center gap-1.5 rounded border border-surface-border bg-background px-2 py-0.5 font-mono text-[11px] text-foreground"
                >
                  <span>{fs.path}</span>
                  <span className="text-[10px] text-muted-foreground">({fs.files})</span>
                </span>
              ))
            ) : audit.structure.rootDirs.length > 0 ? (
              audit.structure.rootDirs.map((d) => (
                <span
                  key={d}
                  className="rounded border border-surface-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                >
                  /{d}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">-</span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-surface-border bg-surface-card p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <FileCode2 className="w-4 h-4 text-gremlin-400" />
            Endpoints Terdeteksi ({routes.length})
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1.5">
            {routes.length > 0 ? (
              routes.map((r, idx) => (
                <div
                  key={`${r.method}-${r.path}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded border border-surface-border bg-background px-2.5 py-1 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold shrink-0 ${methodBadgeClass(r.method)}`}
                    >
                      {r.method}
                    </span>
                    <span className="font-mono text-foreground truncate">{r.path}</span>
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground shrink-0 truncate max-w-[160px]">
                    {r.file}:{r.line}
                  </span>
                </div>
              ))
            ) : apiFiles.length > 0 ? (
              <div className="space-y-1 font-mono text-[11px] text-muted-foreground">
                {apiFiles.map((af) => (
                  <div key={af}>{af}</div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">
                Tidak ada definisi endpoint HTTP eksplisit yang terdeteksi.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3-Tab Investigation Section: Temuan Aktif | Dieliminasi AI | Hardening & Advisory */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-surface-border pb-3">
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('findings')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'findings'
                  ? 'bg-gremlin-600 text-white'
                  : 'bg-surface-card border border-surface-border text-muted-foreground hover:text-foreground'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Temuan Aktif ({audit.findings.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dismissed')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'dismissed'
                  ? 'bg-gremlin-600 text-white'
                  : 'bg-surface-card border border-surface-border text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Dieliminasi AI ({dismissedList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('advisories')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'advisories'
                  ? 'bg-gremlin-600 text-white'
                  : 'bg-surface-card border border-surface-border text-muted-foreground hover:text-foreground'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              Hardening &amp; Advisory ({advisoriesList.length})
            </button>
          </div>

          {activeTab === 'findings' && audit.findings.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-40">
                <SearchableSelect
                  options={severityOptions}
                  value={severityFilter}
                  onChange={setSeverityFilter}
                  searchPlaceholder="Cari severity..."
                />
              </div>
              <div className="w-40">
                <SearchableSelect
                  options={categoryOptions}
                  value={categoryFilter}
                  onChange={setCategoryFilter}
                  searchPlaceholder="Cari kategori..."
                />
              </div>
            </div>
          )}
        </div>

        {activeTab === 'findings' && (
          filteredFindings.length === 0 && audit.status === 'completed' ? (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-8 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-emerald-400 mx-auto" />
              <div className="text-sm font-semibold text-foreground">
                {lang === 'en' ? 'No active vulnerabilities detected' : 'Tidak ada temuan kerentanan aktif'}
              </div>
              {advisoriesList.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Cek tab <strong className="text-foreground">Hardening &amp; Advisory ({advisoriesList.length})</strong> untuk saran peningkatan keamanan non-vulnerability.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredFindings.map((f) => (
                <div
                  key={f.id}
                  id={`finding-${f.id}`}
                  className="rounded-xl border border-surface-border bg-surface-card p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          f.severity === 'CRITICAL'
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : f.severity === 'HIGH'
                              ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                              : f.severity === 'MEDIUM'
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                        }`}
                      >
                        {f.severity}
                      </span>
                      <h3 className="text-xs sm:text-sm font-semibold text-foreground">{f.title}</h3>
                    </div>
                    <span className="font-mono text-[11px] text-gremlin-400">
                      {f.file}:{f.line}
                    </span>
                  </div>

                  <p className="text-xs text-muted-foreground leading-relaxed">{f.explanation}</p>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="rounded-lg border border-surface-border bg-background p-3 space-y-1">
                      <div className="text-[10px] font-semibold uppercase text-red-400">
                        Kode Terdeteksi
                      </div>
                      <pre className="font-mono text-[11px] text-foreground/90 overflow-x-auto whitespace-pre-wrap">
                        {f.snippet}
                      </pre>
                    </div>

                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase text-emerald-400">
                          <Wrench className="w-3 h-3" />
                          Saran Perbaikan
                        </span>
                        <button
                          type="button"
                          onClick={() => copyFix(f.id, f.suggestedFix)}
                          className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                        >
                          {copiedId === f.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          {copiedId === f.id ? t('common.copied') : t('common.copy')}
                        </button>
                      </div>
                      <pre className="font-mono text-[11px] text-emerald-200/90 overflow-x-auto whitespace-pre-wrap">
                        {f.suggestedFix}
                      </pre>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {activeTab === 'dismissed' && (
          dismissedList.length === 0 ? (
            <div className="rounded-xl border border-surface-border bg-surface-card p-8 text-center text-xs text-muted-foreground">
              Tidak ada kandidat temuan yang dieliminasi AI.
            </div>
          ) : (
            <div className="space-y-2.5">
              {dismissedList.map((d, idx) => (
                <div
                  key={`${d.ruleId}-${d.file}-${idx}`}
                  className="rounded-xl border border-surface-border bg-surface-card p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded border border-surface-border bg-surface-raised px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {d.ruleId}
                    </span>
                    <span className="font-mono text-[11px] text-gremlin-400">
                      {d.file}:{d.line}
                    </span>
                  </div>
                  <p className="text-xs text-foreground/90 leading-relaxed">{d.reason}</p>
                </div>
              ))}
            </div>
          )
        )}

        {activeTab === 'advisories' && (
          advisoriesList.length === 0 ? (
            <div className="rounded-xl border border-surface-border bg-surface-card p-8 text-center text-xs text-muted-foreground">
              Tidak ada rekomendasi hardening tambahan.
            </div>
          ) : (
            <div className="space-y-2.5">
              {advisoriesList.map((a, idx) => (
                <div
                  key={`${a.title}-${idx}`}
                  className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                      {a.title}
                    </h3>
                    <span className="font-mono text-[11px] text-amber-300">{a.area}</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{a.recommendation}</p>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}

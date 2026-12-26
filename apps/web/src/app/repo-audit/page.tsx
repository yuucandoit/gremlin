'use client';

import type { Project } from '@gremlin/shared';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderGit2,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { SearchableSelect, type SearchableOption } from '../../components/SearchableSelect';
import { API_BASE } from '../../lib/api';
import { getStoredToken } from '../../lib/authApi';
import { useI18n } from '../../lib/i18n';
import { createProject, listProjects } from '../../lib/projectsApi';

interface RepoAuditItem {
  id: string;
  projectId: string;
  projectName: string;
  repoUrl: string;
  branch: string;
  auditScope: string;
  status: 'running' | 'completed' | 'failed';
  techStack: string[];
  securityScore: number;
  filesScanned: number;
  findings: any[];
  createdAt: string;
}

export default function RepoAuditPage() {
  const { t, lang } = useI18n();
  const router = useRouter();

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');

  // Inline + New Project form
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjUrl, setNewProjUrl] = useState('https://app.local');
  const [newProjDesc, setNewProjDesc] = useState('');
  const [creatingProj, setCreatingProj] = useState(false);

  // Audit Form
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [auditScope, setAuditScope] = useState('full');
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // History
  const [audits, setAudits] = useState<RepoAuditItem[]>([]);
  const [filterProjectId, setFilterProjectId] = useState('');
  const [loadingAudits, setLoadingAudits] = useState(true);

  const authHeaders = () => {
    const tok = getStoredToken();
    return {
      'Content-Type': 'application/json',
      ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
    };
  };

  const loadData = async () => {
    try {
      const [projList, auditRes] = await Promise.all([
        listProjects().catch(() => [] as Project[]),
        fetch(`${API_BASE}/repo-audits`, { cache: 'no-store' }),
      ]);
      setProjects(projList);
      if (!selectedProjectId && projList.length > 0) {
        setSelectedProjectId(projList[0].id);
      }
      if (auditRes.ok) {
        const list = await auditRes.json();
        setAudits(Array.isArray(list) ? list : []);
      }
    } finally {
      setLoadingAudits(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const projectOptions: SearchableOption[] = useMemo(
    () =>
      projects.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: p.baseUrl,
      })),
    [projects]
  );

  const filterProjectOptions: SearchableOption[] = useMemo(
    () => [
      { value: '', label: lang === 'en' ? 'All Projects' : 'Semua Project' },
      ...projectOptions,
    ],
    [projectOptions, lang]
  );

  const branchOptions: SearchableOption[] = [
    { value: 'main', label: 'main', sublabel: 'Default branch' },
    { value: 'master', label: 'master' },
    { value: 'develop', label: 'develop' },
    { value: 'staging', label: 'staging' },
    { value: 'production', label: 'production' },
  ];

  const scopeOptions: SearchableOption[] = [
    {
      value: 'full',
      label: lang === 'en' ? 'Full Security & Structure' : 'Full Security & Struktur Kode',
      sublabel: 'OWASP + Secrets + Tech Stack + Fix Suggestions',
    },
    {
      value: 'owasp',
      label: lang === 'en' ? 'OWASP Vulnerabilities Only' : 'Vulnerability OWASP Saja',
      sublabel: 'SQLi, XSS, Command Injection, CORS, Weak Crypto',
    },
    {
      value: 'secrets',
      label: lang === 'en' ? 'Hardcoded Secrets & Keys' : 'Secrets & API Key Bocor',
      sublabel: 'AWS, OpenAI, GitHub tokens, JWT/DB secrets',
    },
    {
      value: 'structure',
      label: lang === 'en' ? 'Code Structure & Routes' : 'Struktur Kode & Daftar Route',
      sublabel: 'Zero-LLM architectural overview',
    },
  ];

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) {
      setError(t('repoAudit.errProjectName'));
      return;
    }
    setError(null);
    setCreatingProj(true);
    try {
      const created = await createProject({
        name: newProjName.trim(),
        baseUrl: newProjUrl.trim() || 'https://app.local',
        description: newProjDesc.trim() || undefined,
      });
      setProjects((prev) => [created, ...prev]);
      setSelectedProjectId(created.id);
      setNewProjName('');
      setNewProjDesc('');
      setShowNewProject(false);
    } catch (err: any) {
      setError(err?.message || 'Gagal membuat project baru.');
    } finally {
      setCreatingProj(false);
    }
  };

  const handleStartAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedProjectId) {
      setError(t('repoAudit.errProjectRequired'));
      return;
    }
    if (!repoUrl.trim()) {
      setError(t('repoAudit.errRepoUrlRequired'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/repo-audits`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          projectId: selectedProjectId,
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || 'main',
          auditScope,
          token: token.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memulai audit repository.');
      }
      router.push(`/repo-audit/${data.id}`);
    } catch (err: any) {
      setError(err?.message || 'Gagal memulai audit repository.');
      setSubmitting(false);
    }
  };

  const handleDeleteAudit = async (id: string) => {
    const res = await fetch(`${API_BASE}/repo-audits/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      setAudits((prev) => prev.filter((a) => a.id !== id));
    }
  };

  const visibleAudits = useMemo(
    () => (filterProjectId ? audits.filter((a) => a.projectId === filterProjectId) : audits),
    [audits, filterProjectId]
  );

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-gremlin-500" />
            {t('repoAudit.title')}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            {t('repoAudit.subtitle')}
          </p>
        </div>
      </div>

      {/* Main Audit Form Card */}
      <div className="rounded-xl border border-surface-border bg-surface-card p-5 sm:p-6 space-y-5">
        {error && (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        {/* Step 1: Mandatory Searchable Project Picker + Inline + New Project */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-foreground">
              1. {t('repoAudit.selectProjectLabel')} <span className="text-gremlin-500">*</span>
            </label>
            <button
              type="button"
              onClick={() => setShowNewProject((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-gremlin-400 hover:text-gremlin-300"
            >
              {showNewProject ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showNewProject ? t('common.cancel') : t('repoAudit.newProjectBtn')}
            </button>
          </div>

          <SearchableSelect
            options={projectOptions}
            value={selectedProjectId}
            onChange={setSelectedProjectId}
            placeholder={t('repoAudit.selectProjectPlaceholder')}
            searchPlaceholder={t('repoAudit.searchProject')}
            emptyText={t('repoAudit.noProjectFound')}
            createNewLabel={t('repoAudit.newProjectBtn')}
            onCreateNew={() => setShowNewProject(true)}
          />

          {/* Inline + New Project Form */}
          {showNewProject && (
            <form
              onSubmit={handleCreateProject}
              className="mt-3 rounded-lg border border-gremlin-500/30 bg-background p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gremlin-400 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" />
                  {t('repoAudit.newProjectTitle')}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] text-muted-foreground">
                    {t('repoAudit.projectName')} *
                  </label>
                  <input
                    type="text"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="Contoh: ProTask Backend"
                    className="w-full rounded-md border border-surface-border bg-surface-card px-3 py-1.5 text-xs text-foreground focus:border-gremlin-500/60 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] text-muted-foreground">Base URL</label>
                  <input
                    type="text"
                    value={newProjUrl}
                    onChange={(e) => setNewProjUrl(e.target.value)}
                    placeholder="https://app.local"
                    className="w-full rounded-md border border-surface-border bg-surface-card px-3 py-1.5 font-mono text-xs text-foreground focus:border-gremlin-500/60 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewProject(false)}
                  className="rounded-md border border-surface-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creatingProj}
                  className="inline-flex items-center gap-1.5 rounded-md bg-gremlin-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gremlin-500 disabled:opacity-50"
                >
                  {creatingProj && <Loader2 className="w-3 h-3 animate-spin" />}
                  {t('repoAudit.saveProject')}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Step 2: Repo URL, Searchable Branch, Searchable Scope, Optional Token */}
        <form onSubmit={handleStartAudit} className="space-y-4 pt-2 border-t border-surface-border">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-foreground">
              2. {t('repoAudit.repoUrlLabel')} <span className="text-gremlin-500">*</span>
            </label>
            <input
              type="text"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/username/repo.git atau /path/ke/repo-lokal"
              className="w-full rounded-md border border-surface-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-gremlin-500/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-muted-foreground">Branch</label>
              <SearchableSelect
                options={branchOptions}
                value={branch}
                onChange={setBranch}
                allowCustomValue
                searchPlaceholder={t('repoAudit.searchBranch')}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-muted-foreground">
                {t('repoAudit.auditScopeLabel')}
              </label>
              <SearchableSelect
                options={scopeOptions}
                value={auditScope}
                onChange={setAuditScope}
                searchPlaceholder={t('repoAudit.searchScope')}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-muted-foreground">
              {t('repoAudit.tokenLabel')}
            </label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="ghp_... / glpat-... (opsional, tidak disimpan di database)"
              className="w-full rounded-md border border-surface-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-gremlin-500/60 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-gremlin-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gremlin-500 disabled:opacity-50 transition"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t('repoAudit.submitting')}
              </>
            ) : (
              <>
                <FolderGit2 className="w-4 h-4" />
                {t('repoAudit.submitBtn')}
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>

      {/* Audit History */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">{t('repoAudit.historyTitle')}</h2>
          <div className="w-full sm:w-64">
            <SearchableSelect
              options={filterProjectOptions}
              value={filterProjectId}
              onChange={setFilterProjectId}
              placeholder={t('repoAudit.filterProject')}
              searchPlaceholder={t('repoAudit.searchProject')}
            />
          </div>
        </div>

        {loadingAudits ? (
          <div className="rounded-xl border border-surface-border bg-surface-card p-8 text-center text-xs text-muted-foreground">
            {t('common.loading')}
          </div>
        ) : visibleAudits.length === 0 ? (
          <div className="rounded-xl border border-surface-border bg-surface-card p-8 text-center text-xs text-muted-foreground">
            {t('repoAudit.emptyHistory')}
          </div>
        ) : (
          <div className="space-y-2">
            {visibleAudits.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-card px-4 py-3 hover:border-gremlin-500/30 transition"
              >
                <Link href={`/repo-audit/${item.id}`} className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">{item.projectName}</span>
                    <span className="rounded border border-surface-border bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {item.branch}
                    </span>
                    {item.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" /> Score {item.securityScore}/100
                      </span>
                    ) : item.status === 'failed' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 border border-red-500/25 px-2 py-0.5 text-[10px] font-semibold text-red-400">
                        <XCircle className="w-3 h-3" /> Failed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-gremlin-500/10 border border-gremlin-500/25 px-2 py-0.5 text-[10px] font-semibold text-gremlin-400">
                        <Clock className="w-3 h-3 animate-spin" /> Scanning...
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground truncate">
                    {item.repoUrl}
                  </div>
                </Link>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {item.findings?.length || 0} findings • {item.filesScanned} files
                  </span>
                  <Link
                    href={`/repo-audit/${item.id}`}
                    className="rounded-md border border-surface-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground hover:bg-surface-hover"
                  >
                    Detail
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDeleteAudit(item.id)}
                    className="rounded-md p-1.5 text-muted-foreground hover:text-red-400 hover:bg-red-500/10"
                    title={t('common.delete')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

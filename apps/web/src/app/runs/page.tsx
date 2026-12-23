'use client';

import type { Run } from '@gremlin/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { clearAllRuns, deleteRun, listRuns } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { ArrowUpRight, CheckCircle2, Clock, Play, RefreshCw, Trash2, XCircle } from 'lucide-react';

export default function RunsHistoryPage() {
  const { lang, t } = useI18n();
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const fetchRuns = async () => {
    try {
      setLoading(true);
      const data = await listRuns();
      setRuns(data);
    } catch (err) {
      console.error('Failed fetching runs:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm(`Delete test run #${id.slice(0, 8)} and all associated artifacts?`)) return;

    try {
      setDeletingId(id);
      await deleteRun(id);
      setRuns((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      console.error('Failed to delete run:', err);
      alert('Failed to delete run.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    if (!confirm('Are you sure you want to delete ALL test runs history and artifacts? This cannot be undone.')) return;

    try {
      setClearing(true);
      await clearAllRuns();
      setRuns([]);
    } catch (err) {
      console.error('Failed to clear runs:', err);
      alert('Failed to clear runs history.');
    } finally {
      setClearing(false);
    }
  };

  useEffect(() => {
    fetchRuns();
    const interval = setInterval(fetchRuns, 5000);
    return () => clearInterval(interval);
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'running':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-gremlin-500/10 text-gremlin-400 border border-gremlin-500/25">
            <span className="w-2 h-2 rounded-full bg-gremlin-500 animate-ping" />
            RUNNING
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
            <CheckCircle2 className="w-3.5 h-3.5" />
            COMPLETED
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/25">
            <XCircle className="w-3.5 h-3.5" />
            FAILED
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-neutral-800 text-neutral-300">
            <Clock className="w-3.5 h-3.5" />
            {status.toUpperCase()}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('runs.title')}</h1>
          <p className="text-xs text-muted-foreground mt-1">
            {t('runs.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {runs.length > 0 && (
            <button
              onClick={handleClearAll}
              disabled={clearing}
              className="px-3 py-2 rounded-lg bg-gremlin-950/40 border border-gremlin-900/60 hover:bg-gremlin-900/60 text-gremlin-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{clearing ? (lang === 'en' ? 'Clearing...' : 'Menghapus...') : (lang === 'en' ? 'Clear All' : 'Hapus Semua')}</span>
            </button>
          )}
          <button
            onClick={fetchRuns}
            className="px-3 py-2 rounded-lg bg-card border border-border hover:bg-secondary text-muted-foreground hover:text-foreground text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> {t('common.refresh')}
          </button>
        </div>
      </div>

      {runs.length === 0 && !loading ? (
        <div className="p-12 text-center bg-card border border-border rounded-2xl">
          <img src="/gremlin-logo.jpg" alt="Gremlin" className="w-12 h-12 rounded-xl object-cover border border-surface-border mx-auto" />
          <h3 className="mt-4 font-semibold text-foreground">{t('runs.empty')}</h3>
          <p className="text-xs text-muted-foreground mt-1 mb-6">
            {lang === 'en' ? 'Launch your first autonomous session to hunt bugs.' : 'Mulai sesi pengujian pertamamu sekarang.'}
          </p>
          <Link
            href="/"
            className="px-4 py-2 rounded-lg bg-gremlin-600 hover:bg-gremlin-500 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
          >
            <Play className="w-3.5 h-3.5 fill-white" /> {t('runs.newTest')}
          </Link>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-lg">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-neutral-300">
              <thead className="bg-neutral-900/80 text-muted-foreground uppercase tracking-wider font-semibold border-b border-border">
                <tr>
                  <th className="px-6 py-3.5">Run ID & Status</th>
                  <th className="px-6 py-3.5">Target Application</th>
                  <th className="px-6 py-3.5">Persona</th>
                  <th className="px-6 py-3.5">Steps</th>
                  <th className="px-6 py-3.5">Signals Found</th>
                  <th className="px-6 py-3.5">Date</th>
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {runs.map((run) => (
                  <tr key={run.id} className="hover:bg-neutral-900/50 transition">
                    <td className="px-6 py-4 font-mono font-medium">
                      <div className="flex items-center gap-2">
                        {getStatusBadge(run.status)}
                      </div>
                      <div className="text-[10px] text-neutral-500 mt-1 truncate max-w-[140px]">
                        {run.id}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="font-mono text-gremlin-400 truncate max-w-xs">{run.url}</div>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                            run.mode === 'manual'
                              ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
                              : 'border-gremlin-500/30 bg-gremlin-500/10 text-gremlin-300'
                          }`}
                        >
                          {run.mode === 'manual' ? 'manual' : 'auto'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="capitalize font-medium text-neutral-200 bg-neutral-800 px-2.5 py-1 rounded-md border border-neutral-700">
                        {run.personaId}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-mono font-bold text-neutral-200">
                      {run.currentStep} / {run.maxSteps}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`font-mono font-bold ${
                          run.totalSignals > 0 ? 'text-gremlin-400' : 'text-neutral-500'
                        }`}
                      >
                        {run.totalSignals} signals
                      </span>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground" suppressHydrationWarning>
                      {new Date(run.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <Link
                          href={`/runs/${run.id}`}
                          className="inline-flex items-center gap-1 text-gremlin-400 hover:text-gremlin-300 font-semibold"
                        >
                          Inspect <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          onClick={(e) => handleDelete(run.id, e)}
                          disabled={deletingId === run.id}
                          className="p-1 rounded-md text-neutral-500 hover:text-gremlin-400 hover:bg-gremlin-950/40 transition cursor-pointer disabled:opacity-40"
                          title="Delete run & artifacts"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Bug,
  Plus,
  Search,
  Filter,
  ChevronRight,
  AlertTriangle,
  Clock,
  Loader2,
} from 'lucide-react';
import {
  listScopeBugs,
  createScopeBug,
  updateScopeBug,
  transitionBug,
  type ScopeBug,
} from '../../lib/scopeApi';

export default function BugTrackerPage() {
  const [bugs, setBugs] = useState<ScopeBug[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newModule, setNewModule] = useState('');
  const [newSeverity, setNewSeverity] = useState('Minor');
  const [newPriority, setNewPriority] = useState('P3');
  const [adding, setAdding] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const data = await listScopeBugs({
        status: filterStatus !== 'all' ? filterStatus : undefined,
        search: searchQuery || undefined,
      });
      setBugs(data);
      if (data.length > 0 && !selectedId) {
        setSelectedId(data[0].id);
      }
    } catch {
      // keep existing
    } finally {
      setLoading(false);
    }
  }, [filterStatus, searchQuery, selectedId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const selectedBug = bugs.find(b => b.id === selectedId) || null;

  const handleAdd = async () => {
    if (!newTitle.trim()) return;
    setAdding(true);
    try {
      const created = await createScopeBug({
        title: newTitle,
        module: newModule,
        severity: newSeverity,
        priority: newPriority,
      });
      setBugs(prev => [created, ...prev]);
      setSelectedId(created.id);
      setNewTitle('');
      setNewModule('');
      setNewSeverity('Minor');
      setNewPriority('P3');
      setShowAddForm(false);
    } catch {
      // show error
    } finally {
      setAdding(false);
    }
  };

  const [transitioning, setTransitioning] = useState(false);

  const handleLifecycle = async (bug: ScopeBug, action: string, extra?: Record<string, any>) => {
    setTransitioning(true);
    try {
      const updated = await transitionBug(bug.id, action as any, extra);
      setBugs(prev => prev.map(b => b.id === bug.id ? updated : b));
    } catch (err: any) {
      alert(err.message || 'Transition failed');
    } finally {
      setTransitioning(false);
    }
  };

  const severityChip = (sev: string) => {
    const cls = sev === 'Critical' ? 'chip-critical' : sev === 'Major' ? 'chip-major' : sev === 'Minor' ? 'chip-minor' : 'chip-trivial';
    return <span className={`chip ${cls}`}>{sev}</span>;
  };

  const priorityChip = (pri: string) => {
    const cls = pri === 'P1' ? 'chip-fail' : pri === 'P2' ? 'chip-major' : pri === 'P3' ? 'chip-warn' : 'chip-muted';
    return <span className={`chip ${cls}`}>{pri}</span>;
  };

  const statusChip = (status: string) => {
    const cls =
      status === 'Open' ? 'chip-fail' :
      status === 'In Progress' ? 'chip-info' :
      status === 'Fixed' ? 'chip-pass' :
      status === 'Verified' ? 'chip-pass' :
      status === 'Closed' ? 'chip-muted' :
      'chip-warn';
    return <span className={`chip ${cls}`}>{status}</span>;
  };

  return (
    <div className="flex flex-col gap-4 p-6 h-[calc(100vh-56px)]">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Bug className="w-5 h-5 text-gremlin-400" />
            Bug Tracker — 25 Field (SOP §8.2)
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Pelacakan bug lengkap dengan severity, priority, lifecycle status, aging, dan retest tracking.
          </p>
        </div>
        <button
          onClick={() => setShowAddForm(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gremlin-600 text-white text-xs font-semibold hover:bg-gremlin-500 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Log Bug Baru
        </button>
      </div>

      {/* Add Form */}
      {showAddForm && (
        <div className="stat-card !p-4">
          <h3 className="text-xs font-bold text-white mb-3">Log Bug Baru</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              placeholder="Judul Bug *"
              className="md:col-span-2 bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600"
            />
            <input
              type="text"
              value={newModule}
              onChange={e => setNewModule(e.target.value)}
              placeholder="Modul"
              className="bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600"
            />
            <div className="flex gap-2">
              <select
                value={newSeverity}
                onChange={e => setNewSeverity(e.target.value)}
                className="flex-1 bg-surface-dim border border-surface-border rounded-lg px-2 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600"
              >
                <option value="Critical">Critical</option>
                <option value="Major">Major</option>
                <option value="Minor">Minor</option>
                <option value="Trivial">Trivial</option>
              </select>
              <select
                value={newPriority}
                onChange={e => setNewPriority(e.target.value)}
                className="flex-1 bg-surface-dim border border-surface-border rounded-lg px-2 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600"
              >
                <option value="P1">P1</option>
                <option value="P2">P2</option>
                <option value="P3">P3</option>
                <option value="P4">P4</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <button
              onClick={handleAdd}
              disabled={adding || !newTitle.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gremlin-600 text-white text-xs font-semibold hover:bg-gremlin-500 transition disabled:opacity-50"
            >
              {adding ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />} Simpan
            </button>
            <button
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 rounded-lg bg-surface-raised border border-surface-border text-neutral-400 text-xs hover:text-white transition"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Cari ID, judul, modul..."
            className="w-full bg-surface-dim border border-surface-border rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600 transition"
          />
        </div>
        <div className="flex items-center gap-1 flex-wrap">
          <Filter className="w-3.5 h-3.5 text-neutral-500" />
          {['all', 'Open', 'In Progress', 'Fixed', 'Verified', 'Closed'].map(s => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                filterStatus === s
                  ? 'bg-gremlin-500/10 text-gremlin-400 border border-gremlin-500/20'
                  : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
              }`}
            >
              {s === 'all' ? 'All' : s}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
        {/* Master Table */}
        <div className="lg:col-span-7 overflow-auto stat-card !p-0">
          {loading ? (
            <div className="p-8 text-center text-neutral-500 text-xs flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Memuat bugs...
            </div>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Title</th>
                  <th>Severity</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Aging</th>
                </tr>
              </thead>
              <tbody>
                {bugs.map(bug => (
                  <tr
                    key={bug.id}
                    className={`cursor-pointer ${selectedId === bug.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(bug.id)}
                  >
                    <td className="font-mono text-gremlin-400 font-semibold whitespace-nowrap">{bug.id}</td>
                    <td className="text-white max-w-[280px]">
                      <span className="line-clamp-2">{bug.title}</span>
                    </td>
                    <td>{severityChip(bug.severity)}</td>
                    <td>{priorityChip(bug.priority)}</td>
                    <td>{statusChip(bug.status)}</td>
                    <td>
                      <span className={`font-mono text-xs font-bold ${bug.agingDays > 2 ? 'text-gremlin-400' : 'text-neutral-400'}`}>
                        {bug.agingDays > 0 ? `${bug.agingDays}d` : '—'}
                      </span>
                    </td>
                  </tr>
                ))}
                {bugs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center text-neutral-500 py-8">
                      {loading ? 'Memuat...' : 'Tidak ada bug. Klik "Log Bug Baru" untuk mulai.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Detail Panel */}
        <div className="lg:col-span-5 overflow-auto">
          {selectedBug ? (
            <div className="detail-panel">
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-gremlin-400 text-sm">{selectedBug.id}</span>
                  {severityChip(selectedBug.severity)}
                  {priorityChip(selectedBug.priority)}
                  {statusChip(selectedBug.status)}
                </div>
                {selectedBug.agingDays > 0 && (
                  <span className="chip chip-warn flex items-center gap-1 shrink-0">
                    <Clock className="w-3 h-3" /> {selectedBug.agingDays}d aging
                  </span>
                )}
              </div>

              <h3 className="text-sm font-bold text-white">{selectedBug.title}</h3>

              {/* Basic Info (SOP §11.1 25-field) */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row"><span className="dlabel">#3 Modul / Fitur</span><span className="dval">{selectedBug.module}</span></div>
                <div className="detail-row"><span className="dlabel">#4 Bug Type</span><span className="dval">
                  <span className="chip chip-info">{selectedBug.bugType || 'Functional'}</span>
                </span></div>
                <div className="detail-row"><span className="dlabel">#11 Environment</span><span className="dval font-mono">{selectedBug.environment}</span></div>
                <div className="detail-row"><span className="dlabel">#12 Device / Browser</span><span className="dval">{selectedBug.browser}</span></div>
                <div className="detail-row"><span className="dlabel">#15 Reported By</span><span className="dval">{selectedBug.reportedBy}</span></div>
                <div className="detail-row"><span className="dlabel">#2 Tanggal Ditemukan</span><span className="dval font-mono">{selectedBug.reportedDate}</span></div>
                <div className="detail-row"><span className="dlabel">#16 Assigned To</span><span className="dval font-semibold text-white">{selectedBug.assignedTo}</span></div>
              </div>

              {/* Reproduction */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row"><span className="dlabel">Steps to Repro</span><span className="dval font-mono text-[11px]">{selectedBug.stepsToReproduce}</span></div>
                <div className="detail-row"><span className="dlabel">Expected</span><span className="dval">{selectedBug.expectedBehavior}</span></div>
                <div className="detail-row"><span className="dlabel">Actual</span><span className="dval text-gremlin-400">{selectedBug.actualBehavior}</span></div>
                <div className="detail-row"><span className="dlabel">Evidence</span><span className="dval font-mono text-blue-400">{selectedBug.evidence}</span></div>
                <div className="detail-row"><span className="dlabel">Related TC</span><span className="dval font-mono text-gremlin-400">{selectedBug.relatedTestCase}</span></div>
              </div>

              {/* Fix, Retest & Build Version */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row"><span className="dlabel">#19 Catatan Dev</span><span className="dval">{selectedBug.rootCause}</span></div>
                <div className="detail-row"><span className="dlabel">Fix Description</span><span className="dval">{selectedBug.fixDescription}</span></div>
                <div className="detail-row"><span className="dlabel">#18 Tanggal Fix</span><span className="dval font-mono">{selectedBug.fixedDate}</span></div>
                <div className="detail-row"><span className="dlabel">#22 Hasil Retest</span><span className="dval">
                  {selectedBug.retestResult && selectedBug.retestResult !== '—' ? (
                    <span className={`chip ${selectedBug.retestResult === 'Pass' ? 'chip-pass' : 'chip-fail'}`}>{selectedBug.retestResult}</span>
                  ) : '—'}
                </span></div>
                <div className="detail-row"><span className="dlabel">#20 Tanggal Retest</span><span className="dval font-mono">{selectedBug.retestDate}</span></div>
                <div className="detail-row"><span className="dlabel">#21 Retest By</span><span className="dval">{selectedBug.retestBy}</span></div>
                <div className="detail-row"><span className="dlabel">#24 Build Ditemukan</span><span className="dval font-mono">{selectedBug.buildVersionFound}</span></div>
                <div className="detail-row"><span className="dlabel">#25 Build Fix</span><span className="dval font-mono">{selectedBug.buildVersionFix}</span></div>
              </div>

              {/* Triage Classification */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row"><span className="dlabel">Triage Category</span><span className="dval">
                  {selectedBug.triageCategory ? (
                    <span className={`chip ${selectedBug.triageCategory === 'Application Defect' ? 'chip-fail' : selectedBug.triageCategory === 'Script Defect' ? 'chip-warn' : 'chip-info'}`}>
                      {selectedBug.triageCategory}
                    </span>
                  ) : <span className="text-neutral-500">Not triaged</span>}
                </span></div>
              </div>

              {/* Tags & Notes */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row">
                  <span className="dlabel">Tags</span>
                  <span className="dval flex flex-wrap gap-1">
                    {selectedBug.tags.map(tag => (
                      <span key={tag} className="chip chip-muted">{tag}</span>
                    ))}
                  </span>
                </div>
                <div className="detail-row"><span className="dlabel">Notes</span><span className="dval text-neutral-300">{selectedBug.notes}</span></div>
              </div>

              {/* Bug Lifecycle Actions */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="text-[10px] font-semibold text-neutral-500 uppercase">
                  Lifecycle: Open → In Progress → Fixed → Verified → Closed
                </div>
                <div className="flex gap-2 flex-wrap">
                  {selectedBug.status === 'Open' && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleLifecycle(selectedBug, 'start')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold hover:bg-blue-500/20 transition disabled:opacity-50"
                    >
                      Assign & Start
                    </button>
                  )}
                  {(selectedBug.status === 'Open' || selectedBug.status === 'In Progress') && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleLifecycle(selectedBug, 'fix')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition disabled:opacity-50"
                    >
                      Mark as Fixed
                    </button>
                  )}
                  {selectedBug.status === 'Fixed' && (
                    <>
                      <button
                        disabled={transitioning}
                        onClick={() => handleLifecycle(selectedBug, 'verify')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition disabled:opacity-50"
                      >
                        Verify (Retest Pass)
                      </button>
                      <button
                        disabled={transitioning}
                        onClick={() => handleLifecycle(selectedBug, 'reject_fix')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold hover:bg-rose-500/20 transition disabled:opacity-50"
                      >
                        Reject Fix (Retest Fail)
                      </button>
                    </>
                  )}
                  {(selectedBug.status === 'Verified' || selectedBug.status === 'Fixed') && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleLifecycle(selectedBug, 'close')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-500/10 border border-neutral-500/20 text-neutral-300 text-xs font-semibold hover:bg-neutral-500/20 transition disabled:opacity-50"
                    >
                      Close Bug
                    </button>
                  )}
                  {(selectedBug.status === 'Verified' || selectedBug.status === 'Closed') && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleLifecycle(selectedBug, 'reopen')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold hover:bg-amber-500/20 transition disabled:opacity-50"
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="detail-panel items-center justify-center text-center py-12">
              <ChevronRight className="w-8 h-8 text-neutral-700" />
              <p className="text-xs text-neutral-500 mt-2">Pilih bug dari tabel untuk melihat detail 25 field.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

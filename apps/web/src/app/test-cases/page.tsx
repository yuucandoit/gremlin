'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  CheckSquare,
  Filter,
  Plus,
  Search,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import {
  listScopeTestCases,
  createScopeTestCase,
  updateScopeTestCase,
  deleteScopeTestCase,
  transitionTestCase,
  type ScopeTestCase,
} from '../../lib/scopeApi';

export default function TestCasesPage() {
  const [testCases, setTestCases] = useState<ScopeTestCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newScenario, setNewScenario] = useState('');
  const [newModule, setNewModule] = useState('');
  const [newPriority, setNewPriority] = useState('Medium');
  const [adding, setAdding] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const data = await listScopeTestCases({
        status: filterStatus !== 'all' ? filterStatus : undefined,
        search: searchQuery || undefined,
      });
      setTestCases(data);
      if (data.length > 0 && !selectedId) {
        setSelectedId(data[0].id);
      }
    } catch {
      // keep existing data
    } finally {
      setLoading(false);
    }
  }, [filterStatus, searchQuery, selectedId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const selectedTC = testCases.find(tc => tc.id === selectedId) || null;

  const handleAdd = async () => {
    if (!newScenario.trim()) return;
    setAdding(true);
    try {
      const created = await createScopeTestCase({
        scenario: newScenario,
        module: newModule,
        priority: newPriority,
      });
      setTestCases(prev => [created, ...prev]);
      setSelectedId(created.id);
      setNewScenario('');
      setNewModule('');
      setNewPriority('Medium');
      setShowAddForm(false);
    } catch {
      // show error
    } finally {
      setAdding(false);
    }
  };

  const [transitioning, setTransitioning] = useState(false);

  const handleTransition = async (tc: ScopeTestCase, action: string) => {
    setTransitioning(true);
    try {
      const updated = await transitionTestCase(tc.id, action as any);
      setTestCases(prev => prev.map(t => t.id === tc.id ? updated : t));
    } catch (err: any) {
      alert(err.message || 'Transition failed');
    } finally {
      setTransitioning(false);
    }
  };

  const statusIcon = (status: string) => {
    switch (status) {
      case 'Pass': return <CheckCircle2 className="w-3 h-3" />;
      case 'Fail': return <XCircle className="w-3 h-3" />;
      case 'Blocked': return <AlertTriangle className="w-3 h-3" />;
      default: return <Clock className="w-3 h-3" />;
    }
  };

  const statusChip = (status: string) => {
    const cls = status === 'Pass' ? 'chip-pass' : status === 'Fail' ? 'chip-fail' : status === 'Blocked' ? 'chip-warn' : 'chip-muted';
    return <span className={`chip ${cls}`}>{statusIcon(status)} {status}</span>;
  };

  const approvalChip = (approval: string) => {
    const cls = approval === 'Approved' ? 'chip-pass' : approval === 'Review' ? 'chip-info' : 'chip-warn';
    return <span className={`chip ${cls}`}>{approval}</span>;
  };

  return (
    <div className="flex flex-col gap-4 p-6 h-[calc(100vh-56px)]">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-gremlin-400" />
            Test Cases — 21 Field (SOP §8.1)
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Master-detail view dengan semua 21 field standar SOP. Klik test case untuk melihat detail lengkap.
          </p>
        </div>
        <button
          onClick={() => setShowAddForm(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gremlin-600 text-white text-xs font-semibold hover:bg-gremlin-500 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Tambah Test Case
        </button>
      </div>

      {/* Add Form */}
      {showAddForm && (
        <div className="stat-card !p-4">
          <h3 className="text-xs font-bold text-white mb-3">Test Case Baru</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={newScenario}
              onChange={e => setNewScenario(e.target.value)}
              placeholder="Skenario / Judul *"
              className="bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600"
            />
            <input
              type="text"
              value={newModule}
              onChange={e => setNewModule(e.target.value)}
              placeholder="Modul / Fitur"
              className="bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600"
            />
            <select
              value={newPriority}
              onChange={e => setNewPriority(e.target.value)}
              className="bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600"
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
          <div className="flex gap-2 mt-3">
            <button
              onClick={handleAdd}
              disabled={adding || !newScenario.trim()}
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
            placeholder="Cari ID, skenario, modul..."
            className="w-full bg-surface-dim border border-surface-border rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-gremlin-600 transition"
          />
        </div>
        <div className="flex items-center gap-1">
          <Filter className="w-3.5 h-3.5 text-neutral-500" />
          {['all', 'Pass', 'Fail', 'Not Run', 'Blocked'].map(s => (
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
              <Loader2 className="w-4 h-4 animate-spin" /> Memuat test cases...
            </div>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Skenario</th>
                  <th>Modul</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Approval</th>
                </tr>
              </thead>
              <tbody>
                {testCases.map(tc => (
                  <tr
                    key={tc.id}
                    className={`cursor-pointer ${selectedId === tc.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(tc.id)}
                  >
                    <td className="font-mono text-gremlin-400 font-semibold whitespace-nowrap">{tc.id}</td>
                    <td className="text-white max-w-[300px]">
                      <span className="line-clamp-2">{tc.scenario}</span>
                    </td>
                    <td className="text-neutral-400 whitespace-nowrap">{tc.module}</td>
                    <td>
                      <span className={`chip ${tc.priority === 'High' ? 'chip-fail' : tc.priority === 'Medium' ? 'chip-warn' : 'chip-muted'}`}>
                        {tc.priority}
                      </span>
                    </td>
                    <td>{statusChip(tc.status)}</td>
                    <td>{approvalChip(tc.approval)}</td>
                  </tr>
                ))}
                {testCases.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center text-neutral-500 py-8">
                      {loading ? 'Memuat...' : 'Tidak ada test case. Klik "Tambah Test Case" untuk mulai.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Detail Panel */}
        <div className="lg:col-span-5 overflow-auto">
          {selectedTC ? (
            <div className="detail-panel">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-gremlin-400 text-sm">{selectedTC.id}</span>
                  {statusChip(selectedTC.status)}
                  {approvalChip(selectedTC.approval)}
                </div>
              </div>

              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row"><span className="dlabel">#8 Skenario</span><span className="dval text-white font-medium">{selectedTC.scenario}</span></div>
                <div className="detail-row"><span className="dlabel">#2 Modul</span><span className="dval">{selectedTC.module}</span></div>
                <div className="detail-row"><span className="dlabel">#3 Fitur</span><span className="dval">{selectedTC.feature}</span></div>
                <div className="detail-row"><span className="dlabel">#4 Ref Requirement</span><span className="dval font-mono text-gremlin-400">{selectedTC.refRequirement}</span></div>
                <div className="detail-row"><span className="dlabel">#5 Scope</span><span className="dval">{selectedTC.scopeType}</span></div>
                <div className="detail-row"><span className="dlabel">#6 Related TC</span><span className="dval font-mono">{selectedTC.relatedTestCases}</span></div>
                <div className="detail-row"><span className="dlabel">#7 Relation Type</span><span className="dval">{selectedTC.relationType}</span></div>
                <div className="detail-row"><span className="dlabel">#9 Test Type</span><span className="dval">{selectedTC.testType}</span></div>
                <div className="detail-row"><span className="dlabel">#10 Priority</span><span className="dval">{selectedTC.priority}</span></div>
              </div>

              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row"><span className="dlabel">#11 Precondition</span><span className="dval">{selectedTC.precondition}</span></div>
                <div className="detail-row"><span className="dlabel">#12 Test Data</span><span className="dval font-mono text-[11px]">{selectedTC.testData}</span></div>
                <div className="detail-row"><span className="dlabel">#13 Steps</span><span className="dval font-mono text-[11px]">{selectedTC.steps}</span></div>
                <div className="detail-row"><span className="dlabel">#14 Expected Result</span><span className="dval">{selectedTC.expectedResult}</span></div>
                <div className="detail-row"><span className="dlabel">#15 Actual Result</span><span className="dval">{selectedTC.actualResult}</span></div>
              </div>

              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="detail-row"><span className="dlabel">#17 Evidence</span><span className="dval font-mono text-blue-400">{selectedTC.evidence}</span></div>
                <div className="detail-row"><span className="dlabel">#18 Bug ID</span><span className="dval font-mono text-gremlin-400">{selectedTC.relatedBugId}</span></div>
                <div className="detail-row"><span className="dlabel">#19 Tester</span><span className="dval">{selectedTC.tester}</span></div>
                <div className="detail-row"><span className="dlabel">#20 Tanggal Test</span><span className="dval font-mono">{selectedTC.executionDate}</span></div>
                <div className="detail-row"><span className="dlabel">#21 Notes</span><span className="dval text-neutral-300">{selectedTC.notes}</span></div>
                <div className="detail-row"><span className="dlabel">Automation</span><span className="dval">
                  <span className={`chip ${selectedTC.automationStatus === 'Automated' ? 'chip-pass' : 'chip-muted'}`}>
                    {selectedTC.automationStatus}
                  </span>
                </span></div>
              </div>

              {/* Approval Actions */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="text-[10px] font-semibold text-neutral-500 uppercase">Approval Workflow</div>
                <div className="flex gap-2 flex-wrap">
                  {selectedTC.approval === 'Draft' && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleTransition(selectedTC, 'submit_review')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold hover:bg-blue-500/20 transition disabled:opacity-50"
                    >
                      Submit for Review
                    </button>
                  )}
                  {selectedTC.approval === 'Review' && (
                    <>
                      <button
                        disabled={transitioning}
                        onClick={() => handleTransition(selectedTC, 'approve')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        disabled={transitioning}
                        onClick={() => handleTransition(selectedTC, 'reject')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold hover:bg-rose-500/20 transition disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {selectedTC.approval === 'Approved' && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleTransition(selectedTC, 'revoke')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold hover:bg-amber-500/20 transition disabled:opacity-50"
                    >
                      Revoke Approval
                    </button>
                  )}
                </div>
              </div>

              {/* Execution Status Actions */}
              <div className="border-t border-surface-border pt-3 space-y-2">
                <div className="text-[10px] font-semibold text-neutral-500 uppercase">Execution Status</div>
                <div className="flex gap-2 flex-wrap">
                  {selectedTC.status !== 'Pass' && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleTransition(selectedTC, 'mark_pass')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Pass
                    </button>
                  )}
                  {selectedTC.status !== 'Fail' && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleTransition(selectedTC, 'mark_fail')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold hover:bg-rose-500/20 transition disabled:opacity-50"
                    >
                      <XCircle className="w-3 h-3" /> Fail
                    </button>
                  )}
                  {selectedTC.status !== 'Blocked' && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleTransition(selectedTC, 'mark_blocked')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold hover:bg-amber-500/20 transition disabled:opacity-50"
                    >
                      <AlertTriangle className="w-3 h-3" /> Blocked
                    </button>
                  )}
                  {selectedTC.status !== 'Not Run' && (
                    <button
                      disabled={transitioning}
                      onClick={() => handleTransition(selectedTC, 'reset')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-raised border border-surface-border text-neutral-400 text-xs font-semibold hover:text-white transition disabled:opacity-50"
                    >
                      <Clock className="w-3 h-3" /> Reset
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="detail-panel items-center justify-center text-center py-12">
              <ChevronRight className="w-8 h-8 text-neutral-700" />
              <p className="text-xs text-neutral-500 mt-2">Pilih test case dari tabel untuk melihat detail 21 field.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState, useEffect } from 'react';
import {
  Compass,
  Map,
  GitCompare,
  FileSearch,
  Plus,
  Loader2,
} from 'lucide-react';
import {
  listDiscoveryPages,
  listDiscoveryChanges,
  getDiscoverySummary,
  createDiscoveryPage,
  type DiscoveryPage,
  type DiscoveryChange,
} from '../../lib/scopeApi';

export default function DiscoveryPage() {
  const [activeTab, setActiveTab] = useState<'scope' | 'map' | 'changes'>('map');
  const [pages, setPages] = useState<DiscoveryPage[]>([]);
  const [changes, setChanges] = useState<DiscoveryChange[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPath, setNewPath] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    Promise.all([
      listDiscoveryPages(),
      listDiscoveryChanges(),
      getDiscoverySummary(),
    ])
      .then(([p, c, s]) => {
        setPages(p);
        setChanges(c);
        setSummary(s);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleAddPage = async () => {
    if (!newPath.trim()) return;
    setAdding(true);
    try {
      const created = await createDiscoveryPage({ path: newPath, label: newLabel, status: 'pending' });
      setPages(prev => [...prev, created]);
      setNewPath('');
      setNewLabel('');
      setShowAddForm(false);
    } catch {
      // show error
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto w-full">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Compass className="w-5 h-5 text-gremlin-400" />
          Discovery & Application Map
        </h1>
        <p className="text-sm text-neutral-400 mt-1">
          SOP §6–§7 — Pemetaan aplikasi target, identifikasi elemen UI, dan deteksi perubahan antar versi.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-0 border-b border-surface-border">
        <button
          onClick={() => setActiveTab('scope')}
          className={`tab-btn ${activeTab === 'scope' ? 'active' : ''}`}
        >
          <FileSearch className="w-3.5 h-3.5 inline mr-1" />
          Scope Summary
        </button>
        <button
          onClick={() => setActiveTab('map')}
          className={`tab-btn ${activeTab === 'map' ? 'active' : ''}`}
        >
          <Map className="w-3.5 h-3.5 inline mr-1" />
          Application Map
        </button>
        <button
          onClick={() => setActiveTab('changes')}
          className={`tab-btn ${activeTab === 'changes' ? 'active' : ''}`}
        >
          <GitCompare className="w-3.5 h-3.5 inline mr-1" />
          Change Detection
        </button>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-12 gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-neutral-500" />
          <span className="text-sm text-neutral-500">Memuat data discovery...</span>
        </div>
      )}

      {/* Tab: Scope Summary */}
      {!loading && activeTab === 'scope' && (
        <div className="space-y-4">
          <div className="stat-card !p-5">
            <h3 className="text-sm font-bold text-white mb-3">Discovery Summary</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <span className="text-[10px] text-neutral-500 uppercase font-semibold block">Pages Found</span>
                <span className="text-xl font-bold text-white">{summary?.totalPages || pages.length}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-500 uppercase font-semibold block">Total Elements</span>
                <span className="text-xl font-bold text-white">{summary?.totalElements || pages.reduce((a: number, p: DiscoveryPage) => a + p.elements, 0)}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-500 uppercase font-semibold block">Forms Detected</span>
                <span className="text-xl font-bold text-white">{summary?.totalForms || pages.reduce((a: number, p: DiscoveryPage) => a + p.forms, 0)}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-500 uppercase font-semibold block">Links Crawled</span>
                <span className="text-xl font-bold text-white">{summary?.totalLinks || pages.reduce((a: number, p: DiscoveryPage) => a + p.links, 0)}</span>
              </div>
            </div>
          </div>

          <div className="stat-card !p-5">
            <h3 className="text-sm font-bold text-white mb-2">In-Scope Modules</h3>
            <div className="flex flex-wrap gap-2">
              {pages.filter(p => p.status === 'mapped').map(p => (
                <span key={p.id} className="chip chip-pass">{p.label || p.path}</span>
              ))}
              {pages.filter(p => p.status === 'mapped').length === 0 && (
                <span className="text-xs text-neutral-500">Belum ada halaman yang di-mapped.</span>
              )}
            </div>
          </div>

          <div className="stat-card !p-5">
            <h3 className="text-sm font-bold text-white mb-2">Excluded / Out-of-Scope</h3>
            <div className="flex flex-wrap gap-2">
              {pages.filter(p => p.status === 'excluded').map(p => (
                <span key={p.id} className="chip chip-muted">{p.label || p.path}</span>
              ))}
              {pages.filter(p => p.status === 'pending').map(p => (
                <span key={p.id} className="chip chip-warn">{(p.label || p.path)} (pending)</span>
              ))}
              {pages.filter(p => p.status === 'excluded' || p.status === 'pending').length === 0 && (
                <span className="text-xs text-neutral-500">Tidak ada modul yang dikecualikan.</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Application Map */}
      {!loading && activeTab === 'map' && (
        <div className="space-y-4">
          {/* Add page form */}
          <div className="flex items-center gap-2">
            {showAddForm ? (
              <div className="stat-card !p-3 flex-1">
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={newPath}
                    onChange={e => setNewPath(e.target.value)}
                    placeholder="/path/to/page"
                    className="bg-surface-dim border border-surface-border rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-gremlin-600 flex-1"
                  />
                  <input
                    type="text"
                    value={newLabel}
                    onChange={e => setNewLabel(e.target.value)}
                    placeholder="Label"
                    className="bg-surface-dim border border-surface-border rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-gremlin-600 flex-1"
                  />
                  <button
                    onClick={handleAddPage}
                    disabled={adding || !newPath.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gremlin-600 text-white text-xs font-semibold hover:bg-gremlin-500 transition disabled:opacity-50"
                  >
                    {adding ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />} Add
                  </button>
                  <button
                    onClick={() => setShowAddForm(false)}
                    className="px-2 py-1.5 text-neutral-400 text-xs hover:text-white"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowAddForm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-raised border border-surface-border text-white text-xs font-semibold hover:bg-surface-hover transition"
              >
                <Plus className="w-3 h-3" /> Add Page
              </button>
            )}
          </div>

          <div className="stat-card !p-0 overflow-hidden">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Route / Path</th>
                  <th>Label</th>
                  <th>Elements</th>
                  <th>Forms</th>
                  <th>Links</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => (
                  <tr key={page.id}>
                    <td className="font-mono text-gremlin-400">{page.path}</td>
                    <td className="text-white font-medium">{page.label}</td>
                    <td className="font-mono text-neutral-300">{page.elements}</td>
                    <td className="font-mono text-neutral-300">{page.forms}</td>
                    <td className="font-mono text-neutral-300">{page.links}</td>
                    <td>
                      <span className={`chip ${
                        page.status === 'mapped' ? 'chip-pass' :
                        page.status === 'pending' ? 'chip-warn' : 'chip-muted'
                      }`}>
                        {page.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {pages.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center text-neutral-500 py-8">
                      Belum ada halaman yang di-discover. Klik "Add Page" untuk memulai.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Change Detection */}
      {!loading && activeTab === 'changes' && (
        <div className="space-y-4">
          <div className="stat-card !p-4 border-blue-500/20">
            <div className="flex items-start gap-3">
              <GitCompare className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-blue-400">Change Detection</p>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Perubahan yang terdeteksi antara versi application map sebelumnya dan terkini.
                  Gunakan data ini untuk menentukan regression test yang perlu dijalankan ulang.
                </p>
              </div>
            </div>
          </div>

          {changes.length === 0 ? (
            <div className="stat-card !p-8 text-center text-neutral-500 text-xs">
              Belum ada perubahan terdeteksi. Jalankan discovery ulang untuk membandingkan.
            </div>
          ) : (
            <div className="space-y-3">
              {changes.map((change) => (
                <div key={change.id} className="stat-card !p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className={`chip mt-0.5 ${
                        change.changeType === 'added' ? 'chip-pass' :
                        change.changeType === 'modified' ? 'chip-warn' : 'chip-fail'
                      }`}>
                        {change.changeType}
                      </span>
                      <div>
                        <span className="font-mono text-sm text-gremlin-400">{change.path}</span>
                        <p className="text-xs text-neutral-400 mt-1">{change.detail}</p>
                      </div>
                    </div>
                    <span className="text-[10px] text-neutral-500 font-mono shrink-0">
                      {change.detectedAt ? change.detectedAt.split('T')[0] : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

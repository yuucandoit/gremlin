'use client';

import { useState, useEffect } from 'react';
import { Shield, Save, CheckCircle2, AlertTriangle, Upload, Loader2 } from 'lucide-react';
import { createScope, updateScope, listScopes, type ScopeData } from '../../lib/scopeApi';

interface ScopeForm {
  projectName: string;
  version: string;
  environment: string;
  tester: string;
  approver: string;
  startDate: string;
  endDate: string;
  scopeDescription: string;
  includedModules: string;
  excludedModules: string;
  forbiddenActions: string;
  accessLevel: string;
  testTypes: string[];
}

const TEST_TYPES = [
  'Functional E2E',
  'API Testing',
  'Chaos Testing',
  'Visual Regression',
  'Accessibility',
  'Performance',
  'Security',
];

const emptyForm: ScopeForm = {
  projectName: '',
  version: '',
  environment: 'staging',
  tester: '',
  approver: '',
  startDate: '',
  endDate: '',
  scopeDescription: '',
  includedModules: '',
  excludedModules: '',
  forbiddenActions: '',
  accessLevel: 'read-write',
  testTypes: ['Functional E2E'],
};

export default function ScopePage() {
  const [form, setForm] = useState<ScopeForm>(emptyForm);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load latest scope on mount
  useEffect(() => {
    listScopes()
      .then(scopes => {
        if (scopes.length > 0) {
          const latest = scopes[0];
          setScopeId(latest.id);
          setForm({
            projectName: latest.projectName,
            version: latest.version,
            environment: latest.environment,
            tester: latest.tester,
            approver: latest.approver,
            startDate: latest.startDate,
            endDate: latest.endDate,
            scopeDescription: latest.scopeDescription,
            includedModules: latest.includedModules,
            excludedModules: latest.excludedModules,
            forbiddenActions: latest.forbiddenActions,
            accessLevel: latest.accessLevel,
            testTypes: latest.testTypes,
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleChange = (field: keyof ScopeForm, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setSaved(false);
    setError(null);
  };

  const toggleTestType = (type: string) => {
    setForm(prev => ({
      ...prev,
      testTypes: prev.testTypes.includes(type)
        ? prev.testTypes.filter(t => t !== type)
        : [...prev.testTypes, type],
    }));
    setSaved(false);
  };

  const handleSave = async (status: 'draft' | 'approved' = 'draft') => {
    setSaving(true);
    setError(null);
    try {
      const payload = { ...form, status };
      if (scopeId) {
        await updateScope(scopeId, payload);
      } else {
        const created = await createScope(payload);
        setScopeId(created.id);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 p-6">
        <Loader2 className="w-5 h-5 animate-spin text-neutral-500" />
        <span className="ml-2 text-sm text-neutral-500">Memuat scope...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1000px] mx-auto w-full">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Shield className="w-5 h-5 text-gremlin-400" />
          Scope & Authorization
        </h1>
        <p className="text-sm text-neutral-400 mt-1">
          SOP §5 — Pencatatan formal scope, izin, environment, dan batas akses sebelum testing dimulai.
        </p>
      </div>

      {/* Alert Info */}
      <div className="stat-card !p-4 border-amber-500/20">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-400">Penting</p>
            <p className="text-xs text-neutral-400 mt-0.5">
              Setiap sesi pengujian harus memiliki scope dan otorisasi tertulis sebelum eksekusi dimulai.
              Tindakan di luar scope terlarang dan dapat dibatalkan otomatis.
            </p>
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="stat-card !p-4 border-rose-500/20">
          <p className="text-xs text-rose-400">{error}</p>
        </div>
      )}

      {/* Form Card */}
      <div className="stat-card !p-6">
        <h2 className="text-sm font-bold text-white mb-4">Informasi Proyek & Scope</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Project Name */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Nama Proyek / Aplikasi *</label>
            <input
              type="text"
              value={form.projectName}
              onChange={e => handleChange('projectName', e.target.value)}
              placeholder="GlitchMart E-Commerce"
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition"
            />
          </div>

          {/* Version */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Versi Aplikasi</label>
            <input
              type="text"
              value={form.version}
              onChange={e => handleChange('version', e.target.value)}
              placeholder="v2.4.1-rc3"
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-gremlin-600 transition"
            />
          </div>

          {/* Environment */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Environment Target *</label>
            <select
              value={form.environment}
              onChange={e => handleChange('environment', e.target.value)}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition"
            >
              <option value="development">Development</option>
              <option value="staging">Staging</option>
              <option value="pre-production">Pre-Production</option>
              <option value="production">Production (Read-Only)</option>
            </select>
          </div>

          {/* Access Level */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Tingkat Akses</label>
            <select
              value={form.accessLevel}
              onChange={e => handleChange('accessLevel', e.target.value)}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition"
            >
              <option value="read-only">Read Only</option>
              <option value="read-write">Read & Write (Standard)</option>
              <option value="full-access">Full Access (Admin)</option>
            </select>
          </div>

          {/* Tester */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">QA Tester / PIC *</label>
            <input
              type="text"
              value={form.tester}
              onChange={e => handleChange('tester', e.target.value)}
              placeholder="Nama QA Lead"
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition"
            />
          </div>

          {/* Approver */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Approver / Authorized By</label>
            <input
              type="text"
              value={form.approver}
              onChange={e => handleChange('approver', e.target.value)}
              placeholder="Project Manager / Tech Lead"
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition"
            />
          </div>

          {/* Start Date */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Tanggal Mulai</label>
            <input
              type="date"
              value={form.startDate}
              max={form.endDate || undefined}
              onChange={e => handleChange('startDate', e.target.value)}
              onClick={e => e.currentTarget.showPicker?.()}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white [color-scheme:dark] cursor-pointer focus:outline-none focus:border-gremlin-600 transition"
            />
          </div>
              
          {/* End Date */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Tanggal Selesai</label>
            <input
              type="date"
              value={form.endDate}
              min={form.startDate || undefined}
              onChange={e => handleChange('endDate', e.target.value)}
              onClick={e => e.currentTarget.showPicker?.()}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white [color-scheme:dark] cursor-pointer focus:outline-none focus:border-gremlin-600 transition"
            />
          </div>

          {/* Scope Description */}
          <div className="md:col-span-2">
            <label className="text-xs text-neutral-400 block mb-1">Deskripsi Scope Testing</label>
            <textarea
              value={form.scopeDescription}
              onChange={e => handleChange('scopeDescription', e.target.value)}
              placeholder="Deskripsi modul, fitur, dan alur yang akan diuji..."
              rows={3}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition resize-none"
            />
          </div>

          {/* Included Modules */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Modul Termasuk (In-Scope)</label>
            <textarea
              value={form.includedModules}
              onChange={e => handleChange('includedModules', e.target.value)}
              placeholder="Login, Checkout, Cart, Payment..."
              rows={2}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition resize-none"
            />
          </div>

          {/* Excluded Modules */}
          <div>
            <label className="text-xs text-neutral-400 block mb-1">Modul Dikecualikan (Out-of-Scope)</label>
            <textarea
              value={form.excludedModules}
              onChange={e => handleChange('excludedModules', e.target.value)}
              placeholder="Admin Panel, Billing, 3rd Party..."
              rows={2}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition resize-none"
            />
          </div>

          {/* Test Types */}
          <div className="md:col-span-2">
            <label className="text-xs text-neutral-400 block mb-2">Tipe Pengujian</label>
            <div className="flex flex-wrap gap-2">
              {TEST_TYPES.map(type => (
                <button
                  key={type}
                  onClick={() => toggleTestType(type)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    form.testTypes.includes(type)
                      ? 'border-gremlin-500/40 bg-gremlin-500/10 text-gremlin-400'
                      : 'border-surface-border bg-surface-dim text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          {/* Forbidden Actions */}
          <div className="md:col-span-2">
            <label className="text-xs text-neutral-400 block mb-1">Tindakan Terlarang</label>
            <textarea
              value={form.forbiddenActions}
              onChange={e => handleChange('forbiddenActions', e.target.value)}
              placeholder="Pembayaran nyata, hapus data produksi, ubah konfigurasi server..."
              rows={2}
              className="w-full bg-surface-dim border border-surface-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-gremlin-600 transition resize-none"
            />
          </div>

          {/* File Upload */}
          <div className="md:col-span-2">
            <label className="text-xs text-neutral-400 block mb-1">Persetujuan Tertulis</label>
            <div className="bg-surface-dim border border-dashed border-surface-border-light rounded-lg px-4 py-4 text-center text-xs text-neutral-500 cursor-pointer hover:border-gremlin-600 transition flex items-center justify-center gap-2">
              <Upload className="w-4 h-4" />
              Upload dokumen persetujuan atau drag & drop
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between mt-6 pt-4 border-t border-surface-border">
          {saved && (
            <span className="chip chip-pass text-xs flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Draft tersimpan
            </span>
          )}
          <div className="flex gap-2 ml-auto">
            <button
              onClick={() => handleSave('draft')}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-raised border border-surface-border-light text-white text-xs font-semibold hover:bg-surface-hover transition disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Simpan Draft
            </button>
            <button
              onClick={() => handleSave('approved')}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gremlin-600 text-white text-xs font-semibold hover:bg-gremlin-500 transition disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Setujui & Mulai Discovery
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import type { ViewportMode } from '@gremlin/shared';
import {
  ArrowRight,
  Bot,
  Loader2,
  Monitor,
  MousePointerClick,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { API_BASE, createManualSession } from '../lib/api';

type NewTestMode = 'ai' | 'manual';

export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<NewTestMode>('ai');
  const [url, setUrl] = useState('http://localhost:3002');
  const [prompt, setPrompt] = useState(
    'Analisa seluruh fitur utama aplikasi, uji login (jika ada), lalu buat script Playwright E2E per fitur.'
  );
  const [viewport, setViewport] = useState<ViewportMode>('desktop');

  const [startingAi, setStartingAi] = useState(false);
  const [startingManual, setStartingManual] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!url.trim()) {
      setError('Target URL wajib diisi.');
      return;
    }
    if (!prompt.trim()) {
      setError('Prompt pengujian wajib diisi.');
      return;
    }

    setStartingAi(true);
    try {
      const res = await fetch(`${API_BASE}/studio/generate-live`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          prompt: prompt.trim(),
          viewport,
        }),
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(res.ok ? rawText : `HTTP ${res.status}: ${rawText}`);
      }
      if (!res.ok || !data.genId) {
        throw new Error(data.error || `Gagal memulai analisa AI (HTTP ${res.status}).`);
      }

      router.push(`/studio/${data.genId}`);
    } catch (err: any) {
      setError(err?.message || 'Gagal memulai sesi AI Studio.');
      setStartingAi(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!url.trim()) {
      setError('Target URL wajib diisi.');
      return;
    }
    setStartingManual(true);
    try {
      const run = await createManualSession({ url: url.trim(), viewport });
      router.push(`/manual/${run.id}`);
    } catch (err: any) {
      setError(err?.message || 'Gagal memulai sesi manual.');
      setStartingManual(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-background text-foreground flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl space-y-6">
        {/* Compact Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-gremlin-500/30 bg-gremlin-500/10 px-3 py-1 text-xs text-gremlin-400">
            <span className="w-1.5 h-1.5 rounded-full bg-gremlin-500" />
            AI Analisa &amp; Generate Script • Zero-AI Replay
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            Mulai Pengujian Baru
          </h1>
          <p className="text-sm text-muted-foreground max-w-lg mx-auto">
            Pilih mode <strong className="text-foreground">AI</strong> untuk analisa otomatis &amp; generate script Playwright, atau <strong className="text-foreground">Manual</strong> untuk input aksi langkah demi langkah.
          </p>
        </div>

        {/* Main 2-Mode Card */}
        <div className="rounded-xl border border-surface-border bg-surface-card p-5 sm:p-6 space-y-5 shadow-2xl">
          {/* 2-Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-surface-border bg-background p-1">
            <button
              type="button"
              onClick={() => {
                setMode('ai');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition ${
                mode === 'ai'
                  ? 'bg-surface-raised text-foreground border border-surface-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Bot className={`w-4 h-4 ${mode === 'ai' ? 'text-gremlin-500' : ''}`} />
              AI Mode
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition ${
                mode === 'manual'
                  ? 'bg-surface-raised text-foreground border border-surface-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <MousePointerClick className={`w-4 h-4 ${mode === 'manual' ? 'text-gremlin-500' : ''}`} />
              Manual Mode
            </button>
          </div>

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          {mode === 'ai' ? (
            <form onSubmit={handleAiSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted-foreground">Target URL</label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://app.kamu.com"
                  className="w-full rounded-md border border-surface-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-gremlin-500/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Prompt Pengujian
                  </label>
                  <span className="text-[11px] text-muted-foreground">
                    Sertakan email/password di prompt jika perlu login
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Contoh: Analisa semua fitur di web ini, login pakai user@mail.com / rahasia123, lalu buat test case & script E2E untuk CRUD project."
                  className="w-full rounded-md border border-surface-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-gremlin-500/60 focus:outline-none resize-none"
                />
              </div>

              <ViewportPicker value={viewport} onChange={setViewport} />

              <button
                type="submit"
                disabled={startingAi}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-gremlin-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gremlin-500 disabled:opacity-50 transition"
              >
                {startingAi ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Membuat Task &amp; Membuka Studio...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Kirim &amp; Analisa ke Chatbot Studio
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <ViewportPicker value={viewport} onChange={setViewport} label="Pilih Platform / Viewport" />

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted-foreground">Target URL</label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://app.kamu.com"
                  className="w-full rounded-md border border-surface-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-gremlin-500/60 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={startingManual}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-gremlin-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gremlin-500 disabled:opacity-50 transition"
              >
                {startingManual ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Menyiapkan Live Chromium...
                  </>
                ) : (
                  <>
                    <MousePointerClick className="w-4 h-4" />
                    Mulai Manual Test
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function ViewportPicker({
  value,
  onChange,
  label = 'Viewport Target',
}: {
  value: ViewportMode;
  onChange: (vp: ViewportMode) => void;
  label?: string;
}) {
  const options: Array<{ id: ViewportMode; title: string; sub: string; icon: typeof Monitor }> = [
    { id: 'desktop', title: 'Desktop', sub: '1280×800', icon: Monitor },
    { id: 'tablet', title: 'Web', sub: '768×1024', icon: Tablet },
    { id: 'mobile', title: 'Mobile', sub: '390×844', icon: Smartphone },
  ];

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-muted-foreground">{label}</label>
      <div className="grid grid-cols-3 gap-2">
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
                active
                  ? 'border-gremlin-500/60 bg-gremlin-500/10 text-foreground'
                  : 'border-surface-border bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-gremlin-500' : ''}`} />
              <div className="min-w-0">
                <div className="text-xs font-medium">{opt.title}</div>
                <div className="font-mono text-[10px] text-muted-foreground">{opt.sub}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

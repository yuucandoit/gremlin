'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Crosshair,
  Globe,
  Keyboard,
  Monitor,
  MousePointerClick,
  Play,
  Smartphone,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { createManualSession } from '../../lib/api';

export default function ManualStartPage() {
  const router = useRouter();
  const [url, setUrl] = useState('http://localhost:3002');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const run = await createManualSession({ url, viewport });
      router.push(`/manual/${run.id}`);
    } catch (err: any) {
      setError(err?.message || 'Gagal memulai sesi manual.');
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6">
      {/* Hero */}
      <div className="space-y-3 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-400">
          <MousePointerClick className="h-3.5 w-3.5" />
          Manual Co-Pilot Testing
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
          Uji Langsung di <span className="text-cyan-500">Chromium Live</span>
        </h1>
        <p className="mx-auto max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Masukkan URL, lalu kendalikan Chromium secara manual. Setiap aksi dieksekusi live
          serta dicatat menjadi step yang bisa diekspor ke Playwright.
        </p>
      </div>

      {/* Steps Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        {[
          {
            icon: Globe,
            title: '1. Input URL',
            body: 'Tentukan target web app yang akan diuji secara manual.',
          },
          {
            icon: Monitor,
            title: '2. Live Screen',
            body: 'Chromium aktif tampil langsung di dalam form sesi.',
          },
          {
            icon: Crosshair,
            title: '3. Aksi Manual',
            body: 'Click, input, hover, select, scroll, navigate, dan key press.',
          },
          {
            icon: Terminal,
            title: '4. Hasil',
            body: 'Timeline step, telemetry signal, findings, dan regression spec.',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="stat-card !p-4">
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-500">
                <Icon className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.body}</p>
            </div>
          );
        })}
      </div>

      {/* Session Form */}
      <form
        onSubmit={handleSubmit}
        className="detail-panel !p-6 sm:!p-8"
      >
        <div className="mb-5 flex items-center justify-between border-b border-surface-border pb-4">
          <div>
            <h2 className="text-lg font-bold text-foreground">Mulai Sesi Manual</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Chromium akan diluncurkan dan layar live langsung siap menerima aksi Anda.
            </p>
          </div>
          <span className="text-2xl">🖱️</span>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}

        <div className="space-y-5">
          {/* URL Input */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Globe className="h-4 w-4 text-cyan-500" />
              Target Web App URL
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com atau http://localhost:3002"
              className="w-full rounded-xl border border-surface-border bg-surface-dim px-4 py-3 font-mono text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-cyan-500"
            />
            <div className="flex flex-wrap gap-3 text-xs">
              <button
                type="button"
                onClick={() => setUrl('http://localhost:3002')}
                className="font-medium text-cyan-500 underline hover:text-cyan-400"
              >
                Preset: GlitchMart Demo (Port 3002)
              </button>
              <Link href="/" className="text-muted-foreground underline hover:text-foreground">
                Kembali ke Auto Bug Hunter
              </Link>
            </div>
          </div>

          {/* Viewport Selection */}
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Monitor className="h-4 w-4 text-cyan-500" />
              Viewport Chromium
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setViewport('desktop')}
                className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                  viewport === 'desktop'
                    ? 'border-cyan-500 bg-cyan-500/10 ring-1 ring-cyan-500'
                    : 'border-surface-border bg-surface-card hover:bg-surface-hover'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Monitor className="h-5 w-5 text-cyan-500" />
                  <div>
                    <div className="text-sm font-semibold text-foreground">Desktop</div>
                    <div className="font-mono text-xs text-muted-foreground">1280 × 800</div>
                  </div>
                </div>
                {viewport === 'desktop' && <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />}
              </button>

              <button
                type="button"
                onClick={() => setViewport('mobile')}
                className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                  viewport === 'mobile'
                    ? 'border-cyan-500 bg-cyan-500/10 ring-1 ring-cyan-500'
                    : 'border-surface-border bg-surface-card hover:bg-surface-hover'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Smartphone className="h-5 w-5 text-cyan-500" />
                  <div>
                    <div className="text-sm font-semibold text-foreground">Mobile</div>
                    <div className="font-mono text-xs text-muted-foreground">390 × 844 · Touch</div>
                  </div>
                </div>
                {viewport === 'mobile' && <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />}
              </button>
            </div>
          </div>

          {/* Info Box */}
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-4 text-xs leading-relaxed text-cyan-600 dark:text-cyan-300">
            <Sparkles className="mr-1.5 inline h-3.5 w-3.5" />
            Setiap klik dan input manual akan direkam sebagai step dengan aktor <strong>Human</strong>, lengkap
            dengan screenshot dan screenshot viewer. Saat sesi diakhiri, Gremlin menyusun findings dari console
            error / HTTP 5xx dan menghasilkan file <code className="font-mono text-cyan-500">regression.spec.ts</code>.
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-6 py-4 text-base font-bold text-white shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Meluncurkan Chromium Manual...
              </>
            ) : (
              <>
                <Play className="h-5 w-5 fill-white" />
                Mulai Sesi Manual
                <ArrowRight className="ml-1 h-5 w-5" />
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <MousePointerClick className="h-3.5 w-3.5" /> Click by screen / selector
            </span>
            <span className="flex items-center gap-1">
              <Keyboard className="h-3.5 w-3.5" /> Input teks & key press
            </span>
            <span className="flex items-center gap-1">
              <Crosshair className="h-3.5 w-3.5" /> Inspect selector
            </span>
          </div>
        </div>
      </form>
    </div>
  );
}

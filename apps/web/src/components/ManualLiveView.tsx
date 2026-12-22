'use client';

import type { InspectElementResult } from '@gremlin/shared';
import { useEffect, useRef, useState } from 'react';
import {
  API_BASE,
  getArtifactUrl,
  inspectPlaygroundElement,
  performManualAction,
} from '../lib/api';
import {
  Crosshair,
  Globe,
  Lock,
  Maximize2,
  Minimize2,
  MousePointerClick,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';

interface ManualLiveViewProps {
  runId: string;
  targetUrl: string;
  currentUrl?: string;
  status: string;
  viewport?: 'desktop' | 'tablet' | 'mobile';
  latestScreenshotPath?: string | null;
  onActionDone?: () => void;
  onSelectorPicked?: (selector: string) => void;
}

function contentRectForContain(
  img: HTMLImageElement,
  viewport: 'desktop' | 'tablet' | 'mobile'
): { left: number; top: number; width: number; height: number } {
  const rect = img.getBoundingClientRect();
  const vw = viewport === 'mobile' ? 390 : viewport === 'tablet' ? 768 : 1280;
  const vh = viewport === 'mobile' ? 844 : viewport === 'tablet' ? 1024 : 800;
  const imageAspect = vw / vh;
  const elementAspect = rect.width / rect.height;

  if (elementAspect > imageAspect) {
    const width = rect.height * imageAspect;
    return { left: rect.left + (rect.width - width) / 2, top: rect.top, width, height: rect.height };
  }

  const height = rect.width / imageAspect;
  return { left: rect.left, top: rect.top + (rect.height - height) / 2, width: rect.width, height };
}

export function ManualLiveView({
  runId,
  targetUrl,
  currentUrl,
  status,
  viewport = 'desktop',
  latestScreenshotPath,
  onActionDone,
  onSelectorPicked,
}: ManualLiveViewProps) {
  const [streamError, setStreamError] = useState(false);
  const [streamKey, setStreamKey] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeTool, setActiveTool] = useState<'click' | 'inspect'>('click');
  const [inspectedElement, setInspectedElement] = useState<InspectElementResult | null>(null);
  const [localRipple, setLocalRipple] = useState<{ x: number; y: number } | null>(null);
  const [pending, setPending] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const imageRef = useRef<HTMLImageElement>(null);

  const isLive = status === 'running' || status === 'paused';
  const isReady = status === 'running';
  const displayUrl = currentUrl || targetUrl;

  const streamUrl = `${API_BASE}/runs/${runId}/stream?t=${streamKey}`;
  const fallbackUrl = latestScreenshotPath
    ? getArtifactUrl(runId, latestScreenshotPath)
    : `${API_BASE}/runs/${runId}/stream/frame?t=${streamKey}`;

  useEffect(() => {
    let timer: any;
    if (streamError && isLive) {
      timer = setTimeout(() => {
        setStreamError(false);
        setStreamKey(Date.now());
      }, 1500);
    }
    return () => clearTimeout(timer);
  }, [streamError, isLive]);

  const handleScreenClick = async (event: React.MouseEvent<HTMLImageElement>) => {
    if (!isReady || pending) return;
    const img = imageRef.current;
    if (!img) return;

    const content = contentRectForContain(img, viewport);
    const clickX = event.clientX - content.left;
    const clickY = event.clientY - content.top;

    if (clickX < 0 || clickY < 0 || clickX > content.width || clickY > content.height) return;

    const normX = Math.max(0, Math.min(1, clickX / content.width));
    const normY = Math.max(0, Math.min(1, clickY / content.height));

    if (activeTool === 'inspect') {
      setPending(true);
      try {
        const inspected = await inspectPlaygroundElement(runId, normX, normY);
        setInspectedElement(inspected);
        if (!inspected) {
          setActionNotice('Tidak ada elemen terdeteksi pada titik tersebut.');
        }
      } catch (err: any) {
        setActionNotice(err?.message || 'Gagal inspect elemen.');
      } finally {
        setPending(false);
      }
      return;
    }

    setPending(true);
    setLocalRipple({ x: clickX, y: clickY });
    setActionNotice(null);
    setTimeout(() => setLocalRipple(null), 650);

    try {
      const result = await performManualAction(runId, { type: 'click', x: normX, y: normY });
      setActionNotice(
        result.success
          ? `Step #${result.step.stepNumber} dieksekusi live.`
          : `Step #${result.step.stepNumber} gagal: ${result.error}`
      );
      onActionDone?.();
    } catch (err: any) {
      setActionNotice(err?.message || 'Gagal mengirim klik manual.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-2xl border border-border bg-neutral-950 shadow-2xl ${
        isFullscreen ? 'fixed inset-4 z-50 shadow-[0_0_60px_rgba(0,0,0,0.9)]' : 'w-full'
      }`}
    >
      {/* Browser chrome */}
      <div className="flex items-center justify-between gap-3 border-b border-border bg-neutral-900/90 px-4 py-2.5 select-none">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full border border-rose-600 bg-rose-500/80" />
            <span className="inline-block h-3 w-3 rounded-full border border-amber-600 bg-amber-500/80" />
            <span className="inline-block h-3 w-3 rounded-full border border-gremlin-600 bg-gremlin-500/80" />
          </div>
          <span className="hidden text-xs font-semibold text-neutral-200 sm:inline">
            {viewport === 'mobile' ? 'Mobile Chromium' : 'Chromium'} · Manual Session
          </span>
        </div>

        <div className="mx-auto flex max-w-lg flex-1 items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-950/80 px-3 py-1 font-mono text-xs text-neutral-300">
          {displayUrl.startsWith('https') ? (
            <Lock className="h-3 w-3 flex-shrink-0 text-gremlin-400" />
          ) : (
            <Globe className="h-3 w-3 flex-shrink-0 text-gremlin-400" />
          )}
          <span className="truncate text-[11px]">{displayUrl}</span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold font-mono ${
              isReady
                ? 'border-gremlin-500/40 bg-gremlin-500/10 text-gremlin-300'
                : status === 'queued'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-neutral-700 bg-neutral-800 text-neutral-400'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isReady ? 'animate-pulse bg-gremlin-400' : status === 'queued' ? 'bg-amber-400' : 'bg-neutral-500'
              }`}
            />
            {status === 'queued' ? 'BOOTING' : status.toUpperCase()}
          </span>

          <button
            type="button"
            onClick={() => {
              setStreamError(false);
              setStreamKey(Date.now());
            }}
            title="Refresh stream"
            className="rounded p-1 text-neutral-400 transition hover:bg-neutral-800 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            title={isFullscreen ? 'Keluar fullscreen' : 'Fullscreen'}
            className="rounded p-1 text-neutral-400 transition hover:bg-neutral-800 hover:text-white"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Active toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 bg-neutral-900/70 px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5 rounded-lg border border-neutral-800 bg-neutral-950 p-1">
          <button
            type="button"
            onClick={() => setActiveTool('click')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
              activeTool === 'click'
                ? 'bg-gremlin-500 text-neutral-950'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            Klik Layar
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('inspect')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
              activeTool === 'inspect'
                ? 'bg-cyan-500 text-neutral-950'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Inspect
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-neutral-400">
          <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
          {isReady
            ? activeTool === 'click'
              ? 'Klik langsung di layar untuk mengeksekusi step live.'
              : 'Klik elemen untuk membaca selector, lalu kirim ke form aksi.'
            : 'Menghubungkan ke Chromium Playwright...'}
        </div>
      </div>

      {/* Screen */}
      <div className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden bg-black">
        {isLive && !streamError ? (
          <img
            ref={imageRef}
            src={streamUrl}
            alt="Live Chromium manual session"
            onError={() => setStreamError(true)}
            onClick={handleScreenClick}
            className={`h-full w-full select-none object-contain ${
              isReady ? (activeTool === 'click' ? 'cursor-crosshair' : 'cursor-help') : ''
            }`}
            suppressHydrationWarning
          />
        ) : (
          <img
            ref={imageRef}
            src={fallbackUrl}
            alt="Chromium viewport"
            className="h-full w-full select-none object-contain"
            suppressHydrationWarning
          />
        )}

        {localRipple && (
          <div
            className="pointer-events-none absolute h-10 w-10 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-gremlin-400 bg-gremlin-400/30"
            style={{ left: localRipple.x, top: localRipple.y }}
          />
        )}

        {!isReady && status === 'queued' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/70 text-center backdrop-blur-sm">
            <div className="h-9 w-9 animate-spin rounded-full border-2 border-gremlin-400 border-t-transparent" />
            <p className="text-sm font-semibold text-neutral-200">Menyiapkan Chromium untuk sesi manual...</p>
            <p className="text-xs text-neutral-400">Layar live akan aktif dalam beberapa detik.</p>
          </div>
        )}

        {isReady && pending && (
          <div className="absolute right-3 top-3 flex items-center gap-2 rounded-lg border border-gremlin-500/40 bg-neutral-950/90 px-3 py-1.5 text-[11px] font-semibold text-gremlin-300 backdrop-blur">
            <div className="h-3 w-3 animate-spin rounded-full border-2 border-gremlin-400 border-t-transparent" />
            Mengeksekusi aksi live...
          </div>
        )}

        {actionNotice && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 rounded-xl border border-neutral-700/80 bg-neutral-950/90 px-4 py-2 text-xs text-neutral-200 backdrop-blur">
            {actionNotice}
          </div>
        )}
      </div>

      {/* Inspected element card */}
      {inspectedElement && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-cyan-500/30 bg-cyan-950/20 px-4 py-3 text-xs">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2">
              <Target className="h-3.5 w-3.5 text-cyan-400" />
              <code className="truncate font-mono text-sm font-bold text-cyan-300">
                {inspectedElement.selector}
              </code>
              <span className="rounded bg-neutral-800 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400">
                &lt;{inspectedElement.tagName}&gt;
              </span>
            </div>
            <p className="truncate text-[11px] text-neutral-400">
              {inspectedElement.text ? `"${inspectedElement.text}"` : 'Tanpa teks'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onSelectorPicked?.(inspectedElement.selector);
                setActionNotice(`Selector ${inspectedElement.selector} dikirim ke form aksi.`);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-cyan-500"
            >
              <Crosshair className="h-3.5 w-3.5" />
              Pakai Selector
            </button>
            <button
              type="button"
              onClick={() => setInspectedElement(null)}
              className="rounded-lg border border-neutral-700 px-2.5 py-1.5 text-xs text-neutral-400 transition hover:text-white"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

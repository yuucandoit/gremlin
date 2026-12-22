'use client';

import type { ManualActionRequest, ManualActionType, ManualActionResult } from '@gremlin/shared';
import { useEffect, useState } from 'react';
import { performManualAction } from '../lib/api';
import {
  ArrowDownUp,
  CheckCircle2,
  ChevronsUpDown,
  Clock,
  CornerDownLeft,
  Globe,
  Hand,
  Keyboard,
  MousePointerClick,
  MousePointer2,
  Play,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';

interface ManualActionPanelProps {
  runId: string;
  disabled?: boolean;
  selectedSelector?: string;
  onActionDone?: (result: ManualActionResult) => void;
}

const ACTIONS: { type: ManualActionType; label: string; icon: any }[] = [
  { type: 'click', label: 'Click', icon: MousePointerClick },
  { type: 'double_click', label: 'Double Click', icon: MousePointer2 },
  { type: 'type', label: 'Input Teks', icon: Keyboard },
  { type: 'press_key', label: 'Press Key', icon: CornerDownLeft },
  { type: 'hover', label: 'Hover', icon: Hand },
  { type: 'select', label: 'Select', icon: ChevronsUpDown },
  { type: 'scroll', label: 'Scroll', icon: ArrowDownUp },
  { type: 'navigate', label: 'Navigate', icon: Globe },
  { type: 'wait', label: 'Wait', icon: Clock },
];

export function ManualActionPanel({
  runId,
  disabled = false,
  selectedSelector,
  onActionDone,
}: ManualActionPanelProps) {
  const [actionType, setActionType] = useState<ManualActionType>('click');
  const [selector, setSelector] = useState('');
  const [text, setText] = useState('');
  const [key, setKey] = useState('Enter');
  const [value, setValue] = useState('');
  const [url, setUrl] = useState('');
  const [deltaY, setDeltaY] = useState(400);
  const [ms, setMs] = useState(1000);
  const [clearFirst, setClearFirst] = useState(true);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ManualActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedSelector) setSelector(selectedSelector);
  }, [selectedSelector]);

  const needsSelector = ['hover', 'select'].includes(actionType);
  const supportsSelector = ['click', 'double_click', 'type', 'press_key'].includes(actionType);

  const buildPayload = (): ManualActionRequest => {
    switch (actionType) {
      case 'click':
      case 'double_click':
        return { type: actionType, selector: selector.trim() || undefined };
      case 'type':
        return {
          type: 'type',
          selector: selector.trim() || undefined,
          text,
          clearFirst,
        };
      case 'press_key':
        return {
          type: 'press_key',
          selector: selector.trim() || undefined,
          key,
        };
      case 'hover':
        return { type: 'hover', selector: selector.trim() };
      case 'select':
        return { type: 'select', selector: selector.trim(), value };
      case 'scroll':
        return { type: 'scroll', deltaY };
      case 'navigate':
        return { type: 'navigate', url };
      case 'wait':
        return { type: 'wait', ms };
      default:
        return { type: actionType };
    }
  };

  const handleExecute = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setResult(null);

    if (needsSelector && !selector.trim()) {
      setError('Selector wajib diisi. Gunakan mode Inspect pada layar live untuk mengambil selector.');
      return;
    }
    if (actionType === 'type' && !text) {
      setError('Teks input tidak boleh kosong.');
      return;
    }
    if (actionType === 'navigate' && !url.trim()) {
      setError('URL tujuan wajib diisi.');
      return;
    }
    if (actionType === 'select' && !value.trim()) {
      setError('Nilai opsi wajib diisi.');
      return;
    }

    setPending(true);
    try {
      const actionResult = await performManualAction(runId, buildPayload());
      setResult(actionResult);
      if (!actionResult.success) {
        setError(actionResult.error || 'Aksi gagal dieksekusi.');
      }
      onActionDone?.(actionResult);
    } catch (err: any) {
      setError(err?.message || 'Gagal mengirim aksi manual.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-xl">
      <div className="mb-4 flex items-start justify-between gap-3 border-b border-border pb-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Sparkles className="h-4 w-4 text-gremlin-400" />
            Manual Action Composer
          </h3>
          <p className="mt-1 text-xs text-neutral-400">
            Susun satu step, lalu eksekusi langsung di Chromium. Setiap aksi otomatis dicatat sebagai langkah manual.
          </p>
        </div>
        <span className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 font-mono text-[10px] text-neutral-400">
          HUMAN INPUT
        </span>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          const isActive = actionType === action.type;
          return (
            <button
              key={action.type}
              type="button"
              disabled={disabled}
              onClick={() => {
                setActionType(action.type);
                setError(null);
                setResult(null);
              }}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                isActive
                  ? 'border-gremlin-400 bg-gremlin-500/10 text-gremlin-300'
                  : 'border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:border-neutral-700 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {action.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleExecute} className="space-y-4">
        {supportsSelector && (
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-neutral-300">
              <span>Target Selector</span>
              <span className="text-[10px] font-normal text-neutral-500">
                {actionType === 'click' || actionType === 'double_click'
                  ? 'Opsional — bisa langsung klik layar'
                  : 'Opsional — kosongkan untuk elemen yang sedang fokus'}
              </span>
            </label>
            <input
              type="text"
              value={selector}
              onChange={(event) => setSelector(event.target.value)}
              placeholder="#checkout-btn, input[name='email'], [data-testid='submit']"
              className="w-full rounded-lg border border-border bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-gremlin-400"
            />
          </div>
        )}

        {needsSelector && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Target Selector</label>
            <input
              type="text"
              value={selector}
              onChange={(event) => setSelector(event.target.value)}
              placeholder="#product-select, select[name='qty']"
              className="w-full rounded-lg border border-border bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-cyan-400"
            />
          </div>
        )}

        {actionType === 'type' && (
          <div className="space-y-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Teks yang akan diinput</label>
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={2}
                placeholder="Contoh: admin@glitchmart.com"
                className="w-full resize-y rounded-lg border border-border bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-amber-400"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-neutral-400">
              <input
                type="checkbox"
                checked={clearFirst}
                onChange={(event) => setClearFirst(event.target.checked)}
                className="h-3.5 w-3.5 accent-amber-500"
              />
              Kosongkan field terlebih dahulu sebelum mengetik
            </label>
          </div>
        )}

        {actionType === 'press_key' && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Tombol Keyboard</label>
            <input
              type="text"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="Enter, Tab, Escape, ArrowDown"
              className="w-full rounded-lg border border-border bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-gremlin-500"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'Backspace'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setKey(preset)}
                  className="rounded border border-neutral-700 bg-neutral-900 px-2 py-0.5 font-mono text-[10px] text-neutral-400 transition hover:border-gremlin-500/50 hover:text-gremlin-300"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}

        {actionType === 'select' && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Nilai Opsi</label>
            <input
              type="text"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="value atau label opsi"
              className="w-full rounded-lg border border-border bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-cyan-400"
            />
          </div>
        )}

        {actionType === 'scroll' && (
          <div className="space-y-2">
            <label className="flex justify-between text-xs font-medium text-neutral-300">
              <span>Delta Scroll Y</span>
              <span className="font-mono text-indigo-300">{deltaY}px</span>
            </label>
            <input
              type="number"
              value={deltaY}
              onChange={(event) => setDeltaY(Number(event.target.value))}
              className="w-full rounded-lg border border-border bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 outline-none focus:border-indigo-400"
            />
            <p className="text-[10px] text-neutral-500">Positif = scroll ke bawah, negatif = scroll ke atas.</p>
          </div>
        )}

        {actionType === 'navigate' && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">URL Tujuan</label>
            <input
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="http://localhost:3002/cart"
              className="w-full rounded-lg border border-border bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-gremlin-400"
            />
          </div>
        )}

        {actionType === 'wait' && (
          <div className="space-y-2">
            <label className="flex justify-between text-xs font-medium text-neutral-300">
              <span>Durasi Tunggu</span>
              <span className="font-mono text-neutral-300">{ms}ms</span>
            </label>
            <input
              type="range"
              min={100}
              max={10000}
              step={100}
              value={ms}
              onChange={(event) => setMs(Number(event.target.value))}
              className="w-full cursor-pointer accent-neutral-400"
            />
          </div>
        )}

        {(actionType === 'click' || actionType === 'double_click') && (
          <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-2.5 text-[11px] text-neutral-400">
            <Target className="mr-1 inline h-3.5 w-3.5 text-gremlin-400" />
            Kosongkan selector untuk mode klik koordinat: klik langsung pada layar Chromium di atas.
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-900/70 bg-rose-950/50 px-3 py-2 text-xs text-rose-300">
            <XCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result?.success && (
          <div className="flex items-start gap-2 rounded-lg border border-gremlin-900/70 bg-gremlin-950/40 px-3 py-2 text-xs text-gremlin-300">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            <div>
              <div className="font-semibold">Step #{result.step.stepNumber} berhasil dieksekusi live.</div>
              <div className="mt-0.5 text-[11px] text-gremlin-400/80">{result.step.thought}</div>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={disabled || pending}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gremlin-500 px-4 py-3 text-sm font-bold text-neutral-950 shadow-lg shadow-gremlin-500/15 transition hover:bg-gremlin-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? (
            <>
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-neutral-950 border-t-transparent" />
              Mengeksekusi di Chromium...
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-white" />
              Eksekusi Aksi Live
            </>
          )}
        </button>
      </form>
    </div>
  );
}

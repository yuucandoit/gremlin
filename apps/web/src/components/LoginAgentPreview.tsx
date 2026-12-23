'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { Badge } from './ui/badge';

interface CliDemo {
  command: string;
  lines: { text: string; tone: 'muted' | 'ok' | 'err' | 'accent' }[];
}

const CLI_DEMOS: CliDemo[] = [
  {
    command: 'bunx gremlin run --url https://shop.app --type functional_e2e',
    lines: [
      { text: '→ Auth-First session verified (0 popups)', tone: 'muted' },
      { text: '✓ E2E Happy Path: Cart → Checkout (6 steps, 1.4s)', tone: 'ok' },
      { text: '✗ Edge Case: POST /api/coupon returned HTTP 500', tone: 'err' },
      { text: '✓ Exported video.webm + regression.spec.ts', tone: 'accent' },
    ],
  },
  {
    command: 'bunx gremlin run --url https://shop.app --type exploratory_chaos',
    lines: [
      { text: '→ Dispatching Speed Demon & Chaos Gremlin...', tone: 'muted' },
      { text: '✗ Race Condition: Double-click checkout created 2 orders', tone: 'err' },
      { text: '✓ Self-Healed locator: #old-pay → [data-testid="pay-btn"]', tone: 'ok' },
      { text: '✓ Evidence HTML & JUnit XML ready for CI/CD', tone: 'accent' },
    ],
  },
];

export function LoginAgentPreview() {
  const { t } = useI18n();
  const [demoIdx, setDemoIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);
  const [progress, setProgress] = useState(0);
  const [visibleLines, setVisibleLines] = useState(0);

  const demo = CLI_DEMOS[demoIdx];

  useEffect(() => {
    setTypedLen(0);
    setProgress(0);
    setVisibleLines(0);

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const schedule = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timers.push(t);
    };

    // 1. Type command character-by-character
    const cmdLen = demo.command.length;
    for (let i = 1; i <= cmdLen; i++) {
      schedule(() => setTypedLen(i), i * 26);
    }

    const afterTyping = cmdLen * 26 + 260;

    // 2. Smooth progress bar + reveal output lines one by one
    demo.lines.forEach((_, idx) => {
      const stepDelay = afterTyping + idx * 620;
      schedule(() => {
        setVisibleLines(idx + 1);
        setProgress(Math.round(((idx + 1) / demo.lines.length) * 100));
      }, stepDelay);
    });

    // 3. Pause then cycle to next CLI demo
    const totalDuration = afterTyping + demo.lines.length * 620 + 2600;
    schedule(() => {
      setDemoIdx((prev) => (prev + 1) % CLI_DEMOS.length);
    }, totalDuration);

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [demoIdx, demo.command.length, demo.lines.length]);

  const filledBlocks = Math.round((progress / 100) * 16);
  const barString = `${'█'.repeat(filledBlocks)}${'░'.repeat(16 - filledBlocks)}`;

  return (
    <div className="relative hidden md:flex flex-col justify-between p-8 lg:p-12 bg-neutral-950 border-r border-border overflow-hidden select-none">
      {/* Subtle architectural hairline grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Soft top-left ambient red glow */}
      <div
        className="pointer-events-none absolute -top-32 -left-32 w-[420px] h-[420px] rounded-full opacity-15 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(239,68,68,0.3) 0%, transparent 70%)',
        }}
      />

      {/* Bottom-right subtle glow */}
      <div
        className="pointer-events-none absolute -bottom-24 -right-24 w-[300px] h-[300px] rounded-full opacity-10 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(239,68,68,0.25) 0%, transparent 70%)',
        }}
      />

      {/* Top Brand */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/gremlin-logo.jpg"
            alt="Gremlin Logo"
            className="w-7 h-7 rounded-md object-cover border border-gremlin-500/30 bg-black"
          />
          <span className="font-semibold tracking-tight text-foreground text-base">GREMLIN</span>
          <Badge variant="outline" className="font-mono text-[10px] uppercase text-gremlin-400 border-gremlin-500/30">
            QA Studio
          </Badge>
        </div>
        <span className="text-[11px] font-mono text-muted-foreground">v1.0 • Open API Ready</span>
      </div>

      {/* Center Editorial Typography + Minimal CLI Beam Terminal */}
      <div className="relative z-10 my-auto space-y-8 max-w-lg">
        <div className="space-y-3">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-gremlin-500/70">
            {t('login.heroEyebrow')}
          </p>
          <h2 className="text-4xl font-semibold tracking-tight text-foreground leading-[1.12]">
            {t('login.heroTitle1')}
            <br />
            <span className="text-muted-foreground">
              {t('login.heroTitle2')}
              <span className="text-gremlin-500">{t('login.heroTitleHighlight')}</span>
              {t('login.heroTitle3')}
            </span>
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed pt-1">
            {t('login.heroDesc')}
          </p>
        </div>

        {/* Minimal CLI Terminal with Animated Top Beam */}
        <div className="relative rounded-xl border border-neutral-800 bg-neutral-900/70 backdrop-blur-sm shadow-2xl overflow-hidden">
          {/* Thin animated red light beam along top edge */}
          <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] overflow-hidden">
            <div className="w-1/3 h-full bg-gradient-to-r from-transparent via-gremlin-500/80 to-transparent animate-gremlin-beam" />
          </div>

          {/* Terminal Chrome */}
          <div className="px-4 py-2.5 border-b border-neutral-800 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-gremlin-500/60" />
              <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
              <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">gremlin-cli</span>
            <span className="text-[10px] font-mono text-muted-foreground">
              {progress > 0 ? `${progress}%` : 'ready'}
            </span>
          </div>

          {/* Terminal Body */}
          <div className="p-4 font-mono text-xs space-y-2.5 min-h-[196px] bg-neutral-950/60">
            {/* Typed Command */}
            <div className="flex items-start gap-2 text-neutral-100 leading-relaxed">
              <span className="text-gremlin-500 shrink-0">$</span>
              <span className="break-all">
                {demo.command.slice(0, typedLen)}
                {typedLen < demo.command.length && (
                  <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-gremlin-400 align-middle animate-pulse" />
                )}
              </span>
            </div>

            {/* Progress Bar */}
            {typedLen >= demo.command.length && (
              <div className="flex items-center gap-2.5 text-[11px] text-muted-foreground pt-0.5">
                <span className="text-gremlin-400/70 tracking-tighter">{barString}</span>
                <span>{progress === 100 ? 'completed' : 'running...'}</span>
              </div>
            )}

            {/* Output Lines */}
            <div className="space-y-1.5 pt-1">
              {demo.lines.slice(0, visibleLines).map((line, i) => (
                <div
                  key={i}
                  className={
                    line.tone === 'ok'
                      ? 'text-emerald-400'
                      : line.tone === 'err'
                      ? 'text-gremlin-400'
                      : line.tone === 'accent'
                      ? 'text-neutral-100'
                      : 'text-muted-foreground'
                  }
                >
                  {line.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Minimal Metadata */}
      <div className="relative z-10 flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-4 font-mono text-[11px]">
          <span>One-Prompt QA</span>
          <span className="text-neutral-700">•</span>
          <span>Self-Healing</span>
          <span className="text-neutral-700">•</span>
          <span>Video Evidence</span>
        </div>
        <div className="flex items-center gap-1.5">
          {CLI_DEMOS.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setDemoIdx(idx)}
              aria-label={`CLI demo ${idx + 1}`}
              className={`h-1 rounded-full transition-all cursor-pointer ${
                idx === demoIdx ? 'w-5 bg-gremlin-500' : 'w-1.5 bg-neutral-700 hover:bg-neutral-500'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

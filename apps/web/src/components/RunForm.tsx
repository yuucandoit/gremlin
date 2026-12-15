'use client';

import type { GeneratedTaskItem, QATestType } from '@gremlin/shared';
import {
  ArrowRight,
  Bot,
  Check,
  Flame,
  FolderPlus,
  Globe,
  KeyRound,
  Layers,
  Monitor,
  Play,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createRun } from '../lib/api';
import { generateOnePromptPlan, saveOnePromptToProject } from '../lib/projectsApi';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Separator } from './ui/separator';
import { Switch } from './ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Textarea } from './ui/textarea';

const TEST_TYPES: {
  id: QATestType;
  label: string;
  desc: string;
  badge: string;
  icon: any;
}[] = [
  {
    id: 'functional_e2e',
    label: 'Functional & E2E',
    desc: 'Generate E2E happy path, validasi form, navigasi, dan negative edge cases',
    badge: 'E2E',
    icon: Layers,
  },
  {
    id: 'exploratory_chaos',
    label: 'Exploratory & Chaos',
    desc: 'Double-click race condition, fuzzing emoji/unicode, dan dead-click hunt',
    badge: 'CHAOS',
    icon: Flame,
  },
  {
    id: 'api_contract',
    label: 'API & Contract',
    desc: 'Audit endpoint XHR/Fetch, status code 5xx, dan konsistensi payload JSON',
    badge: 'API',
    icon: Globe,
  },
  {
    id: 'visual_responsive',
    label: 'Visual & Responsive',
    desc: 'Layout mobile touch (390×844), deteksi tombol overlap & teks terpotong',
    badge: 'UI',
    icon: Smartphone,
  },
  {
    id: 'a11y_security',
    label: 'Accessibility & Security',
    desc: 'Navigasi keyboard murni, WCAG kontras, XSS probe jinak & auth leak',
    badge: 'A11Y/SEC',
    icon: ShieldCheck,
  },
  {
    id: 'full_suite',
    label: 'Full QA Matrix',
    desc: 'Gabungkan E2E, Chaos, API, Mobile Visual, dan A11y/Security sekaligus',
    badge: 'ALL-IN-ONE',
    icon: Sparkles,
  },
];

const PRESET_PERSONAS = [
  {
    id: 'gremlin',
    name: 'The Chaos Gremlin',
    avatar: '',
    badge: 'CHAOS 90%',
    tagline: 'Rapid clicks, double-click checkout, unicode/emoji injection',
  },
  {
    id: 'speed_demon',
    name: 'Speed Demon',
    avatar: '⚡',
    badge: 'RACE CONDITIONS',
    tagline: 'Impatient fast-clicking user uncovering double submit bugs',
  },
  {
    id: 'skeptic',
    name: 'Edge Case Skeptic',
    avatar: '🧐',
    badge: 'NEGATIVE TESTING',
    tagline: 'Tests coupon code 500s, negative numbers, boundary cases',
  },
  {
    id: 'shopper',
    name: 'Happy Path Shopper',
    avatar: '🛍️',
    badge: 'CONVERSION FLOW',
    tagline: 'Standard customer journey: add to cart & checkout',
  },
];

export function RunForm() {
  const router = useRouter();
  const [formMode, setFormMode] = useState<'one_prompt' | 'quick' | 'custom'>('one_prompt');
  const [url, setUrl] = useState('http://localhost:3002');

  // One-Prompt state
  const [testType, setTestType] = useState<QATestType>('functional_e2e');
  const [onePrompt, setOnePrompt] = useState(
    'Uji alur belanja di GlitchMart dari tambah produk ke keranjang, coba kupon DISCOUNT99, hingga proses checkout dan pastikan tidak ada error atau double submit.'
  );
  const [generating, setGenerating] = useState(false);
  const [planSummary, setPlanSummary] = useState<string | null>(null);
  const [generatedTasks, setGeneratedTasks] = useState<GeneratedTaskItem[]>([]);
  const [detectedCreds, setDetectedCreds] = useState<{ username: string; source: 'prompt' | 'env' } | null>(null);
  const [savingToProject, setSavingToProject] = useState(false);

  // Quick / Custom state
  const [personaId, setPersonaId] = useState('gremlin');
  const [maxSteps, setMaxSteps] = useState(15);
  const [chaosMode, setChaosMode] = useState(true);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [autoApprove, setAutoApprove] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerateTasks = async () => {
    if (!url.trim() || !onePrompt.trim()) {
      setError('Masukkan Target URL dan Prompt pengujian terlebih dahulu.');
      return;
    }
    setError(null);
    setGenerating(true);
    try {
      const res = await generateOnePromptPlan({
        url: url.trim(),
        prompt: onePrompt.trim(),
        testType,
      });
      setPlanSummary(res.summary);
      setGeneratedTasks(res.tasks);
      setDetectedCreds(res.detectedCredentials || null);
      setPersonaId(res.recommendedPersonaId);
      setViewport(res.recommendedViewport);
    } catch (err: any) {
      setError(err?.message || 'Gagal menyusun task pengujian');
    } finally {
      setGenerating(false);
    }
  };

  const toggleTask = (taskId: string) => {
    setGeneratedTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, enabled: !t.enabled } : t))
    );
  };

  const handleSaveToProject = async () => {
    const activeTasks = generatedTasks.filter((t) => t.enabled);
    if (activeTasks.length === 0) return;
    setSavingToProject(true);
    setError(null);
    try {
      const saved = await saveOnePromptToProject({
        url,
        testType,
        tasks: activeTasks,
      });
      router.push(`/projects/${saved.project.id}`);
    } catch (err: any) {
      setError(err?.message || 'Gagal menyimpan ke Project');
      setSavingToProject(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const activeTasks =
        formMode === 'one_prompt' ? generatedTasks.filter((t) => t.enabled) : undefined;

      // If in one_prompt mode and user clicks Start directly without clicking Generate first, generate on the fly!
      let tasksToRun = activeTasks;
      if (formMode === 'one_prompt' && (!tasksToRun || tasksToRun.length === 0)) {
        const res = await generateOnePromptPlan({
          url: url.trim(),
          prompt: onePrompt.trim() || `Uji seluruh fitur utama pada ${url}`,
          testType,
        });
        tasksToRun = res.tasks;
      }

      const payload: any = {
        url,
        prompt: formMode === 'one_prompt' ? onePrompt : undefined,
        personaId,
        maxSteps: formMode === 'one_prompt' ? Math.max(15, (tasksToRun?.length || 2) * 8) : maxSteps,
        chaosMode: formMode === 'one_prompt' ? testType === 'exploratory_chaos' || testType === 'full_suite' : chaosMode,
        viewport,
        autoApprove: formMode === 'custom' ? autoApprove : true,
        predefinedScenarios: tasksToRun,
      };

      const run = await createRun(payload);
      router.push(`/runs/${run.id}`);
    } catch (err: any) {
      setError(err?.message || 'Failed to start run');
      setLoading(false);
    }
  };

  const selectedTaskCount = generatedTasks.filter((t) => t.enabled).length;

  // Live preview: detect inline credentials as user types in the prompt
  const livePromptUser = (() => {
    const userMatch =
      onePrompt.match(/(?:email|username|user|akun)\s*[:=]\s*["']?([^\s,"';/|]+)["']?/i) ||
      onePrompt.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    const passMatch =
      onePrompt.match(/\b(?:passwordnya|password|pass|pwd|sandi)\b(?:\s*[:=]\s*|\s+)["']?([^\s,"';]+)["']?/i) ||
      onePrompt.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\s*(?:\/|\|)\s*["']?([^\s,"';]+)["']?/);
    return userMatch?.[1] && passMatch?.[1] ? userMatch[1].trim() : null;
  })();

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-lg bg-destructive/20 border border-destructive/50 text-rose-300 text-xs">
          {error}
        </div>
      )}

      {/* Target URL */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="target-url" className="flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-emerald-400" /> Target Web App URL
          </Label>
          <button
            type="button"
            onClick={() => setUrl('http://localhost:3002')}
            className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 cursor-pointer"
          >
            Preset: GlitchMart Demo (:3002)
          </button>
        </div>
        <Input
          id="target-url"
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com atau http://localhost:3002"
          className="font-mono h-10"
        />
      </div>

      {/* Mode Tabs (shadcn Tabs) */}
      <Tabs
        value={formMode}
        onValueChange={(v) => setFormMode(v as 'one_prompt' | 'quick' | 'custom')}
      >
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="one_prompt">
            <Wand2 className="w-3.5 h-3.5" /> One-Prompt Mode
          </TabsTrigger>
          <TabsTrigger value="quick">
            <Zap className="w-3.5 h-3.5" /> Auto Bug Hunt
          </TabsTrigger>
          <TabsTrigger value="custom">
            <Settings2 className="w-3.5 h-3.5" /> Kustom & Persona
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: ONE-PROMPT GENERATOR */}
        <TabsContent value="one_prompt" className="space-y-5 pt-2">
          {/* Test Type Selector */}
          <div className="space-y-2.5">
            <Label>1. Pilih Tipe Pengujian</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TEST_TYPES.map((t) => {
                const Icon = t.icon;
                const active = testType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTestType(t.id)}
                    className={`text-left p-3 rounded-lg border transition-all cursor-pointer ${
                      active
                        ? 'border-primary bg-accent/60 ring-1 ring-primary'
                        : 'border-border bg-background hover:bg-accent/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Icon className="w-3.5 h-3.5" />
                        {t.label}
                      </span>
                      <Badge variant={active ? 'default' : 'secondary'} className="text-[9px] font-mono">
                        {t.badge}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-snug">{t.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prompt Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="one-prompt-input">2. Tulis 1 Prompt Tujuan Pengujian</Label>
              <span className="text-[11px] text-muted-foreground">
                AI otomatis memecah jadi E2E, validasi, edge case, dll.
              </span>
            </div>
            <Textarea
              id="one-prompt-input"
              rows={3}
              value={onePrompt}
              onChange={(e) => setOnePrompt(e.target.value)}
              placeholder="Contoh: Login pakai email: admin@glitchmart.com password: SuperSecret123! lalu tambah item ke keranjang, pakai kupon DISCOUNT99, dan checkout..."
            />

            {/* Live Credential Recognition Feedback */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              {livePromptUser || detectedCreds ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px]">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Kredensial terdeteksi (<strong>{livePromptUser || detectedCreds?.username}</strong>) — AI otomatis login di awal tanpa popup.
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  💡 Tips: Tulis <code className="font-mono text-foreground">email: ... password: ...</code> langsung di prompt jika web target butuh login.
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  const snippet = url.includes('3002')
                    ? 'email: admin@glitchmart.com password: SuperSecret123!'
                    : 'email: user@app.com password: yourpassword';
                  if (!onePrompt.toLowerCase().includes('password')) {
                    setOnePrompt((prev) => `${prev.trim()} (${snippet})`);
                  }
                }}
                className="text-[11px] text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 underline underline-offset-4 cursor-pointer"
              >
                <KeyRound className="w-3 h-3" /> Sisipkan Kredensial Uji
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Uji alur login & proteksi halaman admin',
                  'Uji checkout + kupon DISCOUNT99 + anti double-click',
                  'Cek tampilan mobile responsive & keyboard accessibility',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setOnePrompt(sample)}
                    className="text-[11px] px-2 py-1 rounded-md border border-border bg-secondary/40 hover:bg-secondary text-muted-foreground hover:text-foreground transition cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleGenerateTasks}
                disabled={generating}
              >
                <Wand2 className="w-3.5 h-3.5" />
                {generating ? 'Menyusun Task...' : 'Generate Seluruh Task'}
              </Button>
            </div>
          </div>

          {/* Generated Task Suite Preview */}
          {generatedTasks.length > 0 && (
            <Card className="bg-background/60">
              <CardContent className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      {planSummary}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Centang task yang ingin dijalankan atau simpan langsung sebagai Test Suite di Project.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSaveToProject}
                    disabled={savingToProject || selectedTaskCount === 0}
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    {savingToProject ? 'Menyimpan...' : `Simpan ke Project (${selectedTaskCount})`}
                  </Button>
                </div>

                <Separator />

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {generatedTasks.map((task) => (
                    <div
                      key={task.id}
                      onClick={() => toggleTask(task.id)}
                      className={`p-3 rounded-lg border transition cursor-pointer flex items-start gap-3 ${
                        task.enabled
                          ? 'border-border bg-card hover:border-muted-foreground/40'
                          : 'border-border/50 bg-background/40 opacity-50'
                      }`}
                    >
                      <div
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          task.enabled
                            ? 'bg-primary border-primary text-primary-foreground'
                            : 'border-muted-foreground'
                        }`}
                      >
                        {task.enabled && <Check className="w-3 h-3" />}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground">{task.title}</span>
                          <Badge variant="secondary" className="text-[10px]">
                            {task.category}
                          </Badge>
                          <Badge
                            variant={
                              task.risk === 'high'
                                ? 'destructive'
                                : task.risk === 'medium'
                                ? 'warning'
                                : 'success'
                            }
                            className="text-[10px] font-mono uppercase"
                          >
                            {task.risk}
                          </Badge>
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {task.viewport}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">{task.goal}</p>
                        {task.stepByStep && task.stepByStep.length > 0 && (
                          <ol className="mt-1.5 space-y-0.5 pl-4 list-decimal text-[11px] text-foreground/90 bg-background/60 rounded-md p-2 border border-border/60">
                            {task.stepByStep.map((stepText, idx) => (
                              <li key={idx} className="leading-snug">
                                {stepText}
                              </li>
                            ))}
                          </ol>
                        )}
                        {task.expect.length > 0 && (
                          <div className="text-[10px] text-emerald-400/90 font-mono">
                            ✓ {task.expect.join(' • ')}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* TAB 2: QUICK 1-CLICK */}
        <TabsContent value="quick" className="pt-2">
          <Card className="bg-background/50">
            <CardContent className="p-4 flex items-start gap-3">
              <div className="p-2 rounded-md bg-secondary text-emerald-400">
                <Zap className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                  Auto Bug Hunter (Zero Config)
                  <Badge variant="success" className="text-[10px] font-mono">
                    1-KLIK
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Gremlin otomatis melakukan reconnaissance visual pada URL target, menemukan fitur
                  kritis, menjalankan pengujian chaos & validasi, lalu menghasilkan script{' '}
                  <code className="font-mono text-foreground">regression.spec.ts</code>.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: CUSTOM & PERSONA */}
        <TabsContent value="custom" className="space-y-5 pt-2">
          <div className="space-y-2.5">
            <Label>Pilih Persona Penguji</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PRESET_PERSONAS.map((p) => {
                const active = personaId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPersonaId(p.id)}
                    className={`text-left p-3 rounded-lg border transition cursor-pointer ${
                      active
                        ? 'border-primary bg-accent/60 ring-1 ring-primary'
                        : 'border-border bg-background hover:bg-accent/30'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <span>{p.avatar}</span> {p.name}
                      </span>
                      <Badge variant="secondary" className="text-[9px] font-mono">
                        {p.badge}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{p.tagline}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`p-3 rounded-lg border flex items-center gap-3 text-left cursor-pointer ${
                viewport === 'desktop' ? 'border-primary bg-accent/60' : 'border-border bg-background'
              }`}
            >
              <Monitor className="w-4 h-4 text-foreground" />
              <div>
                <div className="text-xs font-semibold">Desktop Viewport</div>
                <div className="text-[11px] text-muted-foreground font-mono">1280 × 800</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`p-3 rounded-lg border flex items-center gap-3 text-left cursor-pointer ${
                viewport === 'mobile' ? 'border-primary bg-accent/60' : 'border-border bg-background'
              }`}
            >
              <Smartphone className="w-4 h-4 text-foreground" />
              <div>
                <div className="text-xs font-semibold">Mobile Touch</div>
                <div className="text-[11px] text-muted-foreground font-mono">390 × 844</div>
              </div>
            </button>
          </div>

          <Card className="bg-background/50">
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Max Steps</span>
                  <span className="font-mono font-semibold text-foreground">{maxSteps}</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={30}
                  step={1}
                  value={maxSteps}
                  onChange={(e) => setMaxSteps(Number(e.target.value))}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium">Review Rencana</div>
                  <div className="text-[11px] text-muted-foreground">Jeda sebelum mulai</div>
                </div>
                <Switch checked={!autoApprove} onCheckedChange={(v) => setAutoApprove(!v)} />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium">Chaos Injection</div>
                  <div className="text-[11px] text-muted-foreground">Double-click & fuzzing</div>
                </div>
                <Switch checked={chaosMode} onCheckedChange={setChaosMode} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Primary Submit CTA */}
      <Button type="submit" size="lg" disabled={loading} className="w-full font-semibold">
        {loading ? (
          <>
            <div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
            <span>Meluncurkan Agen Gremlin...</span>
          </>
        ) : formMode === 'one_prompt' ? (
          <>
            <Play className="w-4 h-4 fill-current" />
            <span>
              {selectedTaskCount > 0
                ? `Jalankan ${selectedTaskCount} Task Terpilih`
                : 'Generate & Jalankan Semua Task'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </>
        ) : formMode === 'quick' ? (
          <>
            <Zap className="w-4 h-4 fill-current" />
            <span>Cari Bug Sekarang (1-Klik)</span>
            <ArrowRight className="w-4 h-4" />
          </>
        ) : (
          <>
            <Play className="w-4 h-4 fill-current" />
            <span>Mulai Pengujian Kustom</span>
            <ArrowRight className="w-4 h-4" />
          </>
        )}
      </Button>
    </form>
  );
}

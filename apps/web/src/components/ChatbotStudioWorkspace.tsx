'use client';

import type { ViewportMode } from '@gremlin/shared';
import {
  ArrowLeft,
  AtSign,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  History,
  Loader2,
  Maximize2,
  Monitor,
  Play,
  PlayCircle,
  Send,
  Smartphone,
  Sparkles,
  Square,
  Tablet,
  Terminal,
  User,
  Video,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../lib/api';
import { useI18n } from '../lib/i18n';

export interface StudioScriptFile {
  id: string;
  filename: string;
  folder?: 'tests/auth' | 'tests/core';
  featureName: string;
  description: string;
  code: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  taggedFilenames?: string[];
  generatedFiles?: Array<{ filename: string; featureName: string }>;
  isStreaming?: boolean;
}

interface StudioLogEntry {
  id: string;
  kind:
    | 'info'
    | 'script_start'
    | 'script_pass'
    | 'script_fail'
    | 'test_start'
    | 'test_pass'
    | 'test_fail'
    | 'step_start'
    | 'step_pass'
    | 'step_fail'
    | 'console';
  title: string;
  detail?: string;
  durationMs?: number;
}

const DEFAULT_SCRIPTS: StudioScriptFile[] = [
  {
    id: 'script-1',
    filename: '01-main-e2e.spec.ts',
    folder: 'tests/core',
    featureName: 'Halaman Utama & Navigasi',
    description: 'Verifikasi halaman utama dan elemen kunci',
    code: `import { test, expect } from '@playwright/test';

test('Verifikasi Halaman Utama & Navigasi', async ({ page }) => {
  await test.step('1. Buka halaman target', async () => {
    await page.goto('http://localhost:3002');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).toBeVisible();
  });

  await test.step('2. Verifikasi judul & elemen utama tampil', async () => {
    const title = await page.title();
    console.log('Page title:', title);
    await expect(page.locator('h1, h2').first()).toBeVisible();
  });
});`,
  },
];

export interface StudioSessionData {
  id: string;
  url: string;
  prompt: string;
  viewport: ViewportMode;
  status: 'generating' | 'ready' | 'failed';
  scripts: StudioScriptFile[];
  messages: ChatMessage[];
  lastRunId?: string | null;
}

export interface ChatbotStudioWorkspaceProps {
  studioId?: string;
  initialSession?: StudioSessionData;
  initialUrl?: string;
  initialPrompt?: string;
  initialViewport?: ViewportMode;
  autoStart?: boolean;
  onBackToPrompt?: () => void;
}

export function ChatbotStudioWorkspace({
  studioId,
  initialSession,
  initialUrl = 'http://localhost:3002',
  initialPrompt = 'Analisa seluruh fitur utama aplikasi, uji login (jika ada), lalu buat script Playwright E2E per fitur.',
  initialViewport = 'desktop',
  autoStart = false,
  onBackToPrompt,
}: ChatbotStudioWorkspaceProps) {
  const { t } = useI18n();
  const [url, setUrl] = useState(initialSession?.url || initialUrl);
  const [viewport, setViewport] = useState<ViewportMode>(initialSession?.viewport || initialViewport);

  const initialScriptsList =
    initialSession && initialSession.scripts.length > 0
      ? initialSession.scripts
      : initialSession?.status === 'generating'
        ? []
        : DEFAULT_SCRIPTS;

  const [scripts, setScripts] = useState<StudioScriptFile[]>(initialScriptsList);
  const [activeScriptId, setActiveScriptId] = useState<string>(initialScriptsList[0]?.id || '');
  const [scriptStatuses, setScriptStatuses] = useState<
    Record<string, 'idle' | 'generating' | 'running' | 'pass' | 'fail'>
  >({});

  // Folder collapse state
  const [authFolderOpen, setAuthFolderOpen] = useState(true);
  const [coreFolderOpen, setCoreFolderOpen] = useState(true);

  // Chatbot state
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    if (initialSession && initialSession.messages.length > 0) {
      return initialSession.messages;
    }
    if (autoStart || initialSession?.status === 'generating') {
      return [];
    }
    return [
      {
        id: 'welcome-msg',
        role: 'assistant',
        content:
          'Halo! Ini Gremlin QA Studio. Kamu bisa langsung edit script Playwright di kanan, tag file dengan `@` untuk minta revisi ke AI (hemat token), atau klik **Run All** untuk eksekusi Zero-AI (`0 tokens`).',
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        generatedFiles: DEFAULT_SCRIPTS.map((s) => ({
          filename: s.filename,
          featureName: s.featureName,
        })),
      },
    ];
  });
  const [chatInput, setChatInput] = useState('');
  const [taggedFilenames, setTaggedFilenames] = useState<string[]>([]);
  const [showTagMenu, setShowTagMenu] = useState(false);
  const [refining, setRefining] = useState(false);

  // History dropdown state
  const [showHistory, setShowHistory] = useState(false);
  const [historyList, setHistoryList] = useState<
    Array<{ id: string; url: string; prompt: string; status: string; createdAt: string }>
  >([]);

  // Fullscreen / Popup Live View modal (works for both Live Analysis and Live Run)
  const [liveModalOpen, setLiveModalOpen] = useState(false);

  // Discovery / Generation SSE state
  const [generating, setGenerating] = useState(initialSession?.status === 'generating');
  const [genStage, setGenStage] = useState<'browser' | 'codegen'>('browser');
  const [genElapsedSec, setGenElapsedSec] = useState(0);
  const [genId, setGenId] = useState<string | null>(studioId || null);
  const [genPhaseText, setGenPhaseText] = useState(
    initialSession?.status === 'generating' ? 'Menghubungkan ke browser & menganalisa aplikasi...' : ''
  );
  const [genFrameUrl, setGenFrameUrl] = useState<string | null>(null);
  const [genFrameOk, setGenFrameOk] = useState(false);

  // Right pane view mode ('editor' | 'run')
  const [rightView, setRightView] = useState<'editor' | 'run'>('editor');

  // Inline AI suggestion (⌘K)
  const [aiSuggestion, setAiSuggestion] = useState<{ title: string; snippet: string } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [copied, setCopied] = useState(false);

  // Live Zero-AI Run state
  const [runSessionId, setRunSessionId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<'idle' | 'running' | 'completed' | 'failed' | 'cancelled'>('idle');
  const [runQueueFilenames, setRunQueueFilenames] = useState<string[]>([]);
  const [activeRunningFilename, setActiveRunningFilename] = useState<string | null>(null);
  const [runLogs, setRunLogs] = useState<StudioLogEntry[]>([]);
  const [summary, setSummary] = useState<{
    passed: number;
    failed: number;
    durationMs: number;
    hasVideo: boolean;
    hasExcel: boolean;
    hasPdf: boolean;
  } | null>(null);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const genSseRef = useRef<EventSource | null>(null);
  const runSseRef = useRef<EventSource | null>(null);
  const didAutoStart = useRef(false);

  const activeScript = scripts.find((s) => s.id === activeScriptId) || scripts[0];

  const authScripts = useMemo(
    () => scripts.filter((s) => s.folder === 'tests/auth' || s.filename.includes('auth') || s.filename.includes('login')),
    [scripts]
  );
  const coreScripts = useMemo(
    () => scripts.filter((s) => !(s.folder === 'tests/auth' || s.filename.includes('auth') || s.filename.includes('login'))),
    [scripts]
  );

  // Scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, generating, refining]);

  // Scroll run logs to bottom
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [runLogs.length]);

  // Cleanup SSE on unmount
  useEffect(() => {
    return () => {
      genSseRef.current?.close();
      runSseRef.current?.close();
    };
  }, []);

  // Live elapsed timer during analysis so UI always shows active heartbeat
  useEffect(() => {
    if (!generating) {
      setGenElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setGenElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [generating]);

  // Poll live Chromium frame during browser-scanning stage only (stop once codegen starts)
  useEffect(() => {
    if (!generating || !genId || genStage === 'codegen') {
      setGenFrameUrl(null);
      setGenFrameOk(false);
      return;
    }
    const timer = setInterval(() => {
      setGenFrameUrl(`${API_BASE}/studio/${genId}/stream/frame?t=${Date.now()}`);
    }, 600);
    return () => clearInterval(timer);
  }, [generating, genId, genStage]);

  // SSE Auto-Recovery Polling Fallback: if SSE drops or hiccups, poll /studio/sessions/:id
  useEffect(() => {
    const activeGenId = studioId || genId;
    if (!generating || !activeGenId) return;
    const poll = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/studio/sessions/${activeGenId}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === 'ready') {
          genSseRef.current?.close();
          const savedScripts: StudioScriptFile[] = Array.isArray(data.scripts) ? data.scripts : [];
          if (savedScripts.length > 0) {
            setScripts(savedScripts);
            setActiveScriptId(savedScripts[0].id);
          }
          if (Array.isArray(data.messages) && data.messages.length > 0) {
            setMessages(data.messages);
          }
          setGenerating(false);
          setGenPhaseText('');
          if (savedScripts.length > 0 && runStatus === 'idle') {
            handleRunScripts(false, savedScripts);
          }
        } else if (data.status === 'failed') {
          genSseRef.current?.close();
          if (Array.isArray(data.messages) && data.messages.length > 0) {
            setMessages(data.messages);
          }
          setGenerating(false);
          setGenPhaseText('');
        }
      } catch {}
    }, 3000);
    return () => clearInterval(poll);
  }, [generating, studioId, genId, runStatus]);

  useEffect(() => {
    if (runStatus !== 'running' || !runSessionId) return;
    const timer = setInterval(() => {
      setFrameUrl(`${API_BASE}/studio/${runSessionId}/stream/frame?t=${Date.now()}`);
    }, 550);
    return () => clearInterval(timer);
  }, [runStatus, runSessionId]);

  // Auto-start generation if launched with autoStart OR attach to active generating studioId
  useEffect(() => {
    if (studioId && initialSession?.status === 'generating' && !didAutoStart.current) {
      didAutoStart.current = true;
      attachGenerationStream(studioId, initialSession.messages?.[1]?.id || 'ai-stream');
      return;
    }
    if (autoStart && !didAutoStart.current) {
      didAutoStart.current = true;
      startDiscoveryGeneration(initialUrl, initialPrompt, initialViewport);
    }
  }, [studioId, initialSession?.status, autoStart, initialUrl, initialPrompt, initialViewport]);

  // Debounced sync of scripts/messages back to SQLite for persistent /studio/[id] history
  useEffect(() => {
    if (!studioId || generating) return;
    const timer = setTimeout(() => {
      fetch(`${API_BASE}/studio/sessions/${studioId}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scripts, messages, viewport }),
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [studioId, scripts, messages, viewport, generating]);

  const attachGenerationStream = (targetGenId: string, aiMsgId: string) => {
    genSseRef.current?.close();
    setGenId(targetGenId);
    setGenerating(true);

    const sse = new EventSource(`${API_BASE}/studio/${targetGenId}/events`);
    genSseRef.current = sse;

    const progressLines: string[] = [];
    const pushProgressLine = (line: string) => {
      if (!line || progressLines[progressLines.length - 1] === line) return;
      progressLines.push(line);
      setGenPhaseText(line);
      setMessages((prev) =>
        prev.map((m) => (m.id === aiMsgId ? { ...m, content: progressLines.join('\n') } : m))
      );
    };

    sse.addEventListener('gen:phase', (e) => {
      const evt = JSON.parse((e as MessageEvent).data);
      if (evt.data?.stage === 'codegen') {
        setGenStage('codegen');
      } else if (evt.data?.stage) {
        setGenStage('browser');
      }
      const line =
        evt.data?.message ||
        [evt.data?.title, evt.data?.detail].filter(Boolean).join(' — ') ||
        'Memproses...';
      pushProgressLine(`⏳ ${line}`);
    });

    sse.addEventListener('gen:menu_found', (e) => {
      const evt = JSON.parse((e as MessageEvent).data);
      const menus: string[] = evt.data?.menus || [];
      if (menus.length > 0) {
        pushProgressLine(`✓ Terdeteksi ${menus.length} fitur: ${menus.join(', ')}`);
      }
    });

    sse.addEventListener('gen:script_start', (e) => {
      const evt = JSON.parse((e as MessageEvent).data);
      const { id, filename, folder, featureName, description } = evt.data;
      setScripts((prev) => {
        if (prev.some((s) => s.id === id)) return prev;
        return [
          ...prev,
          {
            id,
            filename,
            folder: folder || 'tests/core',
            featureName,
            description: description || '',
            code: `// Sedang menyusun script ${filename}...\n`,
          },
        ];
      });
      setActiveScriptId(id);
      setScriptStatuses((prev) => ({ ...prev, [id]: 'generating' }));
    });

    sse.addEventListener('gen:script_chunk', (e) => {
      const evt = JSON.parse((e as MessageEvent).data);
      const { id, code } = evt.data;
      setScripts((prev) => prev.map((s) => (s.id === id ? { ...s, code } : s)));
    });

    sse.addEventListener('gen:script_done', (e) => {
      const evt = JSON.parse((e as MessageEvent).data);
      const script: StudioScriptFile = evt.data.script;
      setScripts((prev) => prev.map((s) => (s.id === script.id ? script : s)));
      setScriptStatuses((prev) => ({ ...prev, [script.id]: 'idle' }));
    });

    sse.addEventListener('gen:completed', (e) => {
      const evt = JSON.parse((e as MessageEvent).data);
      const list: StudioScriptFile[] = evt.data?.scripts || [];
      const summaryText: string =
        evt.data?.summary ||
        `Selesai menganalisa aplikasi dan menghasilkan ${list.length} skenario Playwright siap dijalankan tanpa AI.`;
      if (list.length > 0) {
        setScripts(list);
        setActiveScriptId(list[0].id);
      }

      const testCaseLines = list
        .map((s, idx) => `${idx + 1}. **${s.featureName}** (\`${s.filename}\`) — ${s.description || 'E2E Verification'}`)
        .join('\n');

      setMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                isStreaming: false,
                content: `${summaryText}\n\n📋 Daftar Test Case & Skenario:\n${testCaseLines}\n\n🚀 Melanjutkan otomatis ke eksekusi **Zero-AI Run** untuk seluruh skenario & menyimpan ke **Runs**...`,
                generatedFiles: list.map((s) => ({
                  filename: s.filename,
                  featureName: s.featureName,
                })),
              }
            : m
        )
      );
      setGenerating(false);
      setGenPhaseText('');
      sse.close();

      // Auto-run every analyzed scenario right after generation completes!
      if (list.length > 0) {
        setTimeout(() => {
          handleRunScripts(false, list);
        }, 350);
      }
    });

    sse.addEventListener('gen:failed', (e) => {
      const evt = JSON.parse((e as MessageEvent).data);
      const errMsg = evt.data?.error || 'Gagal menganalisa halaman.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? { ...m, isStreaming: false, content: `⚠️ Analisa gagal: ${errMsg}` }
            : m
        )
      );
      setGenerating(false);
      setGenPhaseText('');
      sse.close();
    });

    sse.onerror = () => {
      // Do NOT prematurely stop generating here; EventSource auto-reconnects
      // and the 3s polling fallback to /studio/sessions/:id guarantees recovery.
    };
  };

  const loadHistory = async () => {
    setShowHistory((v) => !v);
    try {
      const res = await fetch(`${API_BASE}/studio/sessions`, { cache: 'no-store' });
      if (res.ok) {
        const list = await res.json();
        setHistoryList(Array.isArray(list) ? list : []);
      }
    } catch {}
  };

  // ⌘K shortcut for inline AI suggest & Escape to close Live Popup Modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleAiSuggest();
      } else if (e.key === 'Escape' && liveModalOpen) {
        setLiveModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const nowTime = () =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  const startDiscoveryGeneration = async (
    targetUrl: string,
    promptText: string,
    vp: ViewportMode
  ) => {
    if (!targetUrl.trim() || !promptText.trim() || generating) return;
    genSseRef.current?.close();

    setGenerating(true);
    setGenPhaseText('Menghubungkan ke browser & menganalisa aplikasi...');
    setAiSuggestion(null);
    setScriptStatuses({});
    setRightView('editor');

    const userMsgId = `u-${Date.now()}`;
    const aiMsgId = `a-${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: 'user',
        content: promptText.trim(),
        timestamp: nowTime(),
      },
      {
        id: aiMsgId,
        role: 'assistant',
        content: 'Sedang menganalisa struktur aplikasi & menyusun test case...',
        timestamp: nowTime(),
        isStreaming: true,
      },
    ]);

    try {
      const res = await fetch(`${API_BASE}/studio/generate-live`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl.trim(), prompt: promptText.trim(), viewport: vp }),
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

      const newGenId: string = data.genId;
      setGenId(newGenId);
      setScripts([]);

      const sse = new EventSource(`${API_BASE}/studio/${newGenId}/events`);
      genSseRef.current = sse;

      sse.addEventListener('gen:phase', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const msg = evt.data?.message || '';
        setGenPhaseText(msg);
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, content: msg } : m))
        );
      });

      sse.addEventListener('gen:script_start', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const { id, filename, folder, featureName, description } = evt.data;
        setScripts((prev) => {
          if (prev.some((s) => s.id === id)) return prev;
          return [
            ...prev,
            {
              id,
              filename,
              folder: folder || 'tests/core',
              featureName,
              description: description || '',
              code: `// Sedang menyusun script ${filename}...\n`,
            },
          ];
        });
        setActiveScriptId(id);
        setScriptStatuses((prev) => ({ ...prev, [id]: 'generating' }));
      });

      sse.addEventListener('gen:script_chunk', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const { id, code } = evt.data;
        setScripts((prev) => prev.map((s) => (s.id === id ? { ...s, code } : s)));
      });

      sse.addEventListener('gen:script_done', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const script: StudioScriptFile = evt.data.script;
        setScripts((prev) => prev.map((s) => (s.id === script.id ? script : s)));
        setScriptStatuses((prev) => ({ ...prev, [script.id]: 'idle' }));
      });

      sse.addEventListener('gen:completed', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const list: StudioScriptFile[] = evt.data?.scripts || [];
        const summaryText: string =
          evt.data?.summary ||
          `Selesai menganalisa aplikasi dan menghasilkan ${list.length} file script Playwright siap dijalankan tanpa AI.`;
        if (list.length > 0) {
          setScripts(list);
          setActiveScriptId(list[0].id);
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  isStreaming: false,
                  content: `${summaryText}\n\nKlik file di Explorer untuk inspect kode, tag dengan \`@\` jika ingin revisi, atau klik **Run All** untuk menjalankan semua test tanpa AI (0 token).`,
                  generatedFiles: list.map((s) => ({
                    filename: s.filename,
                    featureName: s.featureName,
                  })),
                }
              : m
          )
        );
        setGenerating(false);
        setGenPhaseText('');
        sse.close();
      });

      sse.addEventListener('gen:failed', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const errMsg = evt.data?.error || 'Gagal menganalisa halaman.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? { ...m, isStreaming: false, content: `⚠️ Analisa gagal: ${errMsg}` }
              : m
          )
        );
        setGenerating(false);
        setGenPhaseText('');
        sse.close();
      });

      sse.onerror = () => {
        setGenerating(false);
      };
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? { ...m, isStreaming: false, content: `⚠️ Error: ${err?.message || 'Gagal terhubung ke API'}` }
            : m
        )
      );
      setGenerating(false);
    }
  };

  const toggleTagFile = (filename: string) => {
    setTaggedFilenames((prev) =>
      prev.includes(filename) ? prev.filter((f) => f !== filename) : [...prev, filename]
    );
  };

  const handleChatInputChange = (val: string) => {
    setChatInput(val);
    if (val.endsWith('@')) {
      setShowTagMenu(true);
    } else if (!val.includes('@')) {
      setShowTagMenu(false);
    }
  };

  const pickTagFromAutocomplete = (filename: string) => {
    if (!taggedFilenames.includes(filename)) {
      setTaggedFilenames((prev) => [...prev, filename]);
    }
    setChatInput((prev) => (prev.endsWith('@') ? prev.slice(0, -1) : prev));
    setShowTagMenu(false);
  };

  const handleSendRevision = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const msgText = chatInput.trim();
    if (!msgText || refining || generating) return;

    // If user didn't explicitly tag a file, default to active file so AI always has focused context
    const effectiveTags =
      taggedFilenames.length > 0
        ? taggedFilenames
        : activeScript
          ? [activeScript.filename]
          : [];

    const taggedObjects = scripts.filter((s) => effectiveTags.includes(s.filename));

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: msgText,
      timestamp: nowTime(),
      taggedFilenames: effectiveTags,
    };

    const pendingAiId = `a-${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        id: pendingAiId,
        role: 'assistant',
        content: `Merevisi ${effectiveTags.map((f) => `@${f}`).join(', ')}...`,
        timestamp: nowTime(),
        isStreaming: true,
      },
    ]);

    setChatInput('');
    setShowTagMenu(false);
    setRefining(true);

    try {
      const res = await fetch(`${API_BASE}/studio/chat-refine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msgText,
          url,
          allFilenames: scripts.map((s) => s.filename),
          taggedFiles: taggedObjects.map((s) => ({
            id: s.id,
            filename: s.filename,
            featureName: s.featureName,
            code: s.code,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal merevisi script.');

      const updatedFiles: Array<{ filename: string; code: string }> = data.updatedFiles || [];
      if (updatedFiles.length > 0) {
        setScripts((prev) =>
          prev.map((s) => {
            const match = updatedFiles.find((u) => u.filename === s.filename);
            return match ? { ...s, code: match.code } : s;
          })
        );
        const firstUpdated = scripts.find((s) => s.filename === updatedFiles[0].filename);
        if (firstUpdated) {
          setActiveScriptId(firstUpdated.id);
          setRightView('editor');
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === pendingAiId
            ? {
                ...m,
                isStreaming: false,
                content: data.reply || 'Revisi selesai diterapkan.',
                generatedFiles: updatedFiles.map((u) => ({
                  filename: u.filename,
                  featureName: 'Updated',
                })),
              }
            : m
        )
      );
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === pendingAiId
            ? { ...m, isStreaming: false, content: `⚠️ Gagal revisi: ${err?.message || 'Error'}` }
            : m
        )
      );
    } finally {
      setRefining(false);
    }
  };

  const handleAiSuggest = async () => {
    if (!activeScript || suggesting) return;
    setSuggesting(true);
    try {
      const res = await fetch(`${API_BASE}/studio/suggest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: activeScript.code,
          filename: activeScript.filename,
          prompt: initialPrompt,
        }),
      });
      const data = await res.json();
      if (res.ok && data.snippet) {
        setAiSuggestion({ title: data.title || 'Tambah assertion', snippet: data.snippet });
      }
    } catch {
      // ignore
    } finally {
      setSuggesting(false);
    }
  };

  const handleAcceptSuggestion = () => {
    if (!aiSuggestion || !activeScript) return;
    const code = activeScript.code;
    const idx = code.lastIndexOf('});');
    const nextCode =
      idx >= 0
        ? `${code.slice(0, idx)}\n${aiSuggestion.snippet}\n${code.slice(idx)}`
        : `${code}\n${aiSuggestion.snippet}`;
    updateActiveCode(nextCode);
    setAiSuggestion(null);
  };

  const updateActiveCode = (nextCode: string) => {
    setScripts((prev) =>
      prev.map((s) => (s.id === activeScript.id ? { ...s, code: nextCode } : s))
    );
  };

  const handleAddNewFile = () => {
    const nextIdx = scripts.length + 1;
    const newId = `script-${Date.now()}`;
    const filename = `${String(nextIdx).padStart(2, '0')}-custom.spec.ts`;
    const newFile: StudioScriptFile = {
      id: newId,
      filename,
      folder: 'tests/core',
      featureName: `Custom Test #${nextIdx}`,
      description: 'Script Playwright custom',
      code: `import { test, expect } from '@playwright/test';

test('Custom E2E Test #${nextIdx}', async ({ page }) => {
  await test.step('1. Buka halaman target', async () => {
    await page.goto(${JSON.stringify(url)});
    await expect(page.locator('body')).toBeVisible();
  });
});`,
    };
    setScripts((prev) => [...prev, newFile]);
    setActiveScriptId(newId);
    setRightView('editor');
  };

  const handleRunScripts = async (onlyActive: boolean, overrideScripts?: StudioScriptFile[]) => {
    if (runStatus === 'running') return;
    runSseRef.current?.close();

    const sourceList = overrideScripts && overrideScripts.length > 0 ? overrideScripts : scripts;
    const targetScripts = onlyActive && activeScript ? [activeScript] : sourceList;
    if (targetScripts.length === 0) return;

    setRightView('run');
    setRunStatus('running');
    setRunQueueFilenames(targetScripts.map((s) => s.filename));
    setActiveRunningFilename(targetScripts[0]?.filename || null);
    setRunLogs([]);
    setSummary(null);
    setFrameUrl(null);
    setScriptStatuses((prev) => {
      const next = { ...prev };
      for (const s of targetScripts) next[s.id] = 'idle';
      return next;
    });

    try {
      const res = await fetch(`${API_BASE}/studio/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          viewport,
          studioId,
          scripts: targetScripts.map((s) => ({
            id: s.id,
            filename: s.filename,
            featureName: s.featureName,
            code: s.code,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.sessionId) {
        throw new Error(data.error || 'Gagal menjalankan Playwright.');
      }

      const sid: string = data.sessionId;
      setRunSessionId(sid);

      const sse = new EventSource(`${API_BASE}/studio/${sid}/events`);
      runSseRef.current = sse;

      const pushLog = (entry: Omit<StudioLogEntry, 'id'>) => {
        setRunLogs((prev) => [...prev.slice(-80), { ...entry, id: `${Date.now()}-${Math.random()}` }]);
      };

      sse.addEventListener('studio:started', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        pushLog({
          kind: 'info',
          title: `Menjalankan ${evt.data?.totalScripts || targetScripts.length} script tanpa AI (0 token)...`,
        });
      });

      sse.addEventListener('script:start', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const { scriptId, filename } = evt.data;
        setActiveRunningFilename(filename);
        setScriptStatuses((prev) => ({ ...prev, [scriptId]: 'running' }));
        pushLog({ kind: 'script_start', title: `▶ ${filename}` });
      });

      sse.addEventListener('script:pass', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const { scriptId, filename, durationMs } = evt.data;
        setScriptStatuses((prev) => ({ ...prev, [scriptId]: 'pass' }));
        pushLog({ kind: 'script_pass', title: `✓ ${filename}`, durationMs });
      });

      sse.addEventListener('script:fail', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        const { scriptId, filename, error } = evt.data;
        setScriptStatuses((prev) => ({ ...prev, [scriptId]: 'fail' }));
        pushLog({ kind: 'script_fail', title: `✕ ${filename}`, detail: error });
      });

      sse.addEventListener('step:start', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        pushLog({ kind: 'step_start', title: `  • ${evt.data.title}` });
      });

      sse.addEventListener('step:pass', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        pushLog({ kind: 'step_pass', title: `  ✓ ${evt.data.title}`, durationMs: evt.data.durationMs });
      });

      sse.addEventListener('step:fail', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        pushLog({ kind: 'step_fail', title: `  ✕ ${evt.data.title}`, detail: evt.data.error });
      });

      sse.addEventListener('studio:completed', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        setRunStatus('completed');
        setActiveRunningFilename(null);
        setSummary({
          passed: evt.data.passed || 0,
          failed: evt.data.failed || 0,
          durationMs: evt.data.durationMs || 0,
          hasVideo: Boolean(evt.data.hasVideo),
          hasExcel: Boolean(evt.data.hasExcel),
          hasPdf: Boolean(evt.data.hasPdf),
        });
        sse.close();
      });

      sse.addEventListener('studio:failed', (e) => {
        const evt = JSON.parse((e as MessageEvent).data);
        setRunStatus('failed');
        setActiveRunningFilename(null);
        pushLog({ kind: 'script_fail', title: 'Eksekusi terhenti', detail: evt.data?.error });
        sse.close();
      });
    } catch (err: any) {
      setRunStatus('failed');
      setRunLogs((prev) => [
        ...prev,
        { id: `${Date.now()}`, kind: 'script_fail', title: 'Gagal memulai run', detail: err?.message },
      ]);
    }
  };

  const handleStopRun = async () => {
    if (!runSessionId) return;
    await fetch(`${API_BASE}/studio/${runSessionId}/cancel`, { method: 'POST' }).catch(() => {});
    runSseRef.current?.close();
    setRunStatus('cancelled');
    setActiveRunningFilename(null);
  };

  const handleFixFailedViaChat = () => {
    const failedFiles = scripts
      .filter((s) => scriptStatuses[s.id] === 'fail')
      .map((s) => s.filename);
    if (failedFiles.length === 0) return;
    setTaggedFilenames((prev) => Array.from(new Set([...prev, ...failedFiles])));
    setChatInput('Tolong perbaiki selector atau assertion pada file yang gagal ini.');
  };

  const copyCode = async () => {
    if (!activeScript) return;
    await navigator.clipboard.writeText(activeScript.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadSpec = () => {
    if (!activeScript) return;
    const blob = new Blob([activeScript.code], { type: 'text/typescript' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = activeScript.filename;
    a.click();
    URL.revokeObjectURL(blobUrl);
  };

  const failedCount = scripts.filter((s) => scriptStatuses[s.id] === 'fail').length;
  const lineCount = activeScript ? activeScript.code.split('\n').length : 0;

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex flex-col bg-background text-foreground">
      {/* Top Studio Context Bar */}
      <div className="border-b border-surface-border bg-surface px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBackToPrompt && (
            <button
              type="button"
              onClick={onBackToPrompt}
              className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t('studio.newPrompt')}
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-gremlin-500 shrink-0" />
            <span className="text-sm font-semibold tracking-tight truncate">
              {t('studio.title')}
            </span>
            <span className="hidden sm:inline-flex items-center rounded border border-surface-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] text-muted-foreground truncate max-w-[260px]">
              {url}
            </span>
          </div>
        </div>

        {/* Viewport + History + Live Fullscreen + Quick Run Controls */}
        <div className="flex items-center gap-2 relative">
          {(generating || runStatus === 'running' || Boolean(frameUrl) || Boolean(genFrameUrl)) && (
            <button
              type="button"
              onClick={() => setLiveModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-gremlin-500/40 bg-gremlin-500/10 px-2.5 py-1.5 text-xs font-medium text-gremlin-400 hover:bg-gremlin-500/20"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('studio.liveFullscreen')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadHistory}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('studio.history')}</span>
          </button>

          {showHistory && (
            <div className="absolute right-0 top-full mt-2 w-80 rounded-lg border border-surface-border bg-surface-card shadow-2xl p-2 z-30 max-h-80 overflow-y-auto space-y-1">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('studio.historyTitle')}
              </div>
              {historyList.length === 0 ? (
                <div className="px-2 py-3 text-xs text-muted-foreground">{t('studio.historyEmpty')}</div>
              ) : (
                historyList.map((item) => (
                  <Link
                    key={item.id}
                    href={`/studio/${item.id}`}
                    onClick={() => setShowHistory(false)}
                    className={`block rounded-md px-2.5 py-2 text-xs transition ${
                      item.id === studioId
                        ? 'bg-gremlin-500/15 border border-gremlin-500/30 text-foreground'
                        : 'hover:bg-surface-raised text-foreground'
                    }`}
                  >
                    <div className="font-mono text-[11px] text-gremlin-400 truncate">{item.url}</div>
                    <div className="text-[11px] text-muted-foreground truncate mt-0.5">{item.prompt}</div>
                  </Link>
                ))
              )}
            </div>
          )}

          <div className="inline-flex items-center rounded-md border border-surface-border bg-surface-raised p-0.5">
            {(
              [
                { id: 'desktop', label: 'Desktop', icon: Monitor },
                { id: 'tablet', label: 'Web', icon: Tablet },
                { id: 'mobile', label: 'Mobile', icon: Smartphone },
              ] as const
            ).map((vp) => {
              const Icon = vp.icon;
              const active = viewport === vp.id;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setViewport(vp.id)}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition ${
                    active ? 'bg-background text-foreground border border-surface-border' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{vp.label}</span>
                </button>
              );
            })}
          </div>

          {runStatus === 'running' ? (
            <button
              type="button"
              onClick={handleStopRun}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              {t('studio.stopRun')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleRunScripts(false)}
              disabled={generating || scripts.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-gremlin-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gremlin-500 disabled:opacity-40"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              {t('studio.runAll')} ({scripts.length})
            </button>
          )}
        </div>
      </div>

      {/* Main 3-Pane Workspace: Explorer (3) | Chatbot + @File Tagging (4) | Code Editor / Live Run Transition (5) */}
      <div className="flex-1 grid grid-cols-12 min-h-[calc(100vh-7.5rem)]">
        {/* PANE 1: Folder & File Explorer */}
        <aside className="col-span-12 lg:col-span-3 border-b lg:border-b-0 lg:border-r border-surface-border bg-surface-card flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 border-b border-surface-border">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('studio.explorer')}
            </span>
            <button
              type="button"
              onClick={handleAddNewFile}
              title="Tambah file .spec.ts"
              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-surface-raised hover:text-foreground"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              {t('studio.newFile')}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-xs">
            <div className="px-2 py-1 text-[11px] font-semibold text-foreground flex items-center gap-1.5">
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              gremlin-e2e-suite
            </div>

            {/* tests/auth folder */}
            {authScripts.length > 0 && (
              <div className="pl-2">
                <button
                  type="button"
                  onClick={() => setAuthFolderOpen((v) => !v)}
                  className="w-full flex items-center gap-1.5 px-1.5 py-1 text-muted-foreground hover:text-foreground"
                >
                  {authFolderOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  {authFolderOpen ? <FolderOpen className="w-3.5 h-3.5 text-amber-400" /> : <Folder className="w-3.5 h-3.5 text-amber-400" />}
                  <span>tests/auth</span>
                </button>
                {authFolderOpen && (
                  <div className="pl-4 space-y-0.5 mt-0.5">
                    {authScripts.map((file) => (
                      <ExplorerFileRow
                        key={file.id}
                        file={file}
                        active={file.id === activeScript?.id}
                        tagged={taggedFilenames.includes(file.filename)}
                        status={scriptStatuses[file.id] || 'idle'}
                        onSelect={() => {
                          setActiveScriptId(file.id);
                          setRightView('editor');
                        }}
                        onToggleTag={() => toggleTagFile(file.filename)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* tests/core folder */}
            <div className="pl-2">
              <button
                type="button"
                onClick={() => setCoreFolderOpen((v) => !v)}
                className="w-full flex items-center gap-1.5 px-1.5 py-1 text-muted-foreground hover:text-foreground"
              >
                {coreFolderOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                {coreFolderOpen ? <FolderOpen className="w-3.5 h-3.5 text-gremlin-400" /> : <Folder className="w-3.5 h-3.5 text-gremlin-400" />}
                <span>tests/core</span>
              </button>
              {coreFolderOpen && (
                <div className="pl-4 space-y-0.5 mt-0.5">
                  {coreScripts.map((file) => (
                    <ExplorerFileRow
                      key={file.id}
                      file={file}
                      active={file.id === activeScript?.id}
                      tagged={taggedFilenames.includes(file.filename)}
                      status={scriptStatuses[file.id] || 'idle'}
                      onSelect={() => {
                        setActiveScriptId(file.id);
                        setRightView('editor');
                      }}
                      onToggleTag={() => toggleTagFile(file.filename)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-surface-border px-3 py-2 flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground">Zero-AI Replay</span>
            <span className="rounded border border-surface-border bg-surface-raised px-2 py-0.5 font-mono text-gremlin-400">
              0 tokens
            </span>
          </div>
        </aside>

        {/* PANE 2: Chatbot AI + @File Tagging Revision Box */}
        <section className="col-span-12 lg:col-span-4 border-b lg:border-b-0 lg:border-r border-surface-border bg-background flex flex-col max-h-[calc(100vh-7.5rem)]">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-surface-border bg-surface-card">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-gremlin-500" />
              <span className="text-xs font-semibold">{t('studio.chatHeader')}</span>
            </div>
            {generating && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-gremlin-400">
                <Loader2 className="w-3 h-3 animate-spin" />
                {t('studio.analyzing')}
              </span>
            )}
          </div>

          {/* Live discovery mini-preview while AI is inspecting or generating scripts */}
          {generating && (
            <div className="border-b border-surface-border bg-surface-card p-2.5 flex items-center gap-3">
              {genStage === 'browser' && genFrameUrl ? (
                <img
                  src={genFrameUrl}
                  alt="AI inspecting"
                  onLoad={() => setGenFrameOk(true)}
                  onError={() => setGenFrameOk(false)}
                  onClick={() => setLiveModalOpen(true)}
                  className={`w-24 h-14 object-cover rounded border border-surface-border shrink-0 cursor-pointer hover:border-gremlin-500 ${
                    genFrameOk ? '' : 'hidden'
                  }`}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-gremlin-400">
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  <span className="truncate">
                    {genStage === 'codegen'
                      ? t('studio.writingScripts')
                      : t('studio.inspectingBrowser')}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                    {genElapsedSec}s
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground truncate mt-0.5">{genPhaseText}</div>
              </div>
              <button
                type="button"
                onClick={() => setLiveModalOpen(true)}
                title={t('studio.enlarge')}
                className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2 py-1 text-[11px] text-foreground hover:bg-surface-hover shrink-0"
              >
                <Maximize2 className="w-3 h-3 text-gremlin-400" />
                {t('studio.enlarge')}
              </button>
            </div>
          )}

          {/* Chat Thread */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-6 h-6 rounded-md bg-gremlin-500/15 border border-gremlin-500/30 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-3.5 h-3.5 text-gremlin-400" />
                  </div>
                )}

                <div
                  className={`max-w-[88%] rounded-lg px-3 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-surface-raised text-foreground border border-surface-border'
                      : 'bg-surface-card border border-surface-border text-foreground'
                  }`}
                >
                  {msg.taggedFilenames && msg.taggedFilenames.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {msg.taggedFilenames.map((fn) => (
                        <span
                          key={fn}
                          className="inline-flex items-center gap-1 rounded bg-gremlin-500/15 border border-gremlin-500/30 px-1.5 py-0.5 font-mono text-[10px] text-gremlin-400"
                        >
                          @{fn}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">{msg.content}</div>

                  {msg.isStreaming && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-gremlin-400">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Memproses...
                    </div>
                  )}

                  {msg.generatedFiles && msg.generatedFiles.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-surface-border flex flex-wrap gap-1.5">
                      {msg.generatedFiles.map((gf) => (
                        <button
                          key={gf.filename}
                          type="button"
                          onClick={() => {
                            const found = scripts.find((s) => s.filename === gf.filename);
                            if (found) {
                              setActiveScriptId(found.id);
                              setRightView('editor');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2 py-1 font-mono text-[10px] text-foreground hover:border-gremlin-500/50"
                        >
                          <FileCode2 className="w-3 h-3 text-gremlin-400" />
                          {gf.filename}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="w-6 h-6 rounded-md bg-surface-raised border border-surface-border flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-3.5 h-3.5 text-muted-foreground" />
                  </div>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Bottom Revision Chatbox with @File Tagging */}
          <form onSubmit={handleSendRevision} className="relative border-t border-surface-border bg-surface-card p-3 space-y-2">
            {/* @File Autocomplete Popover */}
            {showTagMenu && scripts.length > 0 && (
              <div className="absolute bottom-full left-3 right-3 mb-1.5 rounded-md border border-surface-border bg-surface-raised shadow-xl p-1.5 z-20 max-h-44 overflow-y-auto">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('studio.tagHint')}
                </div>
                {scripts.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => pickTagFromAutocomplete(s.filename)}
                    className="w-full flex items-center justify-between rounded px-2 py-1.5 text-left font-mono text-xs text-foreground hover:bg-surface-hover"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <FileCode2 className="w-3.5 h-3.5 text-gremlin-400" />
                      {s.filename}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate ml-2">{s.featureName}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Tagged File Pills + Tag Picker Button */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowTagMenu((v) => !v)}
                className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                <AtSign className="w-3 h-3 text-gremlin-400" />
                {t('studio.tagFile')}
              </button>
              {taggedFilenames.map((fn) => (
                <span
                  key={fn}
                  className="inline-flex items-center gap-1 rounded bg-gremlin-500/15 border border-gremlin-500/30 px-2 py-0.5 font-mono text-[11px] text-gremlin-400"
                >
                  @{fn}
                  <button
                    type="button"
                    onClick={() => toggleTagFile(fn)}
                    className="hover:text-foreground"
                    aria-label={`Hapus tag ${fn}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {taggedFilenames.length === 0 && activeScript && (
                <span className="text-[11px] text-muted-foreground">
                  {t('studio.defaultContext')} <span className="font-mono text-foreground">@{activeScript.filename}</span>
                </span>
              )}
            </div>

            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={chatInput}
                onChange={(e) => handleChatInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendRevision();
                  }
                }}
                placeholder={t('studio.chatPlaceholder')}
                className="flex-1 resize-none rounded-md border border-surface-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-gremlin-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || refining || generating}
                className="inline-flex items-center justify-center rounded-md bg-gremlin-600 px-3 py-2 text-xs font-semibold text-white hover:bg-gremlin-500 disabled:opacity-40 h-[52px]"
              >
                {refining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </form>
        </section>

        {/* PANE 3: Switchable Code Editor <-> Live Run Transition View */}
        <section className="col-span-12 lg:col-span-5 bg-background flex flex-col max-h-[calc(100vh-7.5rem)]">
          {/* Pane 3 Header */}
          <div className="flex items-center justify-between border-b border-surface-border bg-surface-card px-3 py-2">
            <div className="inline-flex items-center rounded-md border border-surface-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setRightView('editor')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition ${
                  rightView === 'editor' ? 'bg-surface-raised text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                {t('studio.codeEditor')}
              </button>
              <button
                type="button"
                onClick={() => setRightView('run')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition ${
                  rightView === 'run' ? 'bg-surface-raised text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                {t('studio.liveRun')}
                {runStatus === 'running' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-gremlin-500 animate-pulse" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {rightView === 'editor' && activeScript && (
                <>
                  <button
                    type="button"
                    onClick={handleAiSuggest}
                    disabled={suggesting}
                    className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2 py-1 text-[11px] font-medium text-foreground hover:bg-surface-hover"
                  >
                    <Sparkles className="w-3 h-3 text-gremlin-400" />
                    ⌘K
                  </button>
                  <button
                    type="button"
                    onClick={copyCode}
                    title="Copy code"
                    className="inline-flex items-center justify-center rounded border border-surface-border bg-surface-raised p-1.5 text-muted-foreground hover:text-foreground"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={downloadSpec}
                    title="Download .spec.ts"
                    className="inline-flex items-center justify-center rounded border border-surface-border bg-surface-raised p-1.5 text-muted-foreground hover:text-foreground"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunScripts(true)}
                    disabled={runStatus === 'running' || generating}
                    className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground hover:bg-surface-hover disabled:opacity-40"
                  >
                    <Play className="w-3 h-3 text-gremlin-500" />
                    {t('studio.runFile')}
                  </button>
                </>
              )}
            </div>
          </div>

          {rightView === 'editor' ? (
            /* CODE EDITOR VIEW */
            <div className="flex-1 flex flex-col min-h-0">
              {/* Active file info bar */}
              <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-surface-border text-[11px] font-mono text-muted-foreground">
                <span>{activeScript?.filename || 'No file selected'}</span>
                <span>{lineCount} {t('studio.lines')}</span>
              </div>

              {/* Inline AI Suggestion Card */}
              {aiSuggestion && (
                <div className="m-3 rounded-md border border-gremlin-500/30 bg-surface-card p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <Sparkles className="w-3.5 h-3.5 text-gremlin-400" />
                      {aiSuggestion.title}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleAcceptSuggestion}
                        className="rounded bg-gremlin-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-gremlin-500"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiSuggestion(null)}
                        className="rounded border border-surface-border px-2.5 py-1 text-[11px] text-muted-foreground"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                  <pre className="font-mono text-[11px] text-gremlin-300 overflow-x-auto">{aiSuggestion.snippet}</pre>
                </div>
              )}

              {/* Editable Code Area */}
              <div className="flex-1 flex overflow-auto font-mono text-xs leading-relaxed p-3 gap-3">
                <div className="select-none text-right text-muted-foreground/50 tabular-nums">
                  {Array.from({ length: Math.max(1, lineCount) }).map((_, i) => (
                    <div key={i}>{i + 1}</div>
                  ))}
                </div>
                <textarea
                  value={activeScript?.code || ''}
                  onChange={(e) => updateActiveCode(e.target.value)}
                  spellCheck={false}
                  className="flex-1 bg-transparent text-foreground focus:outline-none resize-none font-mono text-xs leading-relaxed min-h-full"
                />
              </div>
            </div>
          ) : (
            /* LIVE RUN TRANSITION VIEW (Zero-AI) */
            <div className="flex-1 flex flex-col min-h-0 p-3 gap-3 overflow-y-auto">
              {/* Animated File-by-File Execution Queue Strip */}
              <div className="rounded-md border border-surface-border bg-surface-card p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-muted-foreground uppercase tracking-wider">
                    {t('studio.execQueueTitle')}
                  </span>
                  <span className="font-mono text-gremlin-400">
                    {runStatus === 'running' && activeRunningFilename
                      ? `Running: ${activeRunningFilename}`
                      : runStatus === 'completed'
                        ? t('studio.statusDone')
                        : t('studio.statusReady')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(runQueueFilenames.length > 0 ? runQueueFilenames : scripts.map((s) => s.filename)).map((fn) => {
                    const matched = scripts.find((s) => s.filename === fn);
                    const st = matched ? scriptStatuses[matched.id] || 'idle' : 'idle';
                    const isCurrent = activeRunningFilename === fn;
                    return (
                      <div
                        key={fn}
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[11px] transition-all duration-300 ${
                          isCurrent
                            ? 'border-gremlin-500 bg-gremlin-500/15 text-foreground scale-[1.02]'
                            : st === 'pass'
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : st === 'fail'
                                ? 'border-red-500/30 bg-red-500/10 text-red-400'
                                : 'border-surface-border bg-surface-raised text-muted-foreground'
                        }`}
                      >
                        {isCurrent ? (
                          <Loader2 className="w-3 h-3 animate-spin text-gremlin-400" />
                        ) : st === 'pass' ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        ) : st === 'fail' ? (
                          <XCircle className="w-3 h-3 text-red-400" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-muted-foreground/40" />
                        )}
                        <span>{fn}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Chromium Stream */}
              <div className="rounded-md border border-surface-border bg-surface-card overflow-hidden">
                <div className="flex items-center justify-between px-3 py-1.5 border-b border-surface-border text-[11px]">
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className={`w-2 h-2 rounded-full ${runStatus === 'running' ? 'bg-gremlin-500 animate-pulse' : 'bg-muted-foreground/40'}`} />
                    Live Chromium
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-muted-foreground">{viewport}</span>
                    <button
                      type="button"
                      onClick={() => setLiveModalOpen(true)}
                      title="Perbesar Live Chromium (Fullscreen)"
                      className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-1.5 py-0.5 text-[10px] text-foreground hover:bg-surface-hover"
                    >
                      <Maximize2 className="w-3 h-3 text-gremlin-400" />
                      Fullscreen
                    </button>
                  </div>
                </div>
                <div className="aspect-video bg-background flex items-center justify-center">
                  {frameUrl ? (
                    <img
                      src={frameUrl}
                      alt="Live Chromium Stream"
                      onClick={() => setLiveModalOpen(true)}
                      className="w-full h-full object-contain cursor-pointer"
                    />
                  ) : (
                    <div className="text-center px-6 space-y-1.5">
                      <Monitor className="w-8 h-8 text-muted-foreground/40 mx-auto" />
                      <p className="text-xs text-muted-foreground">
                        Klik <strong className="text-foreground">Run All</strong> atau{' '}
                        <strong className="text-foreground">Run File</strong> untuk menjalankan script tanpa AI.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Completion Export Bar & Fix Failed Button */}
              {summary && runSessionId && (
                <div className="rounded-md border border-surface-border bg-surface-card p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-medium">
                      <span className="text-emerald-400">{summary.passed} Passed</span>
                      <span className="mx-1.5 text-muted-foreground">•</span>
                      <span className={summary.failed > 0 ? 'text-red-400' : 'text-muted-foreground'}>
                        {summary.failed} Failed
                      </span>
                      <span className="mx-1.5 text-muted-foreground">•</span>
                      <span className="font-mono text-muted-foreground">{(summary.durationMs / 1000).toFixed(1)}s</span>
                    </div>
                    <Link
                      href={`/runs/${runSessionId}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-gremlin-400 hover:underline"
                    >
                      {t('studio.viewInRuns')} <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {summary.hasExcel && (
                      <a
                        href={`${API_BASE}/studio/${runSessionId}/report.xls`}
                        className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2.5 py-1 text-xs hover:bg-surface-hover"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                        Excel
                      </a>
                    )}
                    {summary.hasPdf && (
                      <a
                        href={`${API_BASE}/studio/${runSessionId}/report.pdf`}
                        className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2.5 py-1 text-xs hover:bg-surface-hover"
                      >
                        <FileText className="w-3.5 h-3.5 text-red-400" />
                        PDF
                      </a>
                    )}
                    {summary.hasVideo && (
                      <a
                        href={`${API_BASE}/studio/${runSessionId}/video`}
                        className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-raised px-2.5 py-1 text-xs hover:bg-surface-hover"
                      >
                        <Video className="w-3.5 h-3.5 text-blue-400" />
                        Video
                      </a>
                    )}
                    {failedCount > 0 && (
                      <button
                        type="button"
                        onClick={handleFixFailedViaChat}
                        className="ml-auto inline-flex items-center gap-1 rounded bg-red-500/15 border border-red-500/30 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-500/25"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        {t('studio.fixViaChat')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Live Execution Logs */}
              <div className="flex-1 min-h-[120px] rounded-md border border-surface-border bg-surface-card p-2.5 overflow-y-auto font-mono text-[11px] space-y-1">
                {runLogs.length === 0 ? (
                  <div className="text-muted-foreground">Menunggu log eksekusi...</div>
                ) : (
                  runLogs.map((log) => (
                    <div
                      key={log.id}
                      className={
                        log.kind.includes('fail')
                          ? 'text-red-400'
                          : log.kind.includes('pass')
                            ? 'text-emerald-400'
                            : 'text-foreground/90'
                      }
                    >
                      <span>{log.title}</span>
                      {log.durationMs !== undefined && (
                        <span className="ml-2 text-muted-foreground">({log.durationMs}ms)</span>
                      )}
                      {log.detail && <div className="pl-3 text-red-300/90">{log.detail}</div>}
                    </div>
                  ))
                )}
                <div ref={logEndRef} />
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Fullscreen Live Analysis / Live Run Popup Modal */}
      {liveModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setLiveModalOpen(false)}
        >
          <div
            className="w-full max-w-6xl h-[90vh] rounded-xl border border-surface-border bg-background flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-surface-border bg-surface-card">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    generating || runStatus === 'running' ? 'bg-gremlin-500 animate-pulse' : 'bg-emerald-400'
                  }`}
                />
                <span className="text-sm font-semibold truncate">
                  {generating
                    ? t('studio.modalAnalysisTitle')
                    : runStatus === 'running'
                      ? `${t('studio.modalRunTitle')} — ${activeRunningFilename || 'Playwright'}`
                      : t('studio.modalPreviewTitle')}
                </span>
                <span className="rounded border border-surface-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {viewport}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {runStatus === 'running' && (
                  <button
                    type="button"
                    onClick={handleStopRun}
                    className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop Run
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLiveModalOpen(false)}
                  className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-surface-hover"
                >
                  <X className="w-4 h-4" />
                  {t('studio.modalClose')}
                </button>
              </div>
            </div>

            {/* File Queue / Analysis Phase Strip */}
            <div className="px-4 py-2 border-b border-surface-border bg-surface flex flex-wrap items-center gap-2">
              {generating ? (
                <div className="flex items-center gap-2 text-xs text-gremlin-400 font-mono">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{genPhaseText || 'Sedang menganalisa aplikasi...'}</span>
                </div>
              ) : (
                (runQueueFilenames.length > 0 ? runQueueFilenames : scripts.map((s) => s.filename)).map((fn) => {
                  const matched = scripts.find((s) => s.filename === fn);
                  const st = matched ? scriptStatuses[matched.id] || 'idle' : 'idle';
                  const isCurrent = activeRunningFilename === fn;
                  return (
                    <div
                      key={fn}
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[11px] transition-all ${
                        isCurrent
                          ? 'border-gremlin-500 bg-gremlin-500/15 text-foreground'
                          : st === 'pass'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                            : st === 'fail'
                              ? 'border-red-500/30 bg-red-500/10 text-red-400'
                              : 'border-surface-border bg-surface-raised text-muted-foreground'
                      }`}
                    >
                      {isCurrent ? (
                        <Loader2 className="w-3 h-3 animate-spin text-gremlin-400" />
                      ) : st === 'pass' ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      ) : st === 'fail' ? (
                        <XCircle className="w-3 h-3 text-red-400" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-muted-foreground/40" />
                      )}
                      <span>{fn}</span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Main Large Browser Canvas + Live Log Side Panel */}
            <div className="flex-1 min-h-0 grid grid-cols-12">
              <div className="col-span-12 lg:col-span-8 bg-black flex items-center justify-center p-2 min-h-0">
                {generating && genStage === 'codegen' ? (
                  <div className="text-center text-xs text-muted-foreground space-y-3 max-w-md px-6">
                    <div className="w-12 h-12 rounded-full bg-gremlin-500/15 border border-gremlin-500/30 flex items-center justify-center mx-auto">
                      <Sparkles className="w-6 h-6 text-gremlin-400 animate-pulse" />
                    </div>
                    <div className="text-sm font-semibold text-foreground">
                      ✓ Scan Browser Selesai — AI Menyusun Script Playwright
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {genPhaseText || 'Menyusun file .spec.ts untuk seluruh fitur yang terdeteksi...'} ({genElapsedSec}s)
                    </p>
                  </div>
                ) : generating && genFrameUrl && genFrameOk ? (
                  <img src={genFrameUrl} alt="Live Analysis Chromium" className="max-w-full max-h-full object-contain rounded" />
                ) : frameUrl ? (
                  <img src={frameUrl} alt="Live Run Chromium" className="max-w-full max-h-full object-contain rounded" />
                ) : (
                  <div className="text-center text-xs text-muted-foreground space-y-2">
                    <Monitor className="w-10 h-10 mx-auto opacity-40" />
                    <p>Menunggu frame Live Chromium...</p>
                  </div>
                )}
              </div>

              <div className="col-span-12 lg:col-span-4 border-t lg:border-t-0 lg:border-l border-surface-border bg-surface-card p-3 overflow-y-auto font-mono text-[11px] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground pb-1 border-b border-surface-border">
                  {generating ? 'Log Analisa Live' : 'Log Eksekusi Live'}
                </div>
                {generating ? (
                  <div className="whitespace-pre-wrap text-foreground/90 leading-relaxed">
                    {messages[messages.length - 1]?.content || genPhaseText}
                  </div>
                ) : runLogs.length === 0 ? (
                  <div className="text-muted-foreground">Menunggu log eksekusi...</div>
                ) : (
                  runLogs.map((log) => (
                    <div
                      key={log.id}
                      className={
                        log.kind.includes('fail')
                          ? 'text-red-400'
                          : log.kind.includes('pass')
                            ? 'text-emerald-400'
                            : 'text-foreground/90'
                      }
                    >
                      <span>{log.title}</span>
                      {log.durationMs !== undefined && (
                        <span className="ml-2 text-muted-foreground">({log.durationMs}ms)</span>
                      )}
                      {log.detail && <div className="pl-3 text-red-300/90">{log.detail}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ExplorerFileRow({
  file,
  active,
  tagged,
  status,
  onSelect,
  onToggleTag,
}: {
  file: StudioScriptFile;
  active: boolean;
  tagged: boolean;
  status: 'idle' | 'generating' | 'running' | 'pass' | 'fail';
  onSelect: () => void;
  onToggleTag: () => void;
}) {
  return (
    <div
      className={`group flex items-center justify-between gap-1 rounded px-2 py-1 transition ${
        active
          ? 'bg-surface-raised border border-surface-border text-foreground'
          : 'text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground'
      }`}
    >
      <button type="button" onClick={onSelect} className="flex items-center gap-1.5 min-w-0 flex-1 text-left">
        <FileCode2 className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{file.filename}</span>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        {status === 'generating' || status === 'running' ? (
          <Loader2 className="w-3 h-3 animate-spin text-gremlin-400" />
        ) : status === 'pass' ? (
          <span className="text-[10px] text-emerald-400">PASS</span>
        ) : status === 'fail' ? (
          <span className="text-[10px] text-red-400">FAIL</span>
        ) : null}

        <button
          type="button"
          onClick={onToggleTag}
          title={tagged ? 'Hapus tag dari chat' : 'Tag file ke chatbox perbaikan (@)'}
          className={`rounded px-1 py-0.5 text-[10px] transition ${
            tagged
              ? 'bg-gremlin-500/20 text-gremlin-400'
              : 'opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground'
          }`}
        >
          @
        </button>
      </div>
    </div>
  );
}

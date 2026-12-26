'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type Lang = 'id' | 'en';

const STORAGE_KEY = 'gremlin_lang';

const dict = {
  id: {
    // Common
    'common.loading': 'Memuat...',
    'common.online': 'Online',
    'common.logout': 'Keluar',
    'common.back': 'Kembali',
    'common.save': 'Simpan',
    'common.cancel': 'Batal',
    'common.delete': 'Hapus',
    'common.copy': 'Salin',
    'common.copied': 'Tersalin!',
    'common.download': 'Unduh',
    'common.refresh': 'Muat Ulang',
    'common.close': 'Tutup',
    'common.checkingSession': 'Memeriksa sesi Gremlin...',

    // Sidebar Sections & Items
    'nav.section.overview': 'Ringkasan',
    'nav.section.governance': 'Tata Kelola',
    'nav.section.testing': 'Pengujian',
    'nav.section.intelligence': 'Inteligensi',
    'nav.dashboard': 'Dashboard',
    'nav.newTest': 'Test Baru',
    'nav.studio': 'Chatbot QA Studio',
    'nav.manual': 'Manual Builder',
    'nav.scope': 'Scope & Izin',
    'nav.discovery': 'Discovery & Map',
    'nav.testCases': 'Test Cases',
    'nav.bugs': 'Bug Tracker',
    'nav.runs': 'Riwayat Run',
    'nav.projects': 'Projects',
    'nav.repoAudit': 'Repo Audit',
    'nav.reports': 'Laporan & KPI',
    'nav.openApi': 'Open API',
    'nav.demoApp': 'Demo App',
    'nav.collapse': 'Kecilkan Sidebar',

    // Login Page
    'login.title': 'Masuk ke Gremlin',
    'login.registerTitle': 'Buat Akun Baru',
    'login.subtitle': 'Gunakan email dan password akun Gremlin Anda.',
    'login.registerSubtitle': 'Daftar akun tim QA untuk mulai mengelola pengujian.',
    'login.tabLogin': 'Masuk',
    'login.tabRegister': 'Daftar',
    'login.nameLabel': 'Nama Lengkap',
    'login.namePlaceholder': 'Tim QA Gremlin',
    'login.emailLabel': 'Email',
    'login.passwordLabel': 'Password',
    'login.submitLogin': 'Masuk ke Workspace',
    'login.submitRegister': 'Daftar & Masuk',
    'login.submitting': 'Memproses...',
    'login.heroEyebrow': 'Autonomous QA Engineering',
    'login.heroTitle1': 'Rilis lebih cepat.',
    'login.heroTitle2': 'Biarkan Gremlin ',
    'login.heroTitleHighlight': 'mengujinya',
    'login.heroTitle3': ' lebih dulu.',
    'login.heroDesc':
      'Tulis satu prompt untuk menghasilkan skenario E2E, chaos testing, bukti video, dan script Playwright yang siap dipasang di CI/CD.',

    // New Test (Home /)
    'newTest.badge': 'AI Analisa & Generate Script • Zero-AI Replay',
    'newTest.title': 'Mulai Pengujian Baru',
    'newTest.subtitlePrefix': 'Pilih mode ',
    'newTest.subtitleAi': 'AI',
    'newTest.subtitleMid': ' untuk analisa otomatis & generate script Playwright, atau ',
    'newTest.subtitleManual': 'Manual',
    'newTest.subtitleSuffix': ' untuk input aksi langkah demi langkah.',
    'newTest.aiTab': 'AI Mode',
    'newTest.manualTab': 'Manual Mode',
    'newTest.targetUrl': 'Target URL',
    'newTest.promptLabel': 'Prompt Pengujian',
    'newTest.promptHint': 'Sertakan email/password di prompt jika perlu login',
    'newTest.promptPlaceholder':
      'Contoh: Analisa semua fitur di web ini, login pakai user@mail.com / rahasia123, lalu buat test case & script E2E untuk CRUD project.',
    'newTest.defaultPrompt':
      'Analisa seluruh fitur utama aplikasi, uji login (jika ada), lalu buat script Playwright E2E per fitur.',
    'newTest.viewportLabel': 'Viewport Target',
    'newTest.platformLabel': 'Pilih Platform / Viewport',
    'newTest.aiSubmit': 'Kirim & Analisa ke Chatbot Studio',
    'newTest.aiSubmitting': 'Membuat Task & Membuka Studio...',
    'newTest.manualSubmit': 'Mulai Manual Test',
    'newTest.manualSubmitting': 'Menyiapkan Live Chromium...',
    'newTest.errUrl': 'Target URL wajib diisi.',
    'newTest.errPrompt': 'Prompt pengujian wajib diisi.',

    // Chatbot QA Studio
    'studio.title': 'Chatbot QA Studio',
    'studio.newPrompt': 'Prompt Baru',
    'studio.liveFullscreen': 'Live Fullscreen',
    'studio.history': 'Riwayat',
    'studio.historyTitle': 'Riwayat Chatbot QA Studio',
    'studio.historyEmpty': 'Belum ada riwayat sesi Studio.',
    'studio.stopRun': 'Stop Run',
    'studio.runAll': 'Run All',
    'studio.runFile': 'Run File',
    'studio.explorer': 'Explorer',
    'studio.newFile': 'Baru',
    'studio.zeroAiReplay': 'Zero-AI Replay',
    'studio.chatHeader': 'AI QA Analyst & Chat',
    'studio.analyzing': 'Menganalisa...',
    'studio.inspectingBrowser': 'AI sedang inspect browser',
    'studio.writingScripts': 'Scan selesai — AI sedang menyusun script .spec.ts',
    'studio.enlarge': 'Perbesar',
    'studio.processing': 'Memproses...',
    'studio.tagFile': 'Tag File',
    'studio.tagHint': 'Tag file agar AI fokus & hemat token',
    'studio.defaultContext': 'Default konteks:',
    'studio.chatPlaceholder':
      'Minta revisi ke AI (ketik @ untuk tag file)... mis: tambahin validasi form kosong',
    'studio.codeEditor': 'Code Editor',
    'studio.liveRun': 'Live Run',
    'studio.lines': 'baris',
    'studio.accept': 'Terima',
    'studio.dismiss': 'Tutup',
    'studio.execQueueTitle': 'Eksekusi File (Zero-AI)',
    'studio.statusDone': 'Selesai',
    'studio.statusReady': 'Siap',
    'studio.liveChromium': 'Live Chromium',
    'studio.fullscreen': 'Fullscreen',
    'studio.liveIdleHint': 'Klik Run All atau Run File untuk menjalankan script tanpa AI.',
    'studio.viewInRuns': 'Lihat di Runs',
    'studio.fixViaChat': 'Perbaiki via Chat (@file)',
    'studio.waitingLogs': 'Menunggu log eksekusi...',
    'studio.modalAnalysisTitle': 'Live Analysis — AI Inspecting Browser',
    'studio.modalRunTitle': 'Live Zero-AI Run',
    'studio.modalPreviewTitle': 'Live Chromium Preview',
    'studio.modalClose': 'Tutup (Esc)',
    'studio.modalScanDoneTitle': '✓ Scan Browser Selesai — AI Menyusun Script Playwright',
    'studio.modalLogAnalysis': 'Log Analisa Live',
    'studio.modalLogRun': 'Log Eksekusi Live',
    'studio.modalWaitingFrame': 'Menunggu frame Live Chromium...',
    'studio.loadingSession': 'Memuat sesi Studio...',
    'studio.notFound': 'Sesi Studio tidak ditemukan.',
    'studio.backToNewTest': 'Kembali ke Test Baru',

    // Manual Builder
    'manual.finishBtn': 'Selesaikan & Buat Hasil',
    'manual.finishingBtn': 'Menyusun Hasil...',
    'manual.fullReport': 'Laporan Lengkap',
    'manual.resultBadge': 'Hasil Sesi Manual',
    'manual.stepsRecorded': 'langkah terekam',
    'manual.copySpec': 'Salin Playwright Spec',
    'manual.downloadSpec': 'Unduh Spec',
    'manual.closedNotice': 'Sesi manual sudah ditutup. Browser Chromium telah dimatikan dan hasil telah disimpan.',
    'manual.openFullReport': 'Buka laporan lengkap',
    'manual.resultsAndRec': 'Hasil & Rekaman',
    'manual.startingChromium': 'Chromium sedang menyala...',

    // Runs & Dashboard & Other Pages
    'runs.title': 'Riwayat Pengujian (Runs)',
    'runs.subtitle': 'Pantau status pengujian, bukti video, laporan Excel/PDF, dan script Playwright.',
    'runs.newTest': 'Test Baru',
    'runs.empty': 'Belum ada riwayat pengujian.',
    'dashboard.title': 'Dashboard QA',
    'dashboard.subtitle': 'Ringkasan kesehatan aplikasi, riwayat eksekusi, dan temuan bug terbaru.',
    'apiKeys.title': 'Open API & API Keys',
    'apiKeys.subtitle': 'Kelola API Key untuk integrasi CI/CD, Telegram Bot, dan AI Agent eksternal.',

    // Repo Audit
    'repoAudit.title': 'Repo Security & Code Audit',
    'repoAudit.subtitle': 'Pilih project, periksa struktur kode, temukan vulnerability OWASP/Secrets, dan dapatkan saran perbaikan kode.',
    'repoAudit.selectProjectLabel': 'Pilih Project',
    'repoAudit.selectProjectPlaceholder': 'Pilih project...',
    'repoAudit.searchProject': 'Cari nama atau URL project...',
    'repoAudit.noProjectFound': 'Project tidak ditemukan — klik + New Project di atas',
    'repoAudit.newProjectBtn': '+ New Project',
    'repoAudit.newProjectTitle': 'Buat Project Baru di Tempat',
    'repoAudit.projectName': 'Nama Project',
    'repoAudit.saveProject': 'Simpan Project',
    'repoAudit.repoUrlLabel': 'Repository URL / Path Lokal',
    'repoAudit.searchBranch': 'Cari atau ketik nama branch...',
    'repoAudit.auditScopeLabel': 'Fokus Audit',
    'repoAudit.searchScope': 'Cari fokus audit...',
    'repoAudit.tokenLabel': 'Access Token (Opsional untuk Private Repo)',
    'repoAudit.submitBtn': 'Mulai Repo Audit',
    'repoAudit.submitting': 'Memulai Audit Repository...',
    'repoAudit.historyTitle': 'Riwayat Repo Audit',
    'repoAudit.filterProject': 'Filter berdasarkan Project...',
    'repoAudit.emptyHistory': 'Belum ada riwayat audit repository.',
    'repoAudit.errProjectName': 'Nama project wajib diisi.',
    'repoAudit.errProjectRequired': 'Silakan pilih atau buat project terlebih dahulu.',
    'repoAudit.errRepoUrlRequired': 'Repository URL wajib diisi.',
  },
  en: {
    // Common
    'common.loading': 'Loading...',
    'common.online': 'Online',
    'common.logout': 'Logout',
    'common.back': 'Back',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.copy': 'Copy',
    'common.copied': 'Copied!',
    'common.download': 'Download',
    'common.refresh': 'Refresh',
    'common.close': 'Close',
    'common.checkingSession': 'Checking Gremlin session...',

    // Sidebar Sections & Items
    'nav.section.overview': 'Overview',
    'nav.section.governance': 'Governance',
    'nav.section.testing': 'Testing',
    'nav.section.intelligence': 'Intelligence',
    'nav.dashboard': 'Dashboard',
    'nav.newTest': 'New Test',
    'nav.studio': 'Chatbot QA Studio',
    'nav.manual': 'Manual Builder',
    'nav.scope': 'Scope & Auth',
    'nav.discovery': 'Discovery & Map',
    'nav.testCases': 'Test Cases',
    'nav.bugs': 'Bug Tracker',
    'nav.runs': 'Runs',
    'nav.projects': 'Projects',
    'nav.repoAudit': 'Repo Audit',
    'nav.reports': 'Reports & KPI',
    'nav.openApi': 'Open API',
    'nav.demoApp': 'Demo App',
    'nav.collapse': 'Collapse Sidebar',

    // Login Page
    'login.title': 'Sign in to Gremlin',
    'login.registerTitle': 'Create New Account',
    'login.subtitle': 'Use your Gremlin account email and password.',
    'login.registerSubtitle': 'Register a QA team account to start managing tests.',
    'login.tabLogin': 'Sign In',
    'login.tabRegister': 'Register',
    'login.nameLabel': 'Full Name',
    'login.namePlaceholder': 'Gremlin QA Team',
    'login.emailLabel': 'Email',
    'login.passwordLabel': 'Password',
    'login.submitLogin': 'Sign in to Workspace',
    'login.submitRegister': 'Register & Sign In',
    'login.submitting': 'Processing...',
    'login.heroEyebrow': 'Autonomous QA Engineering',
    'login.heroTitle1': 'Ship faster.',
    'login.heroTitle2': 'Let Gremlin ',
    'login.heroTitleHighlight': 'break',
    'login.heroTitle3': ' it first.',
    'login.heroDesc':
      'Write a single prompt to generate E2E scenarios, chaos tests, video evidence, and CI/CD-ready Playwright scripts.',

    // New Test (Home /)
    'newTest.badge': 'AI Analysis & Script Generator • Zero-AI Replay',
    'newTest.title': 'Start a New Test',
    'newTest.subtitlePrefix': 'Choose ',
    'newTest.subtitleAi': 'AI',
    'newTest.subtitleMid': ' mode for automatic analysis & Playwright script generation, or ',
    'newTest.subtitleManual': 'Manual',
    'newTest.subtitleSuffix': ' mode to record actions step by step.',
    'newTest.aiTab': 'AI Mode',
    'newTest.manualTab': 'Manual Mode',
    'newTest.targetUrl': 'Target URL',
    'newTest.promptLabel': 'Testing Prompt',
    'newTest.promptHint': 'Include email/password in the prompt if login is required',
    'newTest.promptPlaceholder':
      'Example: Analyze all features in this app, sign in with user@mail.com / secret123, then generate E2E test cases & Playwright scripts for project CRUD.',
    'newTest.defaultPrompt':
      'Analyze all core application features, test login (if present), and generate Playwright E2E scripts per feature.',
    'newTest.viewportLabel': 'Target Viewport',
    'newTest.platformLabel': 'Select Platform / Viewport',
    'newTest.aiSubmit': 'Send & Analyze in Chatbot Studio',
    'newTest.aiSubmitting': 'Creating Task & Opening Studio...',
    'newTest.manualSubmit': 'Start Manual Test',
    'newTest.manualSubmitting': 'Launching Live Chromium...',
    'newTest.errUrl': 'Target URL is required.',
    'newTest.errPrompt': 'Testing prompt is required.',

    // Chatbot QA Studio
    'studio.title': 'Chatbot QA Studio',
    'studio.newPrompt': 'New Prompt',
    'studio.liveFullscreen': 'Live Fullscreen',
    'studio.history': 'History',
    'studio.historyTitle': 'Chatbot QA Studio History',
    'studio.historyEmpty': 'No Studio sessions yet.',
    'studio.stopRun': 'Stop Run',
    'studio.runAll': 'Run All',
    'studio.runFile': 'Run File',
    'studio.explorer': 'Explorer',
    'studio.newFile': 'New',
    'studio.zeroAiReplay': 'Zero-AI Replay',
    'studio.chatHeader': 'AI QA Analyst & Chat',
    'studio.analyzing': 'Analyzing...',
    'studio.inspectingBrowser': 'AI is inspecting browser',
    'studio.writingScripts': 'Scan complete — AI is writing .spec.ts scripts',
    'studio.enlarge': 'Expand',
    'studio.processing': 'Processing...',
    'studio.tagFile': 'Tag File',
    'studio.tagHint': 'Tag files so AI stays focused & saves tokens',
    'studio.defaultContext': 'Default context:',
    'studio.chatPlaceholder':
      'Ask AI to revise (type @ to tag a file)... e.g. add empty form validation',
    'studio.codeEditor': 'Code Editor',
    'studio.liveRun': 'Live Run',
    'studio.lines': 'lines',
    'studio.accept': 'Accept',
    'studio.dismiss': 'Dismiss',
    'studio.execQueueTitle': 'File Execution Queue (Zero-AI)',
    'studio.statusDone': 'Done',
    'studio.statusReady': 'Ready',
    'studio.liveChromium': 'Live Chromium',
    'studio.fullscreen': 'Fullscreen',
    'studio.liveIdleHint': 'Click Run All or Run File to execute scripts without AI.',
    'studio.viewInRuns': 'View in Runs',
    'studio.fixViaChat': 'Fix via Chat (@file)',
    'studio.waitingLogs': 'Waiting for execution logs...',
    'studio.modalAnalysisTitle': 'Live Analysis — AI Inspecting Browser',
    'studio.modalRunTitle': 'Live Zero-AI Run',
    'studio.modalPreviewTitle': 'Live Chromium Preview',
    'studio.modalClose': 'Close (Esc)',
    'studio.modalScanDoneTitle': '✓ Browser Scan Complete — AI Writing Playwright Scripts',
    'studio.modalLogAnalysis': 'Live Analysis Log',
    'studio.modalLogRun': 'Live Execution Log',
    'studio.modalWaitingFrame': 'Waiting for Live Chromium frame...',
    'studio.loadingSession': 'Loading Studio session...',
    'studio.notFound': 'Studio session not found.',
    'studio.backToNewTest': 'Back to New Test',

    // Manual Builder
    'manual.finishBtn': 'Finish & Generate Report',
    'manual.finishingBtn': 'Generating Report...',
    'manual.fullReport': 'Full Report',
    'manual.resultBadge': 'Manual Session Result',
    'manual.stepsRecorded': 'steps recorded',
    'manual.copySpec': 'Copy Playwright Spec',
    'manual.downloadSpec': 'Download Spec',
    'manual.closedNotice': 'Manual session closed. Chromium has been stopped and results are saved.',
    'manual.openFullReport': 'Open full report',
    'manual.resultsAndRec': 'Results & Recording',
    'manual.startingChromium': 'Starting Chromium...',

    // Runs & Dashboard & Other Pages
    'runs.title': 'Test Runs History',
    'runs.subtitle': 'Track test execution status, video evidence, Excel/PDF reports, and Playwright scripts.',
    'runs.newTest': 'New Test',
    'runs.empty': 'No test runs yet.',
    'dashboard.title': 'QA Dashboard',
    'dashboard.subtitle': 'Overview of application health, execution history, and recent bug findings.',
    'apiKeys.title': 'Open API & API Keys',
    'apiKeys.subtitle': 'Manage API keys for CI/CD pipelines, Telegram Bots, and external AI Agents.',

    // Repo Audit
    'repoAudit.title': 'Repo Security & Code Audit',
    'repoAudit.subtitle': 'Select a project, inspect code structure, detect OWASP/Secret vulnerabilities, and get code fix suggestions.',
    'repoAudit.selectProjectLabel': 'Select Project',
    'repoAudit.selectProjectPlaceholder': 'Select a project...',
    'repoAudit.searchProject': 'Search project name or URL...',
    'repoAudit.noProjectFound': 'No project found — click + New Project above',
    'repoAudit.newProjectBtn': '+ New Project',
    'repoAudit.newProjectTitle': 'Create New Project Inline',
    'repoAudit.projectName': 'Project Name',
    'repoAudit.saveProject': 'Save Project',
    'repoAudit.repoUrlLabel': 'Repository URL / Local Path',
    'repoAudit.searchBranch': 'Search or type branch name...',
    'repoAudit.auditScopeLabel': 'Audit Scope',
    'repoAudit.searchScope': 'Search audit scope...',
    'repoAudit.tokenLabel': 'Access Token (Optional for Private Repo)',
    'repoAudit.submitBtn': 'Start Repo Audit',
    'repoAudit.submitting': 'Starting Repository Audit...',
    'repoAudit.historyTitle': 'Repo Audit History',
    'repoAudit.filterProject': 'Filter by Project...',
    'repoAudit.emptyHistory': 'No repository audits yet.',
    'repoAudit.errProjectName': 'Project name is required.',
    'repoAudit.errProjectRequired': 'Please select or create a project first.',
    'repoAudit.errRepoUrlRequired': 'Repository URL is required.',
  },
} as const;

export type TranslationKey = keyof typeof dict.id;

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'id',
  setLang: () => {},
  t: (key) => dict.id[key],
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('id');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'id') {
        setLangState(saved);
        document.documentElement.lang = saved;
      }
    } catch {}
  }, []);

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {}
  };

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t: (key: TranslationKey) => dict[lang][key] ?? dict.id[key] ?? key,
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

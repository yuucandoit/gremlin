# Changelog

Semua perubahan penting pada proyek **Gremlin** dicatat di dokumen ini.

Format mengacu pada [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

### Added — Full shadcn/ui Design System & One-Prompt QA Task Generator
- **Full shadcn/ui Theme & Primitives (`apps/web`)**:
  - Konfigurasi semantic HSL tokens di `apps/web/src/app/globals.css`, `apps/web/tailwind.config.js`, dan helper `cn()` di `apps/web/src/lib/utils.ts`.
  - Komponen UI primitives di `apps/web/src/components/ui/`: `Button`, `Card`, `Input`, `Textarea`, `Badge`, `Tabs`, `Label`, `Switch`, dan `Separator`.
  - Refactor tampilan `layout.tsx`, `page.tsx`, `RunForm.tsx`, `/projects`, dan `/projects/[id]` ke gaya shadcn/ui.
- **One-Prompt Mode & Auto-Generate Full QA Tasks**:
  - Generator backend `apps/api/src/agent/onePromptGenerator.ts` + endpoint `POST /projects/one-prompt/generate` dan `POST /projects/one-prompt/save`.
  - Mendukung 6 tipe pengujian: `Functional & E2E`, `Exploratory & Chaos`, `API & Contract`, `Visual & Responsive`, `Accessibility & Security`, dan `Full QA Matrix`.
  - Dari 1 prompt + tipe tes, otomatis memecah menjadi task terstruktur (E2E happy path, validasi form, negative/edge case, chaos race condition, dll.) yang bisa dicentang lalu langsung dijalankan (`predefinedScenarios` di `POST /runs` & `loop.ts`) atau disimpan sebagai Test Suite ke Project.

### Added — Plan 1: Core Architecture, Katalon-Style Hierarchy & Functional E2E (v1)
- **Hierarki QA Terstruktur (`Project → Env Profile → Test Case → Test Suite`)**:
  - Skema SQLite baru (`projects`, `env_profiles`, `test_objects`, `datasets`, `test_cases`, `test_suites`, `test_suite_cases`) dan kolom relasi opsional pada `runs` (`apps/api/src/db/schema.sql`, `apps/api/src/db/migrate.ts`).
  - Repository CRUD lengkap + CSV parser (`apps/api/src/db/repo/projects.ts`) dan REST API `/projects` (`apps/api/src/routes/projects.ts`).
  - Shared TypeScript contracts di `packages/shared/src/projects.ts`.
- **Object Repository & Self-Healing Locators**:
  - Engine `resolveLocatorWithHealing` (`apps/api/src/agent/healing.ts`) yang otomatis melakukan fallback (`primarySelector` → `fallbackSelectors` → heuristik `data-testid`/`aria-label`/`role`/`text`) dan menyimpan selector baru ke `test_objects` (`recordHeal`).
- **Dual-Mode Test Case Editor & Compiler**:
  - Compiler `compileTestCaseToPlaywright` (`apps/api/src/report/codeSync.ts`) untuk menyinkronkan Step Table + Object Repository menjadi kode Playwright TypeScript.
- **Data-Driven Testing (CSV / JSON)**:
  - Runner `executeTestCaseDataDriven` (`apps/api/src/lib/dataRunner.ts`) dengan interpolasi variabel `{{row.col}}` dan `{{env.KEY}}` per iterasi dataset.
- **Web Functional & E2E Actions Lanjutan**:
  - Dukungan `upload_file`, `expect_download`, `handle_dialog`, `drag_and_drop`, `switch_tab`, dan `iframe_action` di `packages/shared/src/actions.ts` dan `apps/api/src/agent/act.ts`.
- **Frontend Workspace (`/projects` & `/projects/[id]`)**:
  - Menu navigasi **Projects** di `apps/web/src/app/layout.tsx`, halaman manajemen project (`apps/web/src/app/projects/page.tsx`), dan workspace Dual-Mode Editor + Object Repository + Dataset Manager + Env Profiles + Test Suites (`apps/web/src/app/projects/[id]/page.tsx`).
- **Automated Unit Tests**:
  - Suite tes baru di `apps/api/tests/projects.test.ts` (total 27 backend unit/integration tests lulus).

### Added — Automatic Auth-First Workflow
- `ensureAuthenticated()` (`apps/api/src/agent/auth.ts`) untuk otomatis login terlebih dahulu sebelum masuk ke target URL tanpa perlu mengisi link halaman login secara manual (otomatis mendeteksi redirect middleware, link *Sign In*, atau rute `/login`).
- Pembaruan `apps/api/src/agent/loop.ts`, `apps/web/src/components/RunForm.tsx`, dan tes di `apps/api/tests/auth.test.ts`.

---

## [0.4.0] - 2026-10-27

### Added
- **Executive QA Bug Summary Card** di halaman detail run (`apps/web/src/app/runs/[id]/page.tsx`) dengan tombol 1-klik **Salin Script Playwright CI/CD**, unduh `.spec.ts`, ringkasan 3 bug teratas, dan toggle sembunyikan layar browser.
- **Mode 1-Klik Auto Bug Hunter** vs **Mode Kustom & Persona** di `apps/web/src/components/RunForm.tsx`.
- Dokumentasi arsitektur & anatomi seluruh kode di `README.md`.

### Fixed
- Mengimpor `detectLoginWall` di `apps/api/src/agent/loop.ts`.
- Mengembalikan SVG loading placeholder (200 OK) pada `/runs/:id/stream/frame` saat Chromium sedang inisialisasi agar tidak memicu error 404 di console browser.

---

## [0.3.0] - 2026-10-27

### Added
- **Pre-Recon Login Wall Check**: Deteksi redirect login sebelum AI melakukan reconnaissance agar skenario disusun pada halaman terautentikasi.
- **Honest Verdict Engine** (`apps/api/src/agent/verdict.ts`): Evaluasi skenario jujur (`passed`, `failed`, `inconclusive`) lengkap dengan checklist `VerdictCheck[]`.
- **3-Path Authentication Architecture**: Upfront credentials, Mid-Run Auth Prompt Modal (countdown 90 detik), dan Manual Playground Login dengan persistensi `storageState`.
- **Pipeline Stage Stepper** 5 tahap di dashboard detail run.

---

## [0.2.0] - 2026-10-26

### Added
- **Plan-Driven Execution & Interactive Scenario Backbone**: AI menyusun skenario uji terstruktur yang dapat ditinjau/diedit QA sebelum eksekusi.
- **Gremlin Playground**: Pause-and-click takeover langsung di live stream Chromium, Component Inspector, steering bahasa alami, dan pencatatan dual-actor (`human` vs `agent`) pada `regression.spec.ts`.
- **Run History Management**: Hapus satu run atau bersihkan seluruh riwayat beserta artefaknya.

---

## [0.1.0] - 2026-10-26

### Added
- Fondasi monorepo **Gremlin** (`Bun 1.4`, `Elysia.js`, `Playwright`, `Next.js 15`, `SQLite`).
- Pipeline **Meta AI Model Suite** (Muse Spark Vision, Muse Code Spec Synthesis, SAM 3.1 Defect Segmentation, dan Heuristic Fallback).
- Live CDP MJPEG Screencast, Virtual Cursor + click ripple, 5 Persona penguji, 4 Telemetry Detectors (`console`, `network`, `deadClick`, `stuck`), dan demo storefront **GlitchMart** (`demo-app/`).

# Changelog

Semua perubahan penting pada proyek **Gremlin** dicatat di dokumen ini.

Format mengacu pada [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

### Added & Hardened — Audit Checklist (`plan/check/01` – `04`)
- **Keamanan Auth & Credential Hygiene (`01-check`)**:
  - **Production Default Admin Guard** (`apps/api/src/db/repo/users.ts`, `apps/web/src/app/login/page.tsx`): Saat `NODE_ENV=production` tanpa `GREMLIN_ADMIN_PASSWORD`, Gremlin tidak lagi meng-seed password lemah `gremlin123` melainkan men-generate password acak kuat sekali pakai, dan tombol *"Isi Akun Default"* disembunyikan di production.
  - **Prompt Password Redaction** (`redactCredentialsFromText` di `apps/api/src/agent/auth.ts`, diterapkan di `onePromptGenerator.ts`, `routes/runs.ts`, dan `routes/openApi.ts`): Password inline pada prompt tetap diekstrak ke memori sesi untuk auto-login, namun di-mask menjadi `[REDACTED]` sebelum masuk ke SQLite `scenarios` atau laporan `.html`/`.md`.
- **CodeSync Dua Arah & Audit Self-Healing (`02-check`)**:
  - Menambahkan `parsePlaywrightCodeToSteps()` (`apps/api/src/report/codeSync.ts`) + endpoint `POST /projects/:id/test-cases/:caseId/sync-from-code` yang melaporkan `unparsedLines` agar kode kustom tidak pernah hilang diam-diam.
  - Proteksi `Custom Code Protected` (`mode: 'code'`) pada `PUT /projects/:id/test-cases/:caseId` dan UI `/projects/[id]` agar edit manual kode Playwright tidak tertimpa saat menyimpan dari Step Table.
  - Tabel SQLite `heal_audit_logs` + `healEvents` di `DataDrivenIterationResult` & tab **Objects** (`/projects/[id]`) untuk mencatat riwayat `originalSelector → newSelector`, `strategy`, dan timestamp.
- **Constrained Queue, Auto-Retention Cleanup & Konsistensi Endpoint (`03-check`)**:
  - `MAX_CONCURRENT_RUNS` (default `2`, range `1–8`) & `runQueue.withBrowserSlot()` (`apps/api/src/lib/queue.ts`, `apps/api/src/lib/dataRunner.ts`) agar Data-Driven Runner ikut berbagi batas concurrency Chromium.
  - Auto-retention cleanup artefak `storage.cleanupOldArtifacts()` (`ARTIFACT_RETENTION_DAYS=14`, `ARTIFACT_MAX_RUNS=100`) dijalankan otomatis saat startup & setiap 6 jam (`apps/api/src/index.ts`), sambil melindungi run aktif.
  - Alias endpoint `GET /runs/:id/evidence` di `apps/api/src/routes/report.ts` agar 100% sinkron dengan Open API `GET /v1/runs/:id/evidence`.
- **Determinisme `regression.spec.ts` & Transparansi LLM vs. Heuristic Fallback (`04-check`)**:
  - Safe quote escaping (`JSON.stringify`) untuk seluruh selector/URL/key dan dukungan penuh 6 aksi E2E lanjutan (`upload_file`, `expect_download`, `handle_dialog`, `drag_and_drop`, `switch_tab`, `iframe_action`) di `apps/api/src/report/exportSpec.ts`.
  - Metadata `aiEngine` (`llm` vs `heuristic_fallback`, nama model, dan `verdictEngine: 'deterministic_checkspec'`) pada `GET /runs/:id/report` (`apps/api/src/report/service.ts`) serta laporan bukti `.html` & `.md` (`apps/api/src/report/evidenceReport.ts`).
  - Total **36 backend unit tests** lulus (`0 fail`) dan `next build` sukses.

### Added — Gremlin Open API (`/v1/*`) & API Key Generator (`/api-keys`)
- **Hashed API Key Management (`api_keys`)**:
  - Skema SQLite `api_keys` (`apps/api/src/db/schema.sql`) dan repository `apiKeysRepo` (`apps/api/src/db/repo/apiKeys.ts`) dengan format key `grm_live_...` yang di-hash SHA-256, pelacakan `lastUsedAt`, granular scopes (`tests:generate`, `runs:write`, `runs:read`, `reports:read`, `projects:read`, `projects:write`), serta aksi **Revoke** dan **Delete**.
  - Endpoint manajemen `/api-keys` (`apps/api/src/routes/apiKeys.ts`) terproteksi sesi login dashboard.
- **Gremlin Open API v1 & OpenAPI 3.0.3 Spec (`apps/api/src/routes/openApi.ts`)**:
  - `GET /v1/openapi.json`: Spesifikasi OpenAPI 3.0.3 untuk Telegram Bot, AI Agent eksternal, Postman, atau Swagger.
  - `POST /v1/tests/generate` & `POST /v1/tests/run`: Generate task pengujian (Functional E2E, Chaos, API, Visual, A11y/Security, Full Matrix) dan jalankan langsung di Chromium dengan `X-API-Key` atau `Authorization: Bearer grm_live_...`.
  - `GET /v1/runs`, `GET /v1/runs/:id`, `GET /v1/runs/:id/report`, `GET /v1/runs/:id/evidence`, `GET /v1/runs/:id/video`, `GET /v1/projects`, dan `POST /v1/projects/:id/test-cases/:caseId/execute`.
- **Halaman Dashboard `/api-keys` (`apps/web/src/app/api-keys/page.tsx`)**:
  - Form generate API Key + pemilihan scopes, banner copy key sekali tampil, tabel daftar key, tombol buka `/v1/openapi.json`, dan snippet siap pakai untuk cURL, Telegram Bot (JS/Bun), dan Python Agent.

### Added — Gremlin Dashboard Login, Video & Evidence Report, Time-Travel Steps & `.env` LLM Loader
- **Dashboard Authentication (`/login`)**:
  - Tabel `users` & `auth_sessions` (`apps/api/src/db/repo/users.ts`), route `/auth/login`, `/auth/register`, `/auth/me`, `/auth/logout` (`apps/api/src/routes/auth.ts`), halaman `/login` (`apps/web/src/app/login/page.tsx`), dan `AuthGate` (`apps/web/src/components/AuthGate.tsx`) dengan default admin auto-seed (`admin@gremlin.local` / `gremlin123`).
- **Rekaman Video & Unduh Laporan Daftar Yang Diuji**:
  - Playwright `recordVideo` (`apps/api/src/agent/loop.ts`, `apps/api/src/lib/storage.ts`) + endpoint `GET /runs/:id/video` (`.webm`) dan `GET /runs/:id/evidence-report?format=html|md|json` (`apps/api/src/report/evidenceReport.ts`, `apps/api/src/routes/report.ts`).
- **Time-Travel Clickable Steps**:
  - Kartu step di `StepTimeline.tsx` dapat diklik untuk menampilkan screenshot & AI reasoning step tersebut di layar utama (`apps/web/src/app/runs/[id]/page.tsx`).
- **Silent Target Auto-Login & Root `.env` LLM Loader**:
  - Menghapus popup *"Form Login Terdeteksi"* dan menu `Manual`; menambahkan `extractCredentialsFromText()` + fallback `TEST_AUTH_USERNAME`/`TEST_AUTH_PASSWORD` di `.env`.
  - Loader root `.env` (`apps/api/src/lib/env.ts`) dan penggantian seluruh referensi Meta Muse / SAM 3.1 ke `LLM_BASE_URL`, `LLM_API_KEY`, dan `LLM_MODEL` dari `.env`.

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

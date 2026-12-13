# 👾 Gremlin

<p align="center">
  <img src="./gremlin.jpeg" alt="Gremlin Autonomous AI QA Agent" width="640" style="border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.5);" />
</p>

<p align="center">
  <strong>One-Prompt Autonomous AI QA, Functional E2E &amp; Chaos Testing Platform</strong><br />
  <em>Tulis 1 prompt, generate seluruh skenario pengujian, jalankan otonom di Chromium, unduh bukti video + laporan daftar yang diuji, dan ekspor script Playwright siap CI/CD.</em>
</p>

<p align="center">
  <a href="#-fitur-utama">Fitur Utama</a> •
  <a href="#-arsitektur-llm-openaicompatible">Konfigurasi LLM</a> •
  <a href="#-alur-eksekusi-end-to-end">Alur Eksekusi</a> •
  <a href="#-anatomi-kode-monorepo">Anatomi Kode</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-menjalankan-test-suite">Testing</a>
</p>

---

## ✨ Fitur Utama

### 1. One-Prompt QA Task Generator & Full shadcn/ui Dashboard
- Cukup masukkan **Target URL**, pilih **Tipe Pengujian**, dan tulis **1 Prompt**:
  - **Functional & E2E**: E2E Happy Path, Form & Input Validation, Auth/Session E2E, Negative & Edge Cases.
  - **Exploratory & Chaos**: Race-condition double-click, fuzzing emoji/unicode, dead-click hunt.
  - **API & Contract**: Audit panggilan XHR/Fetch, status code `5xx`, dan konsistensi payload JSON.
  - **Visual & Responsive**: Layout Mobile Touch (`390×844`), tombol overlap, teks terpotong.
  - **Accessibility & Security**: Navigasi keyboard murni, kontras WCAG, XSS probe jinak, dan kebocoran auth.
  - **Full QA Matrix**: Gabungan seluruh tipe pengujian sekaligus.
- Task yang di-generate bisa langsung **dijalankan dalam 1 klik** atau **disimpan ke Project** sebagai *Dual-Mode Test Case & Test Suite*.
- Antarmuka dibangun penuh menggunakan **shadcn/ui** (`Card`, `Button`, `Tabs`, `Badge`, `Input`, `Textarea`, `Switch`, `Label`, `Separator`).

### 2. Katalon-Style Project Workspace (`/projects` & `/projects/[id]`)
- **Hierarki QA Terstruktur**: `Project → Env Profile → Object Repository → Datasets → Test Cases → Test Suites`.
- **Dual-Mode Test Case Editor**: Edit menggunakan **Step Table** visual atau langsung di **Playwright Code** dengan sinkronisasi kompilasi otomatis (`codeSync.ts`).
- **Object Repository & Self-Healing Locators**: Jika `primarySelector` berubah/rusak, `resolveLocatorWithHealing` otomatis beralih ke `fallbackSelectors` atau heuristik atribut (`data-testid`, `aria-label`, `role`, `text`) dan memperbarui database secara otomatis.
- **Data-Driven Testing (CSV / JSON)**: Ikat dataset CSV/JSON ke Test Case dan gunakan variabel `{{row.col}}` atau `{{env.KEY}}` untuk menjalankan iterasi otomatis per baris data.
- **Web Functional E2E Lanjutan**: Mendukung `upload_file`, `expect_download`, `handle_dialog`, `drag_and_drop`, `switch_tab`, dan `iframe_action`.

### 3. Time-Travel Clickable Steps & Unduh Bukti Lengkap
- **Clickable Step Timeline**: Klik step mana saja pada daftar *Execution Steps & Audit* untuk langsung melihat screenshot & AI reasoning persis pada step tersebut di layar utama.
- **Unduh Video Bukti (`.webm`)**: Setiap sesi pengujian direkam otomatis oleh Playwright (`GET /runs/:id/video`).
- **Unduh Laporan & Daftar Yang Diuji**:
  - **Laporan HTML (`.html`)** — ringkasan eksekutif, daftar lengkap skenario & kriteria verifikasi, temuan bug, dan audit langkah (siap Print → Save as PDF).
  - **Checklist Markdown (`.md`)** & **JSON (`.json`)** — siap ditempel ke GitHub, Jira, atau Notion.
  - **Playwright Regression Spec (`.spec.ts`)** — 1-klik salin atau unduh script siap jalankan di CI/CD.

### 4. Autentikasi Dashboard Gremlin (`/login`) & Silent Target Auto-Login
- **Proteksi Akses Gremlin (`/login`)**: Sistem Sign In & Register berbasis SQLite (`users`, `auth_sessions`) dengan password hashing `Bun.password` dan session token 7 hari.
  - Akun admin lokal otomatis dibuat saat database kosong: `admin@gremlin.local` / `gremlin123` (bisa dikustom lewat `GREMLIN_ADMIN_EMAIL` & `GREMLIN_ADMIN_PASSWORD` di `.env`).
- **Silent Auto-Login untuk Web Target**:
  - Tanpa popup *"Form Login Terdeteksi"* yang mengganggu.
  - Gremlin otomatis mengenali kredensial uji yang ditulis langsung di dalam prompt (mis. `email: admin@glitchmart.com password: SuperSecret123!`) atau dari `.env` (`TEST_AUTH_USERNAME` & `TEST_AUTH_PASSWORD`), lalu login otomatis sebelum pengujian berjalan (`ensureAuthenticated()`).

### 5. Gremlin Open API (`/v1/*`) & API Key Generator (`/api-keys`)
- **API Key Management**: Generate API key berformat `grm_live_...` (disimpan sebagai hash SHA-256) lengkap dengan granular scopes (`tests:generate`, `runs:write`, `runs:read`, `reports:read`, `projects:read`, `projects:write`), **Revoke**, dan **Delete**.
- **Open API v1 untuk Bot Telegram, AI Agent & CI/CD**:
  - `GET /v1/openapi.json` — Spesifikasi **OpenAPI 3.0.3** lengkap.
  - `POST /v1/tests/generate` & `POST /v1/tests/run` — Generate skenario QA dari 1 prompt dan langsung jalankan di Chromium.
  - `GET /v1/runs/:id`, `GET /v1/runs/:id/report`, `GET /v1/runs/:id/evidence?format=md|html|json`, dan `GET /v1/runs/:id/video`.
  - `GET /v1/projects` & `POST /v1/projects/:id/test-cases/:caseId/execute`.
- Halaman **`/api-keys`** dilengkapi contoh kode integrasi siap pakai untuk **cURL**, **Telegram Bot (JS/Bun)**, dan **Python Agent**.

### 6. Honest Verdict Engine & Runtime Anomaly Detectors
- **Honest Verdict (`verdict.ts`)**: Menghasilkan status jujur `passed`, `failed`, atau `inconclusive` (zero fake passes) beserta checklist `VerdictCheck[]`.
- **4 Detektor Pasif Real-Time**:
  - `console.ts`: Uncaught JS errors & unhandled promise rejections.
  - `network.ts`: HTTP `4xx`/`5xx` & failed fetch requests.
  - `deadClick.ts`: Klik yang menghasilkan 0 mutasi DOM, 0 perubahan URL, dan 0 request jaringan.
  - `stuck.ts`: Deteksi pengulangan state / loop tanpa akhir.

---

## 🧠 Arsitektur LLM (OpenAI-Compatible)

Gremlin menggunakan konfigurasi LLM langsung dari file [`.env`](.env) di root monorepo (dimuat otomatis oleh `apps/api/src/lib/env.ts` meskipun backend dijalankan dari `apps/api`):

| Variabel `.env` | Fungsi |
|---|---|
| `LLM_BASE_URL` | Endpoint OpenAI-compatible (contoh: `https://api.commandcode.ai/provider/v1`, OpenAI, DeepSeek, OpenRouter, Ollama) |
| `LLM_API_KEY` | API key provider LLM Anda |
| `LLM_MODEL` | Nama model aktif (contoh: `deepseek/deepseek-v4.1-flash`) |
| `GREMLIN_ADMIN_EMAIL` / `GREMLIN_ADMIN_PASSWORD` | Kredensial admin default untuk login ke Dashboard Gremlin (`/login`). Di `NODE_ENV=production`, bila password kosong, sistem men-generate password acak sekali pakai (tidak memakai `gremlin123`) |
| `TEST_AUTH_USERNAME` / `TEST_AUTH_PASSWORD` | *(Opsional)* Kredensial uji default untuk auto-login pada web target yang memiliki halaman login |
| `MAX_CONCURRENT_RUNS` | *(Opsional, default `2`)* Batas paralel instance Chromium (berlaku untuk Run Queue & Data-Driven Runner) |
| `ARTIFACT_RETENTION_DAYS` / `ARTIFACT_MAX_RUNS` | *(Opsional, default `14` hari / `100` run)* Batas retensi pembersihan otomatis folder artefak `data/runs/*` |

Jika `LLM_API_KEY` kosong atau endpoint sedang tidak terjangkau, Gremlin otomatis beralih ke **Deterministic Heuristic Fallback Engine**. Status mode AI (`LLM (<model>)` vs `Deterministic Heuristic Fallback`) dan evaluator (`Deterministic CheckSpec`) selalu dicantumkan secara eksplisit di JSON report (`aiEngine`) serta laporan bukti `.html` / `.md`.

---

## 🔄 Alur Eksekusi End-to-End

```mermaid
flowchart TD
    User["👨‍💻 QA / Developer"] -->|Login /login| Auth["🔐 Gremlin Dashboard Auth"]
    Auth --> UI["🖥️ Next.js 15 + shadcn/ui"]
    UI -->|One-Prompt / Auto Hunt / Project Suite| API["⚡ Elysia.js Backend (Bun 1.4)"]
    API --> Queue["⚙️ Run Queue + SQLite WAL"]

    subgraph Execution ["Playwright Chromium Engine"]
        AuthFirst["Silent Auto-Login (Prompt / .env)"]
        Loop["ReAct Loop: Observe -> Decide (LLM) -> Act (Self-Healing)"]
        Detectors["Detectors: Console, Network 5xx, Dead Click, Stuck"]
        Recorder["CDP Live Stream + Video Recorder (.webm) + Trace"]
        AuthFirst --> Loop --> Detectors
        Loop --> Recorder
    end

    Queue --> Execution
    Execution --> Verdict["⚖️ Honest Verdict Engine"]
    Verdict --> Output["📦 Bukti & Hasil\n• Video (.webm)\n• Laporan & List Test (.html / .md)\n• Playwright regression.spec.ts\n• trace.zip"]
    Output --> UI
```

---

## 📂 Anatomi Kode (Monorepo)

```
gremlin/
├── .env / .env.example          # Konfigurasi port, LLM (.env), & auth default
├── CHANGELOG.md                 # Catatan riwayat perubahan fitur
├── packages/
│   └── shared/src/
│       ├── types.ts             # Skema Run, Step, Signal, Finding, Scenario, VerdictCheck
│       ├── actions.ts           # Skema aksi browser (termasuk upload, download, dialog, iframe, dnd)
│       ├── projects.ts          # Skema Project, EnvProfile, TestObject, TestCase, TestSuite, Dataset, One-Prompt
│       ├── checks.ts            # Deterministic CheckSpec contract
│       └── events.ts            # Kontrak Server-Sent Events (SSE)
├── apps/
│   ├── api/                     # Backend Engine (Bun 1.4 + Elysia.js + Playwright + SQLite)
│   │   ├── src/index.ts         # Entrypoint API port 3001 & registrasi route
│   │   ├── src/lib/
│   │   │   ├── env.ts           # Loader root .env (aman untuk --cwd apps/api)
│   │   │   ├── session.ts       # Sesi browser aktif, pause/resume, storageState
│   │   │   ├── dataRunner.ts    # Runner Data-Driven CSV/JSON dengan interpolasi {{row.col}}
│   │   │   ├── queue.ts         # Antrean eksekusi background runs
│   │   │   ├── stream.ts        # CDP screencast MJPEG stream broadcaster
│   │   │   └── storage.ts       # Manajemen artefak (video.webm, screenshots, trace.zip, spec) + auto-retention cleanup
│   │   ├── src/db/
│   │   │   ├── schema.sql       # Tabel runs, steps, signals, findings, scenarios, projects, heal_audit_logs, users, auth_sessions, api_keys
│   │   │   ├── migrate.ts       # Auto-migration runner
│   │   │   └── repo/            # runs.ts, steps.ts, signals.ts, findings.ts, scenarios.ts, projects.ts, users.ts, apiKeys.ts
│   │   ├── src/routes/
│   │   │   ├── auth.ts          # POST /auth/login, /register, /logout, GET /auth/me
│   │   │   ├── apiKeys.ts       # Manajemen API Key (/api-keys) terproteksi sesi dashboard
│   │   │   ├── openApi.ts       # Gremlin Open API v1 (/v1/*) & OpenAPI 3.0.3 spec (/v1/openapi.json)
│   │   │   ├── runs.ts          # CRUD runs, MJPEG stream, scenarios, steering
│   │   │   ├── projects.ts      # CRUD projects, profiles, objects, datasets, test-cases (sync-from-code), suites, one-prompt
│   │   │   ├── report.ts        # GET /runs/:id/report, /video (.webm), /evidence & /evidence-report (.html/.md/.json)
│   │   │   └── events.ts        # GET /runs/:id/events (SSE)
│   │   ├── src/agent/
│   │   │   ├── loop.ts          # Core ReAct Loop + Playwright recordVideo
│   │   │   ├── onePromptGenerator.ts # Generator multi-task QA berdasarkan tipe pengujian & 1 prompt
│   │   │   ├── healing.ts       # Self-Healing Locator engine + heal_audit_logs
│   │   │   ├── auth.ts          # detectLoginWall, ensureAuthenticated, extractCredentialsFromText, redactCredentialsFromText
│   │   │   ├── recon.ts         # Reconnaissance & scenario planning
│   │   │   ├── verdict.ts       # Honest Verdict evaluator
│   │   │   ├── act.ts           # Eksekutor Playwright + aksi E2E lanjutan
│   │   │   ├── observe.ts       # Screenshot & ARIA accessibility snapshot
│   │   │   ├── cursor.ts        # Virtual cursor & click ripple injector
│   │   │   ├── personas.ts      # 5 Persona penguji
│   │   │   └── detectors/       # console.ts, network.ts, deadClick.ts, stuck.ts
│   │   ├── src/llm/client.ts    # Klien LLM OpenAI-compatible berbasis .env + Heuristic fallback
│   │   └── src/report/
│   │       ├── builder.ts       # Agregasi anomali menjadi Finding terstruktur
│   │       ├── evidenceReport.ts# Generator laporan bukti HTML & Markdown (dengan label AI Mode & CheckSpec)
│   │       ├── codeSync.ts      # Compiler dua arah Step Table <-> Playwright Code (dengan proteksi custom code)
│   │       ├── annotator.ts     # Visual defect SVG annotator
│   │       └── exportSpec.ts    # Generator regression.spec.ts (safe escaping + 6 aksi E2E lanjutan)
│   └── web/                     # Frontend Dashboard (Next.js 15 + Tailwind + shadcn/ui)
│       └── src/
│           ├── app/login/       # Halaman Sign In & Register Gremlin
│           ├── app/api-keys/    # Manajemen Open API Keys & Dokumentasi Integrasi Bot/Agent
│           ├── app/page.tsx     # One-Prompt QA Generator, Auto Bug Hunt & Custom Mode
│           ├── app/projects/    # Daftar Project & Katalon-Style Dual-Mode Workspace (/projects/[id])
│           ├── app/runs/        # Riwayat runs & Detail Eksekusi + Time-Travel Steps (/runs/[id])
│           └── components/
│               ├── ui/          # Primitives shadcn/ui (button, card, input, textarea, badge, tabs, switch, label)
│               ├── AuthGate.tsx # Proteksi rute & navbar user/logout
│               ├── RunForm.tsx  # Form One-Prompt, Auto Hunt & Custom Persona
│               ├── LiveBrowserView.tsx # Live Chromium stream & Time-Travel snapshot viewer
│               ├── StepTimeline.tsx    # Timeline step yang dapat diklik untuk preview snapshot
│               ├── ScenarioPlanManager.tsx # Checklist skenario & status verdict jujur
│               └── FindingCard.tsx     # Kartu temuan bug & anotasi visual
└── demo-app/                    # GlitchMart — toko e-commerce demo port 3002 (9 bug terencana)
```

---

## ⚡ Quick Start

### 1. Prasyarat
- **Bun 1.4+** (`bun --version`)
- Chromium binary Playwright:
  ```bash
  bunx playwright install chromium
  ```

### 2. Instalasi & Konfigurasi `.env`
```bash
bun install
cp .env.example .env
```
Sesuaikan `LLM_BASE_URL`, `LLM_API_KEY`, dan `LLM_MODEL` di `.env` sesuai provider LLM Anda.

### 3. Jalankan Layanan (Development)
Jalankan pada 3 terminal terpisah:
```bash
# 1. Demo Storefront GlitchMart (Port 3002)
bun run dev:demo

# 2. Backend API & Agent Engine (Port 3001)
bun run dev:api

# 3. Frontend Dashboard Next.js (Port 3000)
bun run dev:web
```

Buka **[http://localhost:3000](http://localhost:3000)**:
1. Anda akan diarahkan ke `/login`.
2. Klik **"Isi Akun Default"** (`admin@gremlin.local` / `gremlin123`) atau buat akun baru di tab **Register**.
3. Masukkan URL (mis. `http://localhost:3002`), pilih tipe tes (mis. **Functional & E2E**), tulis 1 prompt, lalu klik **Generate & Jalankan Semua Task**.

---

## 🧪 Menjalankan Test Suite

```bash
# Jalankan seluruh unit & integration tests backend
bun test apps/api/tests/auth.test.ts apps/api/tests/projects.test.ts apps/api/tests/verdict.test.ts apps/api/tests/scenarios.test.ts apps/api/tests/playground.test.ts apps/api/tests/compat.test.ts

# Build verifikasi frontend Next.js
bun run --cwd apps/web build
```

---

## 📜 Menjalankan Script Regresi Playwright Hasil Generate

```bash
bunx playwright test data/runs/<RUN_ID>/regression.spec.ts --headed
```

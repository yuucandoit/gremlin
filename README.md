# 👾 Gremlin

<p align="center">
  <img src="./gremlin.jpeg" alt="Gremlin Autonomous AI Agent" width="640" style="border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.5);" />
</p>

<p align="center">
  <strong>Autonomous AI Quality Assurance & Chaos Engineering Agent for Modern Web Applications</strong><br />
  <em>Watches live Chromium execution, reasons visually about user journeys, breaks edge cases, and writes production-ready Playwright regression tests.</em>
</p>

<p align="center">
  <a href="#-kenapa-gremlin-ada-filosofi--value-proposition">Filosofi</a> •
  <a href="#-meta-ai-model-suite-architecture">Meta AI Suite</a> •
  <a href="#-end-to-end-execution-flow-the-life-of-a-run">Alur Eksekusi</a> •
  <a href="#-arsitektur-dan-anatomi-seluruh-kode-codebase-anatomy">Anatomi Kode</a> •
  <a href="#-3-path-authentication-architecture">Autentikasi</a> •
  <a href="#-honest-scenario-planning--verdict-engine">Verdict Engine</a> •
  <a href="#-quick-start">Quick Start</a>
</p>

---

## 💡 Kenapa Gremlin Ada? (Filosofi & Value Proposition)

### Masalah Nyata di Industri QA & Developer
1. **Menulis Test E2E Manual Itu Lambat dan Mahal**: Developer dan QA menghabiskan puluhan jam menulis script Playwright/Cypress dari nol, mencari selector DOM, dan memelihara test yang rapuh (*flaky tests*).
2. **Keterbatasan Monkey Testing Tradisional**: Fuzz testing atau random clicker tidak memahami konteks bisnis. Mereka hanya mengklik sembarangan tanpa tujuan logis (misalnya, tidak tahu cara mengisi form checkout atau mencari tombol diskon).
3. **Jebakan "AI Show-off"**: Banyak aplikasi AI hanya menjadi tontonan *"live streaming clicker"* yang lambat dan membingungkan pengguna tanpa memberikan hasil konkret yang dapat langsung dipakai.

### Solusi Gremlin: Dari Beban Manual Menjadi Hasil Nyata
Gremlin bukan sekadar alat rekam klik. Gremlin adalah **rekan kerja QA otonom** dengan siklus nilai nyata:
```
[ Input URL ] ──▶ [ Autentikasi & Reconnaissance ] ──▶ [ Eksekusi ReAct Otonom ] ──▶ [ Hasil: Laporan Bug + Script Playwright ]
```
- **Bukan Sekadar Nonton**: Output utama Gremlin bukanlah layar streamingnya, melainkan **Executive Bug Report** (ringkasan defect kritis lengkap dengan bukti visual) dan **Executable Playwright Regression Spec** (`regression.spec.ts`) yang siap ditempel langsung ke pipeline CI/CD (GitHub Actions / GitLab CI).
- **Kejujuran Pengujian (*Honest Verdicts*)**: Gremlin tidak memaksakan status lulus jika skenario terhalang. Jika ada bug atau state tidak terpenuhi, Gremlin memberikan status `failed` atau `inconclusive` disertai daftar kriteria verifikasi yang terlanggar.

---

## 🧠 Meta AI Model Suite Architecture

Gremlin menggabungkan model fondasi Meta dengan engine automasi browser headless:

| Model / Komponen | Peran Sistem | Tanggung Jawab & Kemampuan |
|---|---|---|
| **Meta Muse Spark** | **Vision & Action Strategist** | Mengamati screenshot halaman dan snapshot ARIA accessibility tree. Melakukan reconnaissance awal, merumuskan skenario pengujian, dan memutuskan tindakan interaksi (klik, ketik, scroll) berdasarkan persona. |
| **Meta Muse Code** | **Synthesis & Spec Engineering** | Menganalisis anomali runtime (console error, HTTP 500, dead click), menyimpulkan akar penyebab (*root cause*), dan mengompilasi langkah-langkah uji menjadi file tes Playwright standar (`regression.spec.ts`). |
| **Meta SAM 3.1** *(Segment Anything)* | **Visual Defect Segmentation** | Menandai koordinat bounding box elemen rusak, dead click, atau teks terpotong langsung di atas screenshot, menghasilkan layer SVG anotasi visual. |
| **Heuristic Fallback Engine** | **Deterministic Resilience** | Menjamin sistem tetap berjalan 100% tanpa downtime. Jika API LLM timeout, terkena rate-limit, atau offline, engine heuristik mengambil alih navigasi form dan tombol secara deterministik. |

---

## 🔄 End-to-End Execution Flow (The Life of a Run)

Berikut adalah diagram alur data lengkap dari saat pengguna memasukkan URL hingga script regresi dihasilkan:

```mermaid
flowchart TD
    User["👨‍💻 QA / Developer"] -->|Input URL, Kredensial, Persona| UI["🖥️ Next.js 15 Web Dashboard"]
    UI -->|POST /runs| API["⚡ Elysia.js Backend (Bun 1.4)"]
    API -->|Insert Record| DB[(SQLite Database)]
    API -->|Enqueue Run| Queue["⚙️ In-Memory Run Queue"]

    subgraph Phase_1 ["Tahap 1: Navigasi & Cek Auth Wall"]
        Chromium["Headless Chromium (Playwright)"]
        NavCheck{"Redirect ke Login?"}
        PromptModal["Modal Input Kredensial (90s countdown)"]
        SaveAuth["Simpan Cookies / storageState"]
    end

    Queue --> Chromium
    Chromium --> NavCheck
    NavCheck -- Ya & Belum Auth --> PromptModal
    PromptModal --> SaveAuth
    SaveAuth --> Phase_2
    NavCheck -- Tidak / Sudah Auth --> Phase_2

    subgraph Phase_2 ["Tahap 2 & 3: Reconnaissance & Rencana Skenario"]
        ReconVision["Meta Muse Spark: Analisis Visual & DOM"]
        PlanGenerator["Generate Skenario & Kriteria Verifikasi"]
    end

    Phase_2 --> Phase_3

    subgraph Phase_3 ["Tahap 4: Siklus ReAct (Observe - Decide - Act)"]
        Observe["Observe: Snapshot Layar + ARIA Tree"]
        Decide["Decide: LLM Vision / Heuristic"]
        VirtualCursor["Injeksi Kursor Virtual & Animasi Ripple"]
        Act["Act: Playwright Click / Type / Scroll"]
        Detectors["Sensor: Console Error, Network 500, Dead Click"]
        Verdict["Verdict Engine: Evaluasi Kriteria Lulus/Gagal"]

        Observe --> Decide
        Decide --> VirtualCursor
        VirtualCursor --> Act
        Act --> Detectors
        Detectors --> Verdict
    end

    Phase_3 --> Phase_4

    subgraph Phase_4 ["Tahap 5: Laporan Defect & Ekspor Kode"]
        ReportBuilder["Report Builder: Agregasi Temuan"]
        SAMAnnotator["Meta SAM 3.1: Anotasi SVG Defect"]
        SpecExporter["exportRegressionSpec: Generate Playwright Code"]
    end

    Phase_4 --> Artifacts["📁 data/runs/{id}/\n• regression.spec.ts\n• trace.zip\n• screenshots/*.png"]
    Artifacts --> UI
```

---

## 📂 Arsitektur dan Anatomi Seluruh Kode (Codebase Anatomy)

Repositori ini menggunakan struktur monorepo terpadu yang dikelola oleh Bun:

```
gremlin/
├── package.json                 # Konfigurasi workspace monorepo & script orkestrasi
├── bun.lock                     # Lockfile dependensi Bun
├── packages/
│   └── shared/                  # Tipe data bersama (TypeScript contracts)
├── apps/
│   ├── api/                     # Backend server (Elysia.js + Playwright + SQLite)
│   └── web/                     # Frontend dashboard (Next.js 15 App Router)
├── demo-app/                    # GlitchMart (Aplikasi demo dengan 9 bug terencana)
└── data/                        # Penyimpanan lokal SQLite & artefak pengujian (gitignored)
```

---

### 1. `packages/shared/` — Tipe Data Bersama & Kontrak API

Direktori ini mendefinisikan seluruh tipe data TypeScript yang digunakan bersama oleh backend (`apps/api`) dan frontend (`apps/web`), mencegah ketidakcocokan tipe antarmuka (*type mismatch*).

| File | Penjelasan Fungsi |
|---|---|
| [`src/types.ts`](packages/shared/src/types.ts) | **Inti Skema Sistem**: Mendefinisikan interface utama: `Run` (status, viewport, persona), `Step` (tindakan, pemikiran agen, aktor human/agent), `Signal` (anomali runtime), `Finding` (laporan defect terstruktur), `Scenario` (rencana uji), `VerdictCheck` (kriteria kejujuran verifikasi), dan `SAMAnnotation`. |
| [`src/actions.ts`](packages/shared/src/actions.ts) | **Skema Tindakan Agen**: Mendefinisikan discriminated union untuk setiap aksi browser: `click`, `dblclick`, `type`, `press`, `scroll`, `hover`, `wait`, dan `navigate`. |
| [`src/events.ts`](packages/shared/src/events.ts) | **Event SSE**: Kontrak pesan Server-Sent Events real-time (`run:started`, `step:acted`, `signal:detected`, `finding:created`, `run:completed`). |
| [`src/index.ts`](packages/shared/src/index.ts) | Entrypoint ekspor untuk modul `@gremlin/shared`. |

---

### 2. `apps/api/` — Backend Engine (Elysia.js + Bun 1.4 + Playwright)

Backend bertugas mengendalikan browser Chromium, memproses model AI multimodal, mendeteksi anomali runtime, dan menyimpan seluruh log serta artefak.

#### A. Entrypoint & Database (`src/index.ts`, `src/db/`)
- [`src/index.ts`](apps/api/src/index.ts): Inisialisasi server Elysia.js pada port 3001, CORS middleware, registrasi rute REST API, dan aktivasi event bus.
- [`src/cli.ts`](apps/api/src/cli.ts): **CI Runner**. Menjalankan agent tanpa dashboard, menentukan exit code, dan menghasilkan JUnit/SARIF/JSON. Dipanggil lewat `bun run gremlin -- ...`.
- [`src/db/client.ts`](apps/api/src/db/client.ts): Inisialisasi koneksi `bun:sqlite` dengan mode Write-Ahead Logging (WAL) untuk performa tinggi dan konkurensi aman.
- [`src/db/schema.sql`](apps/api/src/db/schema.sql): Skema relasional tabel: `runs`, `steps`, `signals`, `findings`, dan indeks pencarian.
- [`src/db/migrate.ts`](apps/api/src/db/migrate.ts): Eksekutor migrasi otomatis saat server pertama kali dinyalakan.
- [`src/db/repo/`](apps/api/src/db/repo/): Layer akses data (Data Access Objects) untuk operasi CRUD: `runs.ts`, `steps.ts`, `signals.ts`, dan `findings.ts`.

#### B. API Routing (`src/routes/`)
- [`src/routes/runs.ts`](apps/api/src/routes/runs.ts):
  - `POST /runs`: Membuat sesi pengujian baru dan memasukkannya ke antrean.
  - `GET /runs`: Mengambil daftar histori pengujian.
  - `GET /runs/:id`: Mengambil detail run lengkap beserta skenario dan kredensial uji.
  - `GET /runs/:id/stream`: Endpoint MJPEG video stream dari Chrome DevTools Protocol (CDP).
  - `GET /runs/:id/stream/frame`: Mengambil satu frame snapshot JPEG atau SVG placeholder jika browser sedang inisialisasi.
  - `POST /runs/:id/input`: Menerima input interaksi manual pengguna (Playground takeover: klik, ketik, scroll).
  - `POST /runs/:id/auth`: Menerima kredensial login yang dikirimkan pengguna saat terhalang auth wall.
- [`src/routes/manual.ts`](apps/api/src/routes/manual.ts): **Manual Co-Pilot Session API**.
  - `POST /manual`: Membuat run mode `manual` dan meluncurkan Chromium tanpa menjalankan agen otonom.
  - `POST /manual/:id/actions`: Eksekusi satu aksi manusia (`click`, `double_click`, `type`, `press_key`, `scroll`, `hover`, `select`, `navigate`, `wait`) di layar live.
  - `POST /manual/:id/finish`: Menutup browser, menyusun findings dari telemetry, dan menghasilkan `regression.spec.ts`.
  - `GET /manual/:id/status`: Status ringkas sesi manual untuk dashboard.
- [`src/routes/events.ts`](apps/api/src/routes/events.ts): Menyediakan stream Server-Sent Events (SSE) `GET /runs/:id/events` untuk pembaruan dashboard real-time tanpa polling.
- [`src/routes/report.ts`](apps/api/src/routes/report.ts): Menghasilkan ringkasan laporan temuan akhir dan download file `regression.spec.ts`.
- [`src/routes/verify.ts`](apps/api/src/routes/verify.ts): Endpoint `POST /runs/:id/verify` (jalankan ulang + klasifikasi spec) dan `POST /runs/:id/minimize` (minimal repro).
- [`src/routes/ledger.ts`](apps/api/src/routes/ledger.ts): Endpoint regression diff dan triage ledger (`GET /runs/:id/regression`, `GET /ledger`, `PATCH /ledger/:fingerprint`).

#### C. Autonomous Agent Engine (`src/agent/`)
- [`src/agent/loop.ts`](apps/api/src/agent/loop.ts): **Jantung Agen ReAct**. Mengatur alur hidup pengujian: inisialisasi Chromium -> deteksi login wall awal -> reconnaissance fitur -> perumusan skenario -> perulangan langkah (Observe -> Decide -> Act) -> evaluasi verdict -> pembuatan laporan akhir.
- [`src/agent/recon.ts`](apps/api/src/agent/recon.ts): Modul reconnaissance berbasis Meta Muse Spark. Memindai halaman pertama kali, memetakan tombol & alur bisnis, dan menyusun skenario pengujian berbobot risiko.
- [`src/agent/auth.ts`](apps/api/src/agent/auth.ts):
  - `detectLoginWall()`: Mendeteksi apakah URL saat ini adalah halaman login (berdasarkan path `/login`, `/signin`, atau keberadaan input password).
  - `performLogin()`: Mengisi form login secara otomatis di browser menggunakan kredensial yang disediakan, menunggu navigasi, dan menyimpan session kuki/token.
  - `isLoggedIn()`: Memeriksa apakah sesi pengguna saat ini valid.
- [`src/agent/verdict.ts`](apps/api/src/agent/verdict.ts): **Deterministic Honest Verdict Engine**. Mengompilasi `expect` menjadi `CheckSpec` lalu mengeksekusinya secara deterministik. LLM tidak lagi berhak memberi status lulus; hasil `passed`, `failed`, atau `inconclusive` selalu dapat diaudit dari check results.
- [`src/agent/observe.ts`](apps/api/src/agent/observe.ts): Mengambil tangkapan layar beresolusi tinggi, mengekstrak accessibility tree (ARIA snapshot), dan menyaring elemen yang dapat diinteraksi (*actionable elements*).
- [`src/agent/decide.ts`](apps/api/src/agent/decide.ts): Mengemas prompt multimodal berisi visual snapshot + DOM tree + instruksi persona untuk dikirimkan ke model vision.
- [`src/agent/act.ts`](apps/api/src/agent/act.ts): Menerjemahkan instruksi tindakan dari agen menjadi eksekusi Playwright nyata (`click`, `dblclick`, `fill`, `scroll`, `press`).
- [`src/agent/cursor.ts`](apps/api/src/agent/cursor.ts): Menyuntikkan kursor SVG visual dan animasi gelombang riak (*ripple wave*) ke dalam DOM Chromium sehingga aksi otomatis terlihat jelas di live stream.
- [`src/agent/personas.ts`](apps/api/src/agent/personas.ts): Konfigurasi 5 persona pengujian (*Chaos Gremlin*, *Happy Path Shopper*, *Edge Case Skeptic*, *Speed Demon*, *Keyboard Explorer*).
- [`src/agent/guardrails.ts`](apps/api/src/agent/guardrails.ts): Pengaman batas langkah maksimal, timeout sesi, dan pencegah loop tanpa akhir (*stuck detection*).
- [`src/agent/detectors/`](apps/api/src/agent/detectors/): Sensor runtime pasif:
  - `console.ts`: Menangkap unhandled exceptions, JavaScript error, dan console warning.
  - `network.ts`: Mendeteksi HTTP status 4xx/5xx dan API network failure.
  - `deadClick.ts`: Mendeteksi tombol atau elemen yang diklik namun tidak memicu perubahan DOM, URL, maupun panggilan jaringan.
  - `stuck.ts`: Mendeteksi pengulangan aksi pada state halaman yang sama.

#### D. Deterministic Check Engine (`src/checks/`)
- [`src/checks/compiler.ts`](apps/api/src/checks/compiler.ts): Mengubah kriteria `expect` berbahasa natural menjadi `CheckSpec` yang dapat dieksekusi (`no_5xx`, `no_console_error`, `network_count`, `a11y_contrast`, `no_clipped_text`, dan lainnya). Kriteria yang belum bisa dibuktikan menjadi `manual_review`, bukan fake pass.
- [`src/checks/runtime.ts`](apps/api/src/checks/runtime.ts): Runner deterministik yang mengevaluasi `CheckSpec` terhadap page, signals, steps, dan network ledger.
- [`src/checks/networkRecorder.ts`](apps/api/src/checks/networkRecorder.ts): Mencatat request/response per skenario untuk assertion idempotency seperti double-submit checkout.
- [`src/checks/domAudits.ts`](apps/api/src/checks/domAudits.ts): Audit browser-side untuk overflow horizontal, teks terpotong, kontras WCAG, dan aksesibilitas dasar. Fungsi yang sama diserialisasi ke dalam spec Playwright yang dihasilkan.

#### E. Spec Verification, Minimal Repro & Benchmark (`src/verify/`)
- [`src/verify/specVerifier.ts`](apps/api/src/verify/specVerifier.ts): Menjalankan `regression.spec.ts` beberapa kali lewat Playwright Test Runner, lalu mengklasifikasi setiap test sebagai `verified-failure`, `verified-pass`, `unexpected-pass`, `invalid-failure`, atau `flaky`. Diff ini yang mencegah spec yang gagal karena selector rusak dianggap sebagai bukti bug. Mendukung `sourceUrl` + `targetUrl` untuk **fail-before/pass-after**: spec yang sama dijalankan ke build fixed/staging dan harus lulus.
- [`src/verify/minimizeSteps.ts`](apps/api/src/verify/minimizeSteps.ts): Delta-debugging urutan langkah untuk menghasilkan `minimal-repro.spec.ts`. Contoh hasil benchmark: double-click checkout 5 langkah → 1 langkah; dead click 3 → 1; clipped text 2 → 1.
- [`src/verify/benchmark.ts`](apps/api/src/verify/benchmark.ts): Scorecard 9 bug GlitchMart + 3 kontrol positif. Mengukur recall, precision, flake rate, dan status per kasus.
- `POST /runs/:id/verify`: Verifikasi spec yang sudah dihasilkan.
- `POST /runs/:id/minimize`: Hasilkan minimal repro untuk skenario tertentu.
- Dashboard: tombol **Verify Repro** di tab spec dan **Minimal Repro** pada skenario yang `failed`/`inconclusive`.

#### F. Artificial Intelligence & LLM Integration (`src/llm/`)
- [`src/llm/client.ts`](apps/api/src/llm/client.ts): Klien integrasi model Meta AI (Muse Spark & Muse Code) melalui antarmuka multimodal standard (OpenAI-compatible). Dilengkapi **Deterministic Heuristic Fallback** yang otomatis aktif jika API eksternal mengalami kendala.
- [`src/llm/prompts/`](apps/api/src/llm/prompts/): Template prompt terstruktur untuk pengambilan keputusan langkah (`decide.md`) dan penyusunan laporan temuan (`report.md`).

#### G. Infrastruktur Pendukung (`src/lib/`)
- [`src/lib/session.ts`](apps/api/src/lib/session.ts): Mengelola lifecycle instance browser Chromium yang sedang aktif, menangani pause/resume, state Playground takeover, mode manual, dan penyimpanan `storageState` autentikasi.
- [`src/manual/session.ts`](apps/api/src/manual/session.ts): **Manual Session Engine**. Meluncurkan Chromium, menyiarkan screencast, mengeksekusi aksi manual, menangkap screenshot per step, mengumpulkan console/network/dead-click signals, lalu memfinalisasi findings dan Playwright spec.
- [`src/lib/queue.ts`](apps/api/src/lib/queue.ts): Antrean antri eksekusi run in-memory untuk memastikan efisiensi sumber daya sistem.
- [`src/lib/stream.ts`](apps/api/src/lib/stream.ts): Menghubungkan Chrome DevTools Protocol (`Page.startScreencast`) langsung ke endpoint broadcast MJPEG HTTP stream.
- [`src/lib/storage.ts`](apps/api/src/lib/storage.ts): Mengatur hierarki penyimpanan file artefak per sesi (`data/runs/{run_id}/`).
- [`src/lib/events.ts`](apps/api/src/lib/events.ts): Pub/sub event bus untuk menyalurkan event telemetry ke database dan SSE stream.

#### H. Pelaporan & Sintesis Kode (`src/report/`)
- [`src/report/builder.ts`](apps/api/src/report/builder.ts): Mengagregasi sinyal anomali mentah, mengelompokkannya menjadi temuan terstruktur (*Findings*), dan menentukan tingkat keparahan (*CRITICAL*, *HIGH*, *MEDIUM*, *LOW*).
- [`src/report/annotator.ts`](apps/api/src/report/annotator.ts): Memanfaatkan Meta SAM 3.1 untuk menghasilkan layer SVG visual defect bounding box pada screenshot.
- [`src/report/exportSpec.ts`](apps/api/src/report/exportSpec.ts): Menghasilkan **satu test Playwright per skenario** dengan assertion deterministik dari `CheckSpec`. Setiap klik dapat dibungkus dead-click guard, dan kriteria yang belum terverifikasi ditulis sebagai annotation `unverified` agar tidak diam-diam dianggap lulus.
- [`src/report/fingerprint.ts`](apps/api/src/report/fingerprint.ts): Fingerprint finding yang stabil lintas run (normalisasi URL, angka, dan whitespace).
- [`src/report/ledger.ts`](apps/api/src/report/ledger.ts): Regression ledger lintas run: `new`, `known`, `regressed`, `fixed`, plus status triage.
- [`src/report/service.ts`](apps/api/src/report/service.ts): Builder `RunReport` bersama untuk API, CLI, dan reporter.
- [`src/reporters/`](apps/api/src/reporters/): Exporter JUnit XML dan SARIF 2.1.0.

---

### 3. `apps/web/` — Frontend Dashboard (Next.js 15 App Router)

Dashboard modern yang dibangun dengan Next.js 15, React 19, Tailwind CSS, dan Lucide Icons untuk memonitor, mengendalikan, dan menganalisis pengujian.

#### A. Halaman Aplikasi (`src/app/`)
- [`src/app/page.tsx`](apps/web/src/app/page.tsx): Halaman utama untuk memasukkan target URL, memilih mode pengujian, mengatur persona, dan memulai run baru.
- [`src/app/manual/page.tsx`](apps/web/src/app/manual/page.tsx): Form start sesi **Manual Test** (URL target + viewport Chromium).
- [`src/app/manual/[id]/page.tsx`](apps/web/src/app/manual/[id]/page.tsx): Ruang kerja manual: layar Chromium live, action composer, timeline step, telemetry signals, dan hasil akhir.
- [`src/app/runs/page.tsx`](apps/web/src/app/runs/page.tsx): Halaman histori seluruh sesi pengujian sebelumnya beserta status dan jumlah temuan bug.
- [`src/app/runs/[id]/page.tsx`](apps/web/src/app/runs/[id]/page.tsx): **Ruang Kendali Pengujian**. Menampilkan Stepper 5 Tahap, Live Browser Stream, Timeline Langkah, Daftar Skenario, dan Kartu Laporan Bug.

#### B. Komponen Antarmuka (`src/components/`)
- [`src/components/LiveBrowserView.tsx`](apps/web/src/components/LiveBrowserView.tsx): Menampilkan stream visual browser Chromium real-time. Dilengkapi kanvas interaktif untuk *Playground Takeover* (menerjemahkan klik mouse, scroll, dan ketikan keyboard pengguna langsung ke browser Chromium) dan thought bubble AI.
- [`src/components/ManualLiveView.tsx`](apps/web/src/components/ManualLiveView.tsx): Layar Chromium live khusus sesi manual dengan mode klik koordinat dan inspect selector.
- [`src/components/ManualActionPanel.tsx`](apps/web/src/components/ManualActionPanel.tsx): Form action composer untuk click, input, key press, hover, select, scroll, navigate, dan wait.
- [`src/components/ScenarioPlanManager.tsx`](apps/web/src/components/ScenarioPlanManager.tsx): Menampilkan rencana skenario uji yang dibuat oleh AI, status eksekusinya (`passed`, `failed`, `inconclusive`), mode auth, dan checklist kriteria verifikasi.
- [`src/components/AuthPromptModal.tsx`](apps/web/src/components/AuthPromptModal.tsx): Modal dialog interaktif yang muncul jika Gremlin mendeteksi login wall di tengah jalan. Dilengkapi countdown 90 detik dan tombol preset demo GlitchMart.
- [`src/components/RunForm.tsx`](apps/web/src/components/RunForm.tsx): Form konfigurasi run awal dengan opsi URL, persona, viewport mobile/desktop, dan input kredensial akun uji opsional.
- [`src/components/StepTimeline.tsx`](apps/web/src/components/StepTimeline.tsx): Audit trail visual yang mencatat setiap langkah yang dilakukan oleh AI maupun manusia, lengkap dengan screenshot dan pemikiran agen.
- [`src/components/FindingCard.tsx`](apps/web/src/components/FindingCard.tsx): Kartu representasi defect bug yang mencantumkan tingkat keparahan, deskripsi anomali, screenshot dengan anotasi SAM 3.1, dan saran perbaikan teknis.
- [`src/components/ScreenshotViewer.tsx`](apps/web/src/components/ScreenshotViewer.tsx): Modal viewer untuk melihat screenshot resolusi penuh beserta layer anotasi defect SVG.

---

### 4. `demo-app/` — GlitchMart (Target Uji Demo)

Aplikasi toko e-commerce lokal (`http://localhost:3002`) yang dibangun menggunakan Bun & HTML/JS murni, sengaja disiapkan dengan 9 kategori bug realistis:

| No | Kategori | Nama Defect | Kondisi Pemicu | Anomali yang Terdeteksi |
|---|---|---|---|---|
| 1 | **Functional** | **Double-Click Checkout** | Mengklik cepat tombol "Place Order" dua kali | Race condition yang memicu tagihan ganda (*duplicate charge*) |
| 2 | **Crash** | **Emoji Client Crash** | Mengetik karakter emoji (`👾`) pada form checkout | Uncaught `TypeError` di browser JavaScript runtime |
| 3 | **UX** | **Dead Click** | Mengklik tombol "Apply Coupon" kosong | Event handler kosong: 0 mutasi DOM, 0 panggilan jaringan |
| 4 | **Network** | **HTTP 500 Server Error** | Memasukkan kode promo `DISCOUNT99` | Endpoint API melempar error HTTP 500 NullPointerException |
| 5 | **Functional** | **Negative Quantity** | Menekan tombol decrement `-` pada keranjang | Nilai item berkurang di bawah nol, total belanja negatif |
| 6 | **Visual** | **Obstructed Checkout Button** | Membuka dalam viewport mobile (<600px) | Banner promosi dengan `z-index: 45` menutupi tombol checkout |
| 7 | **Visual** | **Low Contrast Disclaimer** | Membaca catatan disclaimer di footer | Rasio kontras teks hanya 1.5:1 (pelanggaran WCAG 1.4.3) |
| 8 | **Visual** | **Clipped Description Text** | Melihat produk headset (Product 3) | CSS height overflow terpotong sehingga teks deskripsi hilang |
| 9 | **Auth** | **Email Enumeration Leak** | Mengirim form login sembarang | Respon login membocorkan apakah email terdaftar di database |

---

## 🔐 3-Path Authentication Architecture

Situs web modern umumnya membutuhkan login sebelum alur fitur utama dapat diuji. Gremlin menyediakan 3 jalur autentikasi fleksibel tanpa membocorkan password ke database:

```
                  ┌───────────────────────────────────────────────┐
                  │ 3 Jalur Autentikasi Fleksibel Gremlin         │
                  └───────────────────────┬───────────────────────┘
                                          │
         ┌────────────────────────────────┼──────────────────────────────┐
         ▼                                ▼                              ▼
   [ Jalur 1 ]                      [ Jalur 2 ]                    [ Jalur 3 ]
  Upfront Form                  Mid-Run Interactive             Manual Playground
(Input akun di awal)            (Prompt saat kena Login Wall)  (Login manual & CAPTCHA)
         │                                │                              │
         ▼                                ▼                              ▼
[ Langsung Login ]               [ Pause 90 Detik ]            [ Pause & Take Over ]
         │                                │                              │
         └────────────────────────────────┼──────────────────────────────┘
                                          ▼
                         [ Tangkap Cookies / storageState ]
                                          ▼
                      [ Lanjutkan Pengujian Terotentikasi ]
```

1. **Jalur 1: Upfront Credentials**: Pengguna memasukkan username/email dan password di form awal `RunForm.tsx`. Gremlin langsung melakukan login sebelum eksplorasi dimulai.
2. **Jalur 2: Mid-Run Interactive Prompt**: Jika di tengah navigasi Gremlin terlempar ke halaman login (`detectLoginWall()`), agen akan **pause** otomatis, menampilkan modal prompt dengan countdown 90 detik, dan meminta input kredensial dari pengguna.
3. **Jalur 3: Manual Playground Login**: Untuk login yang memerlukan CAPTCHA, 2FA/OTP, atau Google OAuth, pengguna cukup mengklik `⏸️ Pause & Take Over`, melakukan login sendiri secara manual di live stream, lalu resume. Gremlin menangkap `storageState` browser dan melanjutkan pengujian otomatis sebagai user yang sudah login.

---

## ⚖️ Honest Scenario Planning & Verdict Engine

Banyak AI testing tool memalsukan status pengujian ("Semua test lulus!") meskipun aplikasi sebenarnya macet. Gremlin menerapkan filosofi **Honest Verdict Engine** di [`apps/api/src/agent/verdict.ts`](apps/api/src/agent/verdict.ts):

- **Passed**: Seluruh langkah berhasil dijalankan dan semua kriteria verifikasi terpenuhi tanpa anomali kritis.
- **Failed**: Ditemukan console crash, HTTP 500, dead click pada tombol aksi utama, atau kriteria bisnis dilanggar.
- **Inconclusive**: Pengujian tidak dapat disimpulkan karena alur terblokir di luar kendali agen (misalnya terhalang auth wall tanpa kredensial, form ter-disable, atau server mati).

Setiap skenario dilengkapi dengan rincian `checks` yang berasal dari runner deterministik:
```json
[
  { "checkId": "chk-1", "kind": "network_count", "criterion": "Hanya 1 pesanan terbuat tanpa duplikasi order", "result": "violated", "evidence": "Ditemukan 2 request POST /api/checkout, maksimal 1" },
  { "checkId": "chk-2", "kind": "no_5xx", "criterion": "Tidak ada error runtime kritis (HTTP 5xx)", "result": "met", "evidence": "Tidak ada sinyal HTTP 5xx pada skenario ini." }
]
```

Contoh `CheckSpec` yang dikompilasi dari expectation:

```ts
{
  kind: 'network_count',
  description: 'Hanya 1 pesanan terbuat tanpa duplikasi order',
  method: 'POST',
  urlMatches: 'checkout|order|payment',
  min: 1, // alur harus benar-benar tereksekusi
  max: 1  // tidak boleh ada duplicate charge
}
```

Spec Playwright yang dihasilkan memuat assertion nyata seperti:

```ts
expect(matchingRequests_0.length, 'Hanya 1 pesanan terbuat').toBeLessThanOrEqual(1);
expect(clippedAudit_0.violations, 'Tidak ada teks terpotong').toHaveLength(0);
expect(contrastAudit_1.violations, 'Kontras memenuhi WCAG').toHaveLength(0);
```

---

## 🧪 QA Benchmark & Spec Verification (Sprint 2)

Gremlin tidak hanya menghasilkan spec; spec itu diuji ulang dan diukur.

```bash
# Jalankan benchmark 9 bug GlitchMart + 3 kontrol positif
bun run benchmark

# Benchmark + minimal reproduction (delta debugging)
bun run benchmark:minimize
```

Contoh scorecard:

```text
Recall: 100.0% (9/9 seeded bugs)
Precision: 100.0% (0 false positive)
Flake rate: 0.0%

bug-double-charge      bug      detected        verified-failure
bug-emoji-crash        bug      detected        verified-failure
bug-dead-click         bug      detected        verified-failure
bug-http-500           bug      detected        verified-failure
bug-negative-qty       bug      detected        verified-failure
bug-mobile-obstructed  bug      detected        verified-failure
bug-low-contrast       bug      detected        verified-failure
bug-clipped-text       bug      detected        verified-failure
bug-email-enumeration  bug      detected        verified-failure
control-normal-checkout control true-negative   verified-pass
```

Arti status verifikasi:

| Status | Arti |
|---|---|
| `verified-failure` | Spec gagal secara stabil dan error-nya cocok dengan bug yang diharapkan |
| `verified-pass` | Spec lulus secara stabil (dipakai untuk kontrol positif) |
| `unexpected-pass` | Spec seharusnya gagal, tetapi lulus → bug tidak tereproduksi |
| `invalid-failure` | Spec gagal karena alasan lain (selector rusak, infra, timeout) |
| `flaky` | Hasil berubah antar-run |


---

## 🚀 CI/CD Native Runner, JUnit & SARIF (Sprint 3)

Gremlin bisa dijalankan tanpa dashboard, langsung sebagai quality gate di pipeline.

```bash
# Jalankan agent, hasilkan JUnit + SARIF + JSON, lalu exit 1 jika ada high/critical
bun run --silent gremlin -- \
  --url https://staging.example.com \
  --fail-on high \
  --reporter junit,sarif,json \
  --out gremlin-artifacts

# Hanya gagal jika ada defect baru atau regresi dibanding baseline
bun run --silent gremlin -- \
  --url https://staging.example.com \
  --baseline <BASELINE_RUN_ID> \
  --fail-on new
```

Exit code:

| Code | Arti |
|---|---|
| `0` | Tidak ada finding yang memblokir |
| `1` | Ada finding sesuai threshold, atau regresi baru |
| `2` | Run/infrastructure gagal |

Output default: `data/runs/<runId>/ci/`
- `junit.xml` → Jenkins/GitLab/GitHub test reporter
- `gremlin.sarif` → GitHub code scanning / Azure DevOps
- `gremlin-report.json` → machine-readable report lengkap

Contoh GitHub Action tersedia di [`examples/github-actions/gremlin.yml`](examples/github-actions/gremlin.yml).

---

## 🧾 Regression Ledger

Setiap finding punya fingerprint stabil lintas run. Ledger menyimpan lifecycle:

- `new` — belum pernah terlihat
- `known` — sudah pernah terlihat
- `regressed` — pernah `fixed`, lalu muncul lagi
- `fixed` — terlihat di run sebelumnya, hilang di run sekarang

Endpoint:
- `GET /runs/:id/regression?baselineRunId=...`
- `GET /ledger?projectKey=...&status=...`
- `PATCH /ledger/:fingerprint` dengan body `{ "status": "triaged" | "fixed" | "false_positive" | "wontfix" | "open" }`

Dashboard juga menampilkan ringkasan `NEW / KNOWN / REGRESSED / FIXED` di hero result card.

---

## 🖱️ Manual Co-Pilot Mode (Step-by-Step)

Selain agen otonom, Gremlin menyediakan alur pengujian manual penuh:

```text
User -> Form (URL + viewport) -> Layar Chromium live & aktif
     -> Aksi: click / input / key press / hover / select / scroll / navigate
     -> Eksekusi live -> Hasil: step timeline + signals + findings + regression.spec.ts
```

Cara pakai:
1. Buka menu **Manual Test** di navigation bar (`http://localhost:3000/manual`).
2. Masukkan URL target dan pilih viewport Desktop/Mobile, lalu klik **Mulai Sesi Manual**.
3. Chromium diluncurkan dan layar live langsung tampil di dalam halaman sesi.
4. Lakukan aksi dengan dua cara:
   - **Klik Layar**: klik langsung pada area stream untuk mengeksekusi klik koordinat.
   - **Action Composer**: pilih tipe aksi, isi selector/teks, lalu klik **Eksekusi Aksi Live**.
   - Gunakan mode **Inspect** untuk mengambil selector elemen dari layar live.
5. Setiap aksi tercatat sebagai step aktor `Human` beserta screenshot dan telemetry.
6. Klik **Selesaikan & Buat Hasil** untuk menutup Chromium, menyusun findings, dan menghasilkan `regression.spec.ts` yang bisa disalin atau diunduh.

Endpoint utama: `POST /manual`, `POST /manual/:id/actions`, `POST /manual/:id/finish`, `GET /manual/:id/status`.

---

## ⚡ Quick Start

### 1. Kebutuhan Sistem
- **Bun 1.4+** ([Instalasi Bun](https://bun.sh))
- **Node.js 20+** untuk Playwright Test Runner yang dipakai `specVerifier`
- Playwright Chromium binaries:
  ```bash
  bun node_modules/.bun/playwright@*/node_modules/playwright/cli.js install chromium
  ```

### 2. Instalasi Dependensi
```bash
bun install
```

### 3. Menjalankan Seluruh Layanan (Development Mode)
Jalankan ketiga perintah berikut pada terminal terpisah:

```bash
# Terminal 1: Aplikasi Demo Toko GlitchMart (Port 3002)
bun run dev:demo

# Terminal 2: Backend API Elysia & Agent Engine (Port 3001)
bun run dev:api

# Terminal 3: Frontend Web Dashboard Next.js (Port 3000)
bun run dev:web
```

Buka **[http://localhost:3000](http://localhost:3000)** pada browser Anda untuk mengakses dashboard Gremlin.

---

## 🧪 Menjalankan Automated Test Suite

Repositori ini dilengkapi dengan unit test, integration test, dan compatibility test komprehensif:

```bash
# Jalankan seluruh test suite backend
bun test

# Menjalankan test modul spesifik
bun test apps/api/tests/checks.test.ts
bun test apps/api/tests/verifier.test.ts
bun test apps/api/tests/ledger.test.ts
bun test apps/api/tests/fingerprint.test.ts
bun test apps/api/tests/cli.test.ts
GREMLIN_BENCHMARK=1 bun test apps/api/tests/benchmark.test.ts
bun test apps/api/tests/verdict.test.ts
bun test apps/api/tests/auth.test.ts
bun test apps/api/tests/scenarios.test.ts
bun test apps/api/tests/compat.test.ts
```

---

## 📜 Menjalankan Script Regresi Playwright yang Dihasilkan

Setelah sesi pengujian selesai, file regresi Playwright disimpan di:
`data/runs/{RUN_ID}/regression.spec.ts`

Jalankan test regresi langsung di terminal menggunakan Playwright Test Runner:
```bash
bunx playwright test data/runs/<RUN_ID>/regression.spec.ts --headed
```

---

## 🛡️ Keamanan & Batasan Operasional
- **Fokus Lingkungan**: Gremlin dirancang untuk lingkungan lokal development, preview staging, dan CI/CD testbed.
- **Bypass Proteksi**: Gremlin tidak dirancang untuk membobol proteksi bot (Cloudflare Turnstile, hCaptcha) secara ilegal.
- **Higienitas Kredensial**: Password dan rahasia login hanya diproses di memori browser aktif untuk sesi pengujian dan **tidak pernah disimpan ke SQLite atau ditulis mentah ke file `regression.spec.ts`**.

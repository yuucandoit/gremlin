import type {
  GeneratedTaskItem,
  OnePromptGenerateRequest,
  OnePromptGenerateResponse,
  QATestType,
} from '@gremlin/shared';
import { extractCredentialsFromText, redactCredentialsFromText } from './auth';

function extractPromptClauses(safePrompt: string): string[] {
  return safePrompt
    .split(/(?:,| lalu | kemudian | terus | dan |->|→|\n)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4 && !/^(?:email|username|user|akun|password|pass|pwd|sandi)\s*[:=]/i.test(s))
    .slice(0, 4);
}

function buildDeterministicTasks(req: OnePromptGenerateRequest): OnePromptGenerateResponse {
  const promptCreds = extractCredentialsFromText(req.prompt);
  const envCreds =
    process.env.TEST_AUTH_USERNAME && process.env.TEST_AUTH_PASSWORD
      ? { username: process.env.TEST_AUTH_USERNAME }
      : null;

  const detectedCredentials: OnePromptGenerateResponse['detectedCredentials'] = promptCreds
    ? { username: promptCreds.username, source: 'prompt' }
    : envCreds
    ? { username: envCreds.username, source: 'env' }
    : null;

  const safePrompt = redactCredentialsFromText(req.prompt);
  const promptLower = safePrompt.toLowerCase();
  const hasCheckout = /checkout|keranjang|cart|beli|order|bayar|shop|kupon|coupon/.test(promptLower);
  const hasLogin =
    Boolean(detectedCredentials) ||
    /login|auth|masuk|sign in|register|akun|password|dashboard|admin/.test(promptLower);
  const hasForm = /form|input|submit|daftar|create|tambah|edit|simpan|search|cari/.test(promptLower);
  const hasMobile = /mobile|hp|responsive|layar kecil|android|ios/.test(promptLower);
  const clauses = extractPromptClauses(safePrompt);

  const authStep = detectedCredentials
    ? `Auto-login sebagai ${detectedCredentials.username} (kredensial terdeteksi dari ${detectedCredentials.source})`
    : hasLogin
    ? 'Periksa halaman login / proteksi rute jika diarahkan ke auth wall'
    : null;

  const tasks: GeneratedTaskItem[] = [];
  const add = (item: Omit<GeneratedTaskItem, 'id' | 'enabled'>) => {
    tasks.push({
      id: crypto.randomUUID(),
      enabled: true,
      ...item,
    });
  };

  const addFunctional = () => {
    const happySteps: string[] = [`Buka ${req.url} dan tunggu DOM siap`];
    if (authStep) happySteps.push(authStep);
    if (clauses.length > 0) {
      clauses.forEach((c) => happySteps.push(`Jalankan alur: ${c}`));
    } else if (hasCheckout) {
      happySteps.push('Pilih produk dan tambahkan ke keranjang');
      happySteps.push('Lanjutkan ke halaman checkout dan isi form pengiriman valid');
    } else {
      happySteps.push('Navigasi ke fitur utama sesuai instruksi prompt');
    }
    happySteps.push('Verifikasi state akhir sukses tanpa console error atau HTTP 500');

    add({
      category: 'E2E Happy Path',
      title: hasCheckout
        ? 'E2E Alur Utama Belanja hingga Checkout'
        : `E2E Alur Utama: ${safePrompt.slice(0, 48)}`,
      goal: `Jalankan alur pengguna utama secara end-to-end sesuai prompt: "${safePrompt}" pada ${req.url}. Pastikan navigasi dan state tersimpan benar.`,
      stepByStep: happySteps,
      personaId: 'shopper',
      viewport: hasMobile ? 'mobile' : 'desktop',
      risk: 'low',
      maxSteps: 10,
      needsAuth: hasLogin,
      expect: [
        'Halaman utama termuat tanpa error console atau HTTP 500',
        'Seluruh langkah utama pada alur pengguna berhasil dieksekusi hingga selesai',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
          assertion: '',
        },
        {
          id: crypto.randomUUID(),
          order: 2,
          action: { type: 'wait', ms: 600 },
        },
      ],
    });

    const validationSteps: string[] = [`Buka ${req.url}`];
    if (authStep) validationSteps.push(authStep);
    validationSteps.push(
      'Temukan form input aktif dan uji submit dalam kondisi field wajib kosong',
      'Masukkan nilai boundary (angka negatif, format email salah, panjang ekstrem)',
      'Verifikasi UI menampilkan validasi ramah pengguna tanpa uncaught JS crash'
    );

    add({
      category: 'Form & Input Validation',
      title:
        hasForm || hasCheckout
          ? 'Validasi Form, Field Kosong & Boundary Input'
          : 'Validasi Interaksi & Navigasi Multi-Halaman',
      goal: `Uji validasi form dan batas input (kosong, format salah, angka negatif) pada fitur yang diminta: "${safePrompt}".`,
      stepByStep: validationSteps,
      personaId: 'skeptic',
      viewport: 'desktop',
      risk: 'medium',
      maxSteps: 8,
      needsAuth: hasLogin,
      expect: [
        'Form menolak input tidak valid dengan pesan error yang ramah pengguna',
        'Tidak ada uncaught JavaScript exception saat submit data tidak valid',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });

    if (hasLogin) {
      add({
        category: 'Authentication & Session E2E',
        title: detectedCredentials
          ? `Verifikasi Auto-Login (${detectedCredentials.username}) & Proteksi Sesi`
          : 'Uji Login, Proteksi Rute & Persistensi Sesi',
        goal: detectedCredentials
          ? `Verifikasi auto-login menggunakan kredensial yang disediakan (${detectedCredentials.username}) dan uji akses ke rute terproteksi pada ${req.url} tanpa menguji kredensial palsu/dummy.`
          : `Verifikasi halaman login, penanganan kredensial salah, dan akses ke rute terproteksi setelah autentikasi berhasil pada ${req.url}.`,
        stepByStep: [
          `Buka ${req.url} dan deteksi form login atau redirect middleware`,
          detectedCredentials
            ? `Masukkan kredensial uji (${detectedCredentials.username} / [REDACTED]) dan klik Sign In`
            : 'Uji submit login dengan kredensial tidak valid untuk mengecek respons 401/error',
          'Verifikasi token/cookie sesi tersimpan dan rute terproteksi terbuka normal',
        ],
        personaId: 'skeptic',
        viewport: 'desktop',
        risk: 'medium',
        maxSteps: 8,
        needsAuth: true,
        expect: [
          'Kredensial tidak valid ditolak dengan status 401/pesan aman',
          'Pengguna terautentikasi dapat mengakses fitur utama tanpa redirect ulang ke login',
        ],
        steps: [
          {
            id: crypto.randomUUID(),
            order: 1,
            action: { type: 'navigate', url: req.url },
            value: req.url,
          },
        ],
      });
    }

    add({
      category: 'Negative & Edge Case E2E',
      title: hasCheckout
        ? 'Uji Kupon Invalid/Spesial & Kuantitas Ekstrem'
        : 'Uji Kondisi Error, Tombol Mati & Reload State',
      goal: `Cari edge case pada alur "${safePrompt}" termasuk dead click, state rusak setelah refresh, atau input khusus (mis. DISCOUNT99 / karakter khusus).`,
      stepByStep: [
        `Buka ${req.url}${authStep ? ` lalu ${authStep.toLowerCase()}` : ''}`,
        hasCheckout
          ? 'Masukkan kode kupon khusus (DISCOUNT99 / INVALID) dan tekan Apply'
          : 'Klik seluruh tombol aksi utama untuk mendeteksi dead click (0 mutasi DOM/network)',
        'Uji decrement kuantitas atau reload halaman di tengah proses',
        'Pastikan server tidak mengembalikan HTTP 500 dan UI tetap konsisten',
      ],
      personaId: 'skeptic',
      viewport: 'desktop',
      risk: 'medium',
      maxSteps: 8,
      needsAuth: false,
      expect: [
        'Tidak ada tombol aksi utama yang mengalami dead click',
        'Server tidak mengembalikan HTTP 500 pada input edge case',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });
  };

  const addChaos = () => {
    add({
      category: 'Race Condition & Double Submit',
      title: 'Chaos Double-Click & Idempotency Transaksi',
      goal: `Lakukan double-click cepat pada tombol aksi/submit utama untuk mendeteksi race condition atau transaksi ganda terkait: "${safePrompt}".`,
      stepByStep: [
        `Buka ${req.url}${authStep ? ` lalu ${authStep.toLowerCase()}` : ''}`,
        'Siapkan state form/keranjang hingga siap submit',
        'Lakukan rapid double-click (delay 50ms) pada tombol submit/checkout',
        'Audit network ledger untuk memastikan tidak ada duplicate POST request',
      ],
      personaId: 'speed_demon',
      viewport: 'desktop',
      risk: 'high',
      maxSteps: 8,
      needsAuth: hasLogin,
      expect: [
        'Tombol submit mencegah eksekusi ganda (idempotent / disabled saat loading)',
        'Tidak terjadi duplicate order atau crash state',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });

    add({
      category: 'Fuzzing & Chaos Payload',
      title: 'Uji Ketahanan Input Spesial & State Fitur Utama',
      goal: `Buka fitur utama (form tambah/edit/pencarian/checkout) pada ${req.url} dan uji apakah input spesial (karakter simbol, panjang, atau emoji) ditangani dengan aman tanpa crash JS atau HTTP 500.`,
      stepByStep: [
        `Buka ${req.url}${authStep ? ` lalu ${authStep.toLowerCase()}` : ''}`,
        'Masuk ke salah satu fitur form/pencarian/checkout utama (bukan hanya halaman login)',
        'Uji input karakter spesial atau panjang pada field form lalu submit',
        'Verifikasi zero uncaught TypeError, HTTP 500, dan UI tetap responsif',
      ],
      personaId: 'skeptic',
      viewport: 'desktop',
      risk: 'high',
      maxSteps: 8,
      needsAuth: Boolean(detectedCredentials),
      expect: [
        'Aplikasi tidak crash (zero uncaught TypeError / unhandled rejection)',
        'UI tetap responsif setelah interaksi acak cepat',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });
  };

  const addApi = () => {
    add({
      category: 'API & Contract Verification',
      title: 'Audit Endpoint API, Status Code & Error Handling',
      goal: `Picu seluruh panggilan API dari halaman ${req.url} sesuai prompt "${safePrompt}" dan verifikasi tidak ada respons HTTP 5xx atau contract schema yang rusak.`,
      stepByStep: [
        `Buka ${req.url} dengan Network Recorder aktif`,
        'Picu seluruh endpoint XHR/Fetch utama lewat interaksi UI',
        'Verifikasi tidak ada HTTP 500 atau stack trace internal yang bocor',
      ],
      personaId: 'skeptic',
      viewport: 'desktop',
      risk: 'medium',
      maxSteps: 8,
      needsAuth: hasLogin,
      expect: [
        'Semua request XHR/Fetch sukses atau mengembalikan 4xx yang terstruktur (bukan 500)',
        'Payload JSON konsisten dan tidak membocorkan stack trace internal',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });
  };

  const addVisual = () => {
    add({
      category: 'Visual & Mobile Responsive',
      title: 'Audit Layout Mobile Touch (390×844) & Overlap',
      goal: `Buka ${req.url} pada viewport mobile touch untuk mendeteksi tombol tertutup banner, teks terpotong, atau horizontal overflow pada alur "${safePrompt}".`,
      stepByStep: [
        `Buka ${req.url} pada emulasi viewport Mobile Touch (390×844)`,
        'Scroll penuh dan periksa apakah tombol aksi utama tertutup elemen fixed/z-index',
        'Audit horizontal overflow dan teks yang terpotong (overflow: hidden)',
      ],
      personaId: 'shopper',
      viewport: 'mobile',
      risk: 'low',
      maxSteps: 8,
      needsAuth: false,
      expect: [
        'Seluruh tombol utama dapat diklik tanpa terhalang elemen overlay/z-index',
        'Tidak ada teks terpotong atau layout pecah pada layar mobile',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });
  };

  const addA11ySecurity = () => {
    add({
      category: 'Accessibility (WCAG & Keyboard)',
      title: 'Navigasi Keyboard Murni, Focus Trap & Kontras',
      goal: `Jelajahi ${req.url} menggunakan Tab, Shift+Tab, Enter, dan Escape untuk mendeteksi focus trap, label form hilang, dan masalah kontras warna.`,
      stepByStep: [
        `Buka ${req.url} dan navigasi hanya menggunakan Tab / Shift+Tab / Enter`,
        'Periksa rasio kontras teks WCAG dan kelengkapan label/alt atribut',
        'Pastikan modal/dialog dapat ditutup dengan tombol Escape tanpa focus trap',
      ],
      personaId: 'keyboard_navigator',
      viewport: 'desktop',
      risk: 'low',
      maxSteps: 8,
      needsAuth: false,
      expect: [
        'Semua kontrol interaktif dapat dijangkau melalui keyboard tanpa focus trap',
        'Tidak ada teks dengan kontras terlalu rendah atau gambar tanpa alt',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });

    add({
      category: 'Basic Security Audit',
      title: 'Cek Reflected XSS Jinak & Kebocoran Informasi Auth',
      goal: `Uji input teks terhadap sanitasi HTML/XSS dasar serta periksa apakah pesan error login atau storage membocorkan informasi sensitif pada ${req.url}.`,
      stepByStep: [
        `Buka ${req.url} dan uji input non-kritikal dengan payload HTML/XSS jinak`,
        'Periksa localStorage/console untuk memastikan tidak ada secret mentah bocor',
        'Verifikasi pesan error login tidak membocorkan enumerasi email',
      ],
      personaId: 'skeptic',
      viewport: 'desktop',
      risk: 'medium',
      maxSteps: 8,
      needsAuth: false,
      expect: [
        'Input karakter HTML/script ter-escape dengan aman',
        'Tidak ada email enumeration atau kebocoran kredensial di console/storage',
      ],
      steps: [
        {
          id: crypto.randomUUID(),
          order: 1,
          action: { type: 'navigate', url: req.url },
          value: req.url,
        },
      ],
    });
  };

  switch (req.testType) {
    case 'functional_e2e':
      addFunctional();
      break;
    case 'exploratory_chaos':
      addChaos();
      addFunctional();
      break;
    case 'api_contract':
      addApi();
      addFunctional();
      break;
    case 'visual_responsive':
      addVisual();
      addFunctional();
      break;
    case 'a11y_security':
      addA11ySecurity();
      break;
    case 'full_suite':
    default:
      addFunctional();
      addChaos();
      addApi();
      addVisual();
      addA11ySecurity();
      break;
  }

  const personaByType: Record<QATestType, string> = {
    functional_e2e: 'shopper',
    exploratory_chaos: 'speed_demon',
    api_contract: 'skeptic',
    visual_responsive: 'shopper',
    a11y_security: 'keyboard_navigator',
    full_suite: 'shopper',
  };

  return {
    summary: `Berhasil menyusun ${tasks.length} task step-by-step (${req.testType.replace('_', ' ').toUpperCase()}) dari prompt Anda untuk ${req.url}.`,
    testType: req.testType,
    recommendedPersonaId: personaByType[req.testType] || 'gremlin',
    recommendedViewport: req.testType === 'visual_responsive' || hasMobile ? 'mobile' : 'desktop',
    detectedCredentials,
    tasks,
    usedAi: false,
  };
}

/**
 * Generates a complete structured QA task suite with step-by-step plans
 * from a single prompt + testType (pure, side-effect-free).
 */
export async function generateOnePromptTasks(
  req: OnePromptGenerateRequest
): Promise<OnePromptGenerateResponse> {
  return buildDeterministicTasks(req);
}

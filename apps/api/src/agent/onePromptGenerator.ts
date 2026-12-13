import type {
  GeneratedTaskItem,
  OnePromptGenerateRequest,
  OnePromptGenerateResponse,
  QATestType,
} from '@gremlin/shared';
import { redactCredentialsFromText } from './auth';

function buildDeterministicTasks(req: OnePromptGenerateRequest): OnePromptGenerateResponse {
  const safePrompt = redactCredentialsFromText(req.prompt);
  const promptLower = safePrompt.toLowerCase();
  const hasCheckout = /checkout|keranjang|cart|beli|order|bayar|shop|kupon|coupon/.test(promptLower);
  const hasLogin = /login|auth|masuk|sign in|register|akun|password|dashboard|admin/.test(promptLower);
  const hasForm = /form|input|submit|daftar|create|tambah|edit|simpan|search|cari/.test(promptLower);
  const hasMobile = /mobile|hp|responsive|layar kecil|android|ios/.test(promptLower);

  const tasks: GeneratedTaskItem[] = [];
  const add = (item: Omit<GeneratedTaskItem, 'id' | 'enabled'>) => {
    tasks.push({
      id: crypto.randomUUID(),
      enabled: true,
      ...item,
    });
  };

  const addFunctional = () => {
    add({
      category: 'E2E Happy Path',
      title: hasCheckout
        ? 'E2E Alur Utama Belanja hingga Checkout'
        : `E2E Alur Utama: ${safePrompt.slice(0, 48)}`,
      goal: `Jalankan alur pengguna utama secara end-to-end sesuai prompt: "${safePrompt}" pada ${req.url}. Pastikan navigasi dan state tersimpan benar.`,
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

    add({
      category: 'Form & Input Validation',
      title: hasForm || hasCheckout
        ? 'Validasi Form, Field Kosong & Boundary Input'
        : 'Validasi Interaksi & Navigasi Multi-Halaman',
      goal: `Uji validasi form dan batas input (kosong, format salah, angka negatif) pada fitur yang diminta: "${safePrompt}".`,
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
        title: 'Uji Login, Proteksi Rute & Persistensi Sesi',
        goal: `Verifikasi halaman login, penanganan kredensial salah, dan akses ke rute terproteksi setelah autentikasi berhasil pada ${req.url}.`,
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
      title: 'Injeksi Emoji, Unicode & Rapid Chaos Click',
      goal: `Masukkan payload tak terduga (emoji 👾🔥, string sangat panjang, karakter spesial) pada input aktif sesuai konteks "${safePrompt}".`,
      personaId: 'gremlin',
      viewport: 'desktop',
      risk: 'high',
      maxSteps: 10,
      needsAuth: false,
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
    exploratory_chaos: 'gremlin',
    api_contract: 'skeptic',
    visual_responsive: 'shopper',
    a11y_security: 'keyboard_navigator',
    full_suite: 'gremlin',
  };

  return {
    summary: `Berhasil menyusun ${tasks.length} task pengujian (${req.testType.replace('_', ' ').toUpperCase()}) dari prompt Anda untuk ${req.url}.`,
    testType: req.testType,
    recommendedPersonaId: personaByType[req.testType] || 'gremlin',
    recommendedViewport: req.testType === 'visual_responsive' || hasMobile ? 'mobile' : 'desktop',
    tasks,
    usedAi: false,
  };
}

/**
 * Generates a complete structured QA task suite from a single prompt + testType.
 * Pure, side-effect-free synthesis (does not write to SQLite until user saves or starts a run).
 */
export async function generateOnePromptTasks(
  req: OnePromptGenerateRequest
): Promise<OnePromptGenerateResponse> {
  return buildDeterministicTasks(req);
}

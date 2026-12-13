1. Keamanan Auth, API Key & Silent Auto-Login
Default Admin Credential: Di README.md tertulis akun lokal default admin@gremlin.local / gremlin123 bila .env belum dikustom. Pastikan saat deployment di luar localhost (misalnya di VPS), ada peringatan atau guard agar kredensial default tidak dibiarkan terbuka.

Kredensial di Prompt / .env pada Silent Auto-Login: Fitur ekstraksi kredensial dari teks prompt (extractCredentialsFromText) atau .env sangat praktis, tapi cek apakah teks prompt atau kredensial tersebut ikut tercatat ke log, report, atau artifact yang mudah dibaca ulang.

Granular Scopes di Open API v1: Kamu sudah mendefinisikan scope seperti tests:generate, runs:write, runs:read, reports:read, projects:read, dan projects:write. Pastikan setiap route di apps/api/src/routes/openApi.ts benar-benar memvalidasi scope key tersebut (bukan sekadar mengecek validitas token grm_live_...).
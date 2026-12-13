Hal Kecil yang Layak Dicek Sekali Lagi Sebelum Commit
Validasi Scope API Key (openApi.ts): Pastikan semua route di /v1/* benar-benar memeriksa kecocokan scope (tests:generate, runs:write, runs:read, reports:read, projects:read, projects:write) dengan key grm_live_... yang dipakai, bukan sekadar validasi token.

Redaksi di Error Log / Trace: redactCredentialsFromText() sudah mengamankan scenarios dan laporan .html/.md. Cek sekilas apakah ada request/response login yang ikut terekam ke log aplikasi atau artifact lain.

Sinkronisasi README.md: Karena sudah ada tambahan endpoint (GET /runs/:id/evidence, POST /projects/:id/test-cases/:caseId/sync-from-code), variabel retensi (ARTIFACT_RETENTION_DAYS, ARTIFACT_MAX_RUNS, MAX_CONCURRENT_RUNS), dan perilaku NODE_ENV=production, pastikan dokumentasi di README.md atau CHANGELOG.md juga ikut selaras.
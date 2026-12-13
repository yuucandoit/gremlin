3. Antrean Run, Cleanup Artefak & Evidence Report
Constrained Run Queue (queue.ts): Karena setiap run menjalankan Chromium + video recording + CDP stream + trace, pastikan batas concurrency antrean sesuai kapasitas RAM/CPU mesin (terutama saat menjalankan Full QA Matrix atau Test Suite dengan banyak dataset CSV/JSON).

Pembersihan Temporary Artifact: Cek apakah direktori run lama atau file video/trace memiliki batas retensi atau cleanup agar penyimpanan tidak cepat penuh setelah banyak pengujian.

Konsistensi Endpoint Laporan: Di README.md pada bagian Open API v1 tertulis GET /v1/runs/:id/evidence?format=md|html|json, sementara di Anatomi Kode rute report.ts menyebut /evidence-report (.html/.md/.json). Pastikan penamaan route dan skema OpenAPI 3.0.3 (GET /v1/openapi.json) sudah sinkron 100% agar integrasi bot/CI/CD tidak 404.
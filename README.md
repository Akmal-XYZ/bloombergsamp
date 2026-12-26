# SA-MP Server Monitor (Bloomberg-style)

Dashboard analytics untuk memantau server SA-MP dari `https://sa-mp.co.id/api/server.php`.

## Arsitektur data (v2, hemat & tahan lama)

- **Collector**: `api/_collector.js` mengambil data upstream, mendeteksi server baru berdasarkan `ip:port`, memberi index permanen di `servers/<ip_port>:<port>`, lalu menulis snapshot ringkas.
- **Penyimpanan Firebase RTDB**:
  - `snapshots/<unix_ts>`: snapshot mentah per menit, disimpan 25 jam.
  - `agg5/<bucket>`: agregat 5 menit (sum/avg/peak/online samples), disimpan 3 hari.
  - `agg60/<bucket>`: agregat 1 jam, disimpan 100 hari (sumber leaderboard bulanan).
  - `servers/<key>`: katalog metadata server + index numerik.
  - `latest`: snapshot terakhir untuk delta/self-heal.
  - `locks/collect`: lock global supaya GitHub Actions, Vercel self-heal, dan cron tidak saling menimpa.
- **Retensi**: pembersihan otomatis dijalankan collector (maks. 5 menit sekali).
- **API**:
  - `GET /api/data.csv?range=10m|1h|6h|12h|24h|7d|30d` — CSV kompatibel dashboard; range besar di-downsample otomatis (maks. ±9.000 baris).
  - `GET /api/data.csv?range=24h&since=<ts>` — mode delta untuk auto-refresh tanpa memuat ulang semua data.
  - `GET /api/leaderboard` — leaderboard bulanan dari `agg60`.
  - `GET/POST /api/cron/collect` — trigger collector (butuh `Authorization: Bearer <CRON_SECRET>` atau `x-cron-secret`).
- **Self-heal**: saat `/api/data.csv` atau `/api/leaderboard` diakses dan data lebih dari 75 detik, collector otomatis jalan (dengan lock + tunggu hasil).

## Scheduler

1. **GitHub Actions** `.github/workflows/collect.yml`: jalan tiap jam, loop 60 sampel per menit dengan grid tetap; heartbeat commit harian menjaga scheduled workflow tetap aktif.
2. **Vercel Cron** harian (`0 0 * * *`) sebagai fallback darurat.
3. **Self-heal di API** saat ada pengunjung dashboard.

Semua jalur memakai lock yang sama sehingga aman dari race condition.

## Environment Variables (Vercel & GitHub Actions Secrets)

- `FIREBASE_DATABASE_URL`
- `FIREBASE_SERVICE_ACCOUNT_B64`
- `CRON_SECRET` (Vercel)

## Tools

- `node tools/collect_to_rtdb.js --iterations 60` — collector loop lokal/GitHub Actions.
- `node tools/reset_rtdb.js --yes` — kosongkan seluruh data RTDB (hati-hati; backup dulu).

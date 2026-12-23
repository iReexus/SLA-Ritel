# SLA Ritel - Honda Cengkareng

Dashboard SLA pengiriman ritel. Frontend React (Vite + Tailwind), backend Rust (axum) di Vercel Functions.
Database tetap Google Sheet, diakses lewat service account Google Cloud.

## Struktur

- `api/app.rs` entry Vercel Function, semua route `/api/*`
- `src/` logika backend (auth, Sheets API, order, dashboard, upload WMS)
- `web/` frontend, hasil build ke `web/dist`
- `vercel.json` build, rewrite, security header

## 1. Google Cloud Console

1. Buka https://console.cloud.google.com, buat project baru (misal `sla-ritel`).
2. Menu **APIs & Services > Library**, cari **Google Sheets API**, klik **Enable**.
3. Menu **IAM & Admin > Service Accounts > Create service account**. Nama bebas (misal `sla-ritel-web`), tanpa role tambahan, klik **Done**.
4. Klik service account tadi, tab **Keys > Add key > Create new key > JSON**. File JSON terunduh. Simpan aman, jangan di-commit.
5. Salin email service account (`...@...iam.gserviceaccount.com`).
6. Buka spreadsheet, klik **Share**, tambahkan email tadi sebagai **Editor**, matikan notifikasi.

Kalau organisasi memblokir pembuatan key (`iam.disableServiceAccountKeyCreation`), minta admin Workspace membuka policy itu untuk project ini.

## 2. Environment variable

| Nama | Isi |
| --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Isi file JSON key (boleh mentah atau base64) |
| `SHEET_ID` | `<id-spreadsheet>` |
| `SESSION_SECRET` | String acak minimal 32 karakter |
| `PIN_PEPPER` | String acak minimal 32 karakter, beda dari di atas, jangan pernah diganti setelah dipakai |
| `ADMIN_PIN_AWAL` | PIN admin pertama, 6-12 digit. Setelah login ganti lewat menu Pengaturan |
| `PIN_HASH` | `0` selama Apps Script lama masih jalan, `1` setelah cutover |
| `LOKASI_TOKO` | Opsional. Titik toko `lat,lng` untuk tombol Sampai Toko. Bawaan: `-6.200535981117941,106.61508412926736` |
| `LOKASI_GUDANG` | Opsional. Titik gudang `lat,lng` untuk tombol Sampai Gudang. Bawaan: `-6.201152719828335,106.61717231920744` |
| `RADIUS_LOKASI_M` | Opsional. Radius tombol sprinter dari titiknya, meter. Bawaan `100` (toko dan gudang hanya ~240 m berjarak) |
| `AKURASI_MAKS_M` | Opsional. Bacaan GPS yang lebih kasar dari ini ditolak, meter. Bawaan `150` |
| `CEK_LOKASI` | Opsional. `0` mematikan cek lokasi tombol sprinter |

Buat string acak di PowerShell:

```powershell
-join ((1..48) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })
```

Base64 isi key (opsional, menghindari masalah newline):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\key.json"))
```

## 3. Jalankan lokal

Buat `.env` di root (contoh di `.env.example`), lalu dua terminal:

```powershell
$env:VERCEL_DEV_PORT=3300; cargo run
```

```powershell
cd web; npm install; npm run dev
```

Buka http://localhost:5174. Halaman sprinter di http://localhost:5174/sprinter.

## 4. Deploy ke Vercel

```powershell
npm i -g vercel
```

```powershell
vercel login
```

```powershell
vercel link
```

Isi env var di dashboard Vercel (**Settings > Environment Variables**) atau lewat CLI:

```powershell
vercel env add GOOGLE_SERVICE_ACCOUNT_JSON production
```

Ulangi untuk variabel lain, lalu:

```powershell
vercel --prod
```

## 5. Cutover dari Apps Script

1. Selama uji paralel, `PIN_HASH=0`: PIN sprinter tetap teks biasa di `Master_Sprinter` sehingga web lama dan baru sama-sama bisa login.
2. Setelah semua pindah ke Vercel, matikan deployment Apps Script, set `PIN_HASH=1`, redeploy. PIN sprinter otomatis di-hash saat login berikutnya atau saat reset.
3. Tab `_Sistem` (tersembunyi) dibuat otomatis untuk PIN admin/viewer, nomor urut SJ, dan lockout login. Jangan dihapus.

## Catatan operasional

- Nomor SJ dijaga mutex per instance. Dua admin submit di detik yang sama dari instance berbeda bisa dapat nomor sama; cek riwayat bila terjadi.
- Ganti PIN admin tidak mengeluarkan sesi yang sudah login (sesi habis sendiri dalam 12 jam). Untuk paksa logout semua, ganti `SESSION_SECRET`.
- Login dasbor dikunci 10 menit setelah 10 kali salah; sprinter 15 menit setelah 5 kali salah.
- Upload Excel WMS maksimal 4 MB (batas body Vercel 4,5 MB).

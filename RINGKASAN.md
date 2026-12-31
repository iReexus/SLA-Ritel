# Ringkasan Aplikasi SLA Ritel

Ditulis 29 Desember 2026 dari kode di branch `main` (commit `90fb5f3`). Hal yang tidak bisa dipastikan dari kode ditandai "belum pasti".

Istilah yang dipakai:

- **SLA**: batas waktu yang dijanjikan. Di sini, lama sebuah pesanan diproses sampai tiba di toko.
- **Order / nopes**: nomor pesanan.
- **Picker**: petugas gudang yang mengambil barang.
- **Sprinter**: petugas yang mengantar barang dari gudang ke toko.
- **Surat jalan (SJ)**: satu kali perjalanan sprinter, berisi satu atau beberapa order.
- **WMS**: sistem gudang. Sistem yang dihubungi aplikasi ini adalah Ginee.

## 1. Tujuan

**Masalah yang diselesaikan.** Aplikasi mencatat perjalanan pesanan ritel dari gudang ke toko, lalu menghitung berapa yang tepat waktu, berapa yang terlambat, dan di tahap mana waktunya habis. Aplikasi ini menggantikan versi lama berbasis Google Apps Script yang datanya ada di Google Sheet.

**Yang meminta.** Pemilik repo ini, untuk Honda Cengkareng (nama ini tertulis di aplikasi). Siapa pemintanya di pihak kantor: belum pasti.

**Yang memakai.** Admin, viewer (hanya melihat), dan sprinter. Picker tidak punya akun, hanya namanya yang dicatat.

**Status pemakaian.** Belum pasti. Aplikasi sudah aktif di internet. Pemilik pernah menyebut servernya masih beta dan datanya salinan. Setelah itu ada banyak perbaikan untuk pemakaian harian, tetapi kode tidak membuktikan apakah aplikasi sudah resmi dipakai dan apakah versi lama sudah dimatikan.

## 2. Alur pemakaian

### Admin

1. Buka halaman utama dan masuk dengan PIN admin.
2. Di **Input Order**, pilih tanggal, ketik atau tempel nomor pesanan, pilih picker untuk setiap order, lalu pilih sprinter. Nama konsumen diambil dari Ginee saat nomor diketik.
3. Tekan **Simpan dan buat surat jalan**. Nomor SJ dan jam keluar dibuat otomatis. Order yang sudah pernah dicatat ditolak dan seluruh kiriman tidak disimpan. Batasnya 100 order per SJ.
4. Cetak surat jalan 2 rangkap pada label 100 x 120 mm. Satu QR di kanan atas memuat semua nomor pesanan di SJ itu, dipisah koma. Satu lembar memuat paling banyak 6 order; sisanya ke halaman berikutnya dengan QR yang sama.
5. Pantau panel "Menunggu pengambilan" yang dibagi dua kategori: "Ambil Di Toko" (metode Ginee "Ambil di toko") dan "Ambil Sendiri" (metode "Ambil Sendiri di Toko Offline Karawaci Tangerang"). Pesanan Ambil Di Toko menampilkan tahapannya: Masuk, Diproses, Dikirim, Sampai toko. Masuk dan Diproses memakai jam Ginee. Dikirim memakai jam keluar surat jalan, atau jam outbound Ginee bila surat jalannya belum ada. Sampai toko hanya dari surat jalan di Google Sheet. Daftar barangnya dibuka dengan menekan jumlah barang, dan sisa waktu dihitung dari batas 13 menit sejak pesanan masuk sampai tiba di toko. Pesanan ini hilang 15 menit setelah sampai toko, atau 15 menit setelah keluar di Ginee bila tidak punya surat jalan. Pesanan Ambil Sendiri tidak punya tahapan dan batas waktu, suara masuknya berbeda, dan hilang begitu statusnya Menunggu Outbound di Ginee.
6. Pantau panel "Menunggu sampai toko". Notifikasi dan suara bisa dinyalakan agar admin tahu saat sprinter tiba di toko atau kembali ke gudang.
7. Bila ada yang salah, tekan **Edit** di riwayat untuk menambah atau menghapus order, mengganti sprinter, atau mengisi jam sampai.
8. Lihat hasilnya di halaman laporan.

Jika order ditambah lewat Edit pada SJ hari ini yang belum sampai toko, jam keluar seluruh SJ ikut berubah menjadi jam simpan.

### Sprinter

1. Buka `/sprinter` di HP, pilih nama, lalu masukkan PIN 4 digit.
2. Lihat daftar surat jalan yang sedang dibawa.
3. Setelah tiba di toko, tekan **Sampai Toko**.
4. Setelah kembali, tekan **Sampai Gudang**. SJ langsung berstatus Selesai.
5. Lihat perjalanan yang sudah selesai di tab riwayat.

Tombol memeriksa lokasi HP. Bawaannya, HP harus berada dalam 100 meter dari toko atau gudang. Bila sinyal putus, tekanan tombol disimpan di HP dan dikirim ulang otomatis dengan jam aslinya, paling lama 12 jam.

### Viewer

1. Buka halaman utama dan masuk dengan PIN viewer.
2. Lihat halaman laporan. Viewer tidak bisa mengubah data.

## 3. Daftar halaman

| Halaman | Alamat | Pemakai | Fungsi |
| --- | --- | --- | --- |
| Login | `/` | Semua | Masuk sebagai admin atau viewer |
| Ringkasan | `/ringkasan` | Admin, viewer | Jumlah order, persen tepat waktu, rincian keterlambatan, grafik, daftar order, unduh CSV |
| Perbandingan | `/perbandingan` | Admin, viewer | Membandingkan dua periode |
| Kinerja Picker | `/picker` | Admin, viewer | Jumlah order, jumlah barang, dan lama proses per picker |
| Kinerja Sprinter | `/kinerja-sprinter` | Admin, viewer | Jumlah order, lama antar, dan lama kembali per sprinter |
| Laporan Harian | `/laporan` | Admin, viewer | Kartu laporan untuk periode pilihan, bisa diunduh sebagai PNG |
| Input Order | `/input` | Admin | Membuat, mengedit, mencari, dan mencetak surat jalan, serta memantau pesanan yang diambil sendiri |
| Pengaturan | `/pengaturan` | Admin | Mengganti PIN, mengisi token Ginee, mengelola sprinter dan picker |
| Sprinter | `/sprinter` | Sprinter | Login, daftar tugas, tombol sampai, dan riwayat |

Tombol **Notifikasi** ada di bagian atas halaman untuk admin. Selama nyala, ada suara saat pesanan ambil baru masuk, saat surat jalan sampai toko, dan saat sampai gudang. Rekamannya ada di `web/public/suara`. Sprinter yang namanya belum direkam dibacakan suara browser. Untuk menambah rekaman nama, taruh file MP3 di folder itu dan daftarkan namanya di `NAMA_TEREKAM` pada `web/src/lib/notif.ts`.

Batas tepat waktu bawaan adalah 13 menit dan targetnya 95%. Keduanya bisa diubah di layar, tetapi hanya tersimpan di browser orang itu. Dua orang bisa melihat angka berbeda bila pengaturannya berbeda.

## 4. Data

Database aplikasi adalah satu Google Sheet. Setiap tabel adalah satu tab. Tanda **[PRIBADI]** berarti kolom berisi nama, nomor HP, atau lokasi orang.

Nama kolom di bawah berasal dari kode. Judul kolom asli di Sheet belum dicocokkan satu per satu. Tab lain yang tidak dipakai kode, bila ada, tidak tercatat di sini.

### `data sla`: satu baris per order

| Kolom | Isi | Arti |
| --- | --- | --- |
| A | Tanggal | Tanggal order keluar |
| B | Hari | Nama hari |
| C | No pesanan | Nomor order |
| D | Konsumen | Nama penerima **[PRIBADI]** |
| E | Qty | Jumlah barang. Diisi rumus Sheet, bukan aplikasi |
| F | Tipe order | Jenis order. Diisi rumus Sheet. Aturan pembagiannya belum pasti |
| G | Jam masuk WMS | Jam order dibuat di Ginee |
| H | Jam selesai | Jam pengepakan selesai |
| I | Jam keluar | Jam sprinter berangkat |
| J | Sprinter | Nama sprinter **[PRIBADI]**. Nilai `GUDANG` berarti diambil di gudang, `BESOK` berarti dikirim besok |
| K | Jam sampai toko | Jam tiba di toko |
| L | Picker | Nama picker **[PRIBADI]**, bisa lebih dari satu, dipisah koma |
| M | Proses | Lama proses order, menit:detik. Diisi rumus Sheet |
| N | Tunggu | Lama menunggu sprinter, menit:detik. Diisi rumus Sheet |
| O | Antar | Lama antar ke toko, menit:detik. Tidak ditulis aplikasi |
| P | Total | Total durasi yang dibandingkan dengan batas SLA. Tidak ditulis aplikasi. Rumus persisnya belum pasti |
| Q | Jam masuk (jam) | Angka jam order masuk, untuk grafik per jam. Diisi rumus Sheet |
| R | Belum pasti | Tidak dibaca khusus oleh aplikasi |
| S | Jam sampai gudang | Jam sprinter kembali |
| T | Waktu toko ke gudang | Lama perjalanan kembali, menit:detik. Diisi rumus Sheet |
| U | No surat jalan | Nomor SJ |

### `Data_SKU`: satu baris per barang dalam order

Letak kolom dicari dari judulnya, bukan dari urutan tetap.

| Isi | Arti |
| --- | --- |
| Nomor pesanan | Penghubung ke `data sla` |
| SKU | Kode barang |
| Nama produk | Nama barang |
| Jumlah | Banyaknya barang |
| Rak | Tempat barang di gudang |
| Waktu pemesanan | Tanggal order |

### `Master_Sprinter`: akun sprinter

| Kolom | Isi | Arti |
| --- | --- | --- |
| A | Nama | Nama sprinter **[PRIBADI]** |
| B | PIN | PIN login. Bisa teks biasa atau teracak, lihat bagian 8. **Rahasia** |
| C | Aktif | `Ya` atau `Tidak` |
| D | No HP | Nomor HP **[PRIBADI]** |
| E | Login terakhir | Waktu login terakhir **[PRIBADI]** |

### `Master_Picker`: pilihan picker

| Kolom | Isi | Arti |
| --- | --- | --- |
| A | Nama Picker | Nama picker **[PRIBADI]** |

### `Log_SuratJalan`: satu baris per surat jalan

| Kolom | Isi | Arti |
| --- | --- | --- |
| A | No SJ | Bentuknya `SJ-RTL-tanggal-urutan` |
| B | Tanggal | Tanggal SJ |
| C | Keluar | Jam keluar |
| D | Sprinter | Nama sprinter **[PRIBADI]** |
| E | Orders | Daftar nomor order, dipisah koma |
| F | Jumlah | Banyaknya order |
| G | Status | `Menunggu Sampai`, `Sampai Toko`, `Sebagian`, atau `Selesai` |
| H | Tiba | Jam sampai toko |
| I | Kembali | Jam sampai gudang |
| J | Dibuat | Waktu SJ dibuat |

### `Log_Input`: catatan kegiatan

| Kolom | Isi | Arti |
| --- | --- | --- |
| A | Waktu | Waktu kejadian |
| B | Pelaku | `ADMIN`, `VIEWER`, atau nama sprinter **[PRIBADI]** |
| C | Aksi | Misalnya `INPUT_ORDER`, `SAMPAI_TOKO` |
| D | No SJ | Surat jalan terkait |
| E | Orders | Nomor order terkait |
| F | Detail | Keterangan. Bisa berisi koordinat HP sprinter, nama, dan nomor HP **[PRIBADI: LOKASI]** |

### `_Sistem`: tab tersembunyi, jangan dihapus

| Kolom | Isi | Arti |
| --- | --- | --- |
| A | Kunci | Nama pengaturan |
| B | Nilai | PIN admin dan viewer (teracak), token Ginee (terenkripsi), nomor urut SJ, serta hitungan salah PIN. **Rahasia**. Beberapa kunci memuat nama sprinter **[PRIBADI]** |

Aplikasi tidak menyimpan foto atau alamat konsumen.

### Data di browser

- HP sprinter: tekanan tombol yang belum terkirim, berisi nama dan lokasi **[PRIBADI: LOKASI]**.
- Browser admin dan viewer: pilihan periode, batas SLA, target, dan pengaturan notifikasi.

## 5. Asal data

| Data | Asal |
| --- | --- |
| Nomor order, tanggal, picker, sprinter | Diketik atau dipilih admin |
| Nomor SJ, hari, jam keluar | Dibuat otomatis oleh server |
| Jam sampai toko dan gudang | Tombol sprinter, atau diisi admin lewat Edit |
| Lokasi HP | GPS HP saat tombol ditekan |
| Nama konsumen, jam masuk WMS, jam selesai | Diambil dari Ginee |
| Rincian barang | Diambil dari Ginee |
| Daftar menunggu pengambilan | Dibaca langsung dari Ginee, tidak disimpan di Sheet |
| Durasi, qty, tipe order | Dihitung di Google Sheet |
| Nama dan nomor HP sprinter, nama picker | Diketik admin di Pengaturan |
| Isi awal daftar picker | Disusun otomatis dari nama di `data sla` bila tab `Master_Picker` belum ada |

## 6. Teknologi dan tempat

| Bagian | Teknologi | Letak |
| --- | --- | --- |
| Tampilan | TypeScript, React, Vite, Tailwind CSS | Vercel |
| Grafik dan animasi | Ant Design Charts, GSAP, Motion, Lenis | Berjalan di browser |
| Server | Rust dengan axum | Vercel Functions |
| Database | Google Sheet | Google |
| Kode sumber | Git | GitHub, repo publik `iReexus/SLA-Ritel` |

Alamat aplikasi: https://sla-ritel.vercel.app

Aplikasi tidak memakai server sendiri.

Letak kode: `api/app.rs` pintu masuk server, `src/` aturan server, `web/src/` tampilan, `vercel.json` pengaturan pemasangan.

## 7. Layanan luar

| Layanan | Data yang dikirim | Data yang diambil |
| --- | --- | --- |
| Google Sheets API | Semua data pada bagian 4 | Semua data pada bagian 4 |
| Ginee (`bizapi.ginee.com`) | Nomor pesanan dan token akses | Nama penerima, jam proses, tanggal order, SKU, nama barang, jumlah, rak |
| Vercel | Menjalankan aplikasi, sehingga semua permintaan melewatinya | Tidak ada data khusus |
| GitHub | Kode sumber | Kode terbaru untuk dipasang |
| Google Fonts | Permintaan font dari browser pemakai | Berkas font |

Aplikasi hanya membaca dari Ginee dan tidak mengubah data di sana. Token Ginee diambil manual dari akun yang sedang login, lalu ditempel di Pengaturan. Token punya masa berlaku, jadi harus diganti saat habis.

## 8. Keamanan

### Cara login

| Peran | Cara masuk | Lama sesi | Bila salah PIN |
| --- | --- | --- | --- |
| Admin | PIN | 12 jam | 10 kali salah, terkunci 10 menit |
| Viewer | PIN | 12 jam | Hitungan yang sama dengan admin |
| Sprinter | Nama dan PIN 4 digit | 90 hari | 5 kali salah, nama itu terkunci 15 menit |

PIN admin dan viewer baru harus 6 sampai 12 digit. PIN admin dipakai bersama, jadi catatan kegiatan tidak bisa membedakan antar orang admin.

### Siapa bisa apa

| Hal | Admin | Viewer | Sprinter |
| --- | --- | --- | --- |
| Laporan, nama konsumen, nama petugas, rincian barang | Ya | Ya | Tidak |
| Membuat dan mengedit SJ | Ya | Tidak | Tidak |
| Nomor HP sprinter dan Pengaturan | Ya | Tidak | Tidak |
| Tugas dan riwayat perjalanan | Semua | Tidak | Hanya miliknya |
| Menekan tombol sampai | Tidak, tetapi bisa mengisi jamnya | Tidak | Hanya SJ miliknya |

Izin diperiksa di server, bukan hanya di tampilan.

### Yang bisa dibuka tanpa login

- Halaman login dan `/sprinter`.
- `GET /api/sprinter/nama`: **menampilkan nama semua sprinter aktif**, karena dipakai untuk pilihan nama saat login.
- API untuk masuk dan keluar.

API data lain meminta login. Ini sudah dicoba ke alamat aplikasi pada 29 Desember 2026 untuk sebagian besar API baca, dan semuanya menolak dengan kode 401.

### Penyimpanan rahasia

- PIN admin dan viewer yang diganti lewat aplikasi disimpan teracak.
- PIN sprinter teracak hanya bila `PIN_HASH` bernilai `1`. Bila `0`, PIN tersimpan sebagai teks biasa di Sheet. Nilai yang dipakai di Vercel sekarang belum pasti.
- Token Ginee disimpan terenkripsi.
- Siapa pun yang diberi akses ke Google Sheet bisa membaca isinya tanpa melewati login aplikasi.

## 9. Cadangan data

**Aplikasi tidak punya cadangan otomatis.** Tidak ada jadwal pencadangan dan tidak ada tombol pemulihan. Apakah ada yang mencadangkan secara manual: belum pasti.

Yang bisa dilakukan sekarang memakai fitur Google Sheet:

1. **Mencadangkan:** buka Sheet, pilih **File > Buat salinan**, atau unduh sebagai Excel. Salinan juga berisi data pribadi, jadi batasi aksesnya.
2. **Memulihkan:** buka **File > Histori versi > Lihat histori versi**, pilih versi yang benar, lalu pulihkan. Pemulihan mengembalikan seluruh Sheet, sehingga data setelah versi itu ikut hilang dari tampilan. Buat salinan dulu.

Cara memulihkan ini belum pernah diuji untuk aplikasi ini.

Kode aman di GitHub. Versi aplikasi lama bisa dikembalikan dari daftar Deployments di Vercel, tetapi itu tidak mengembalikan data.

## 10. Menjalankan dan memasang

### Di komputer lain

Yang dibutuhkan: Git, Rust, dan Node.js.

1. Ambil kode: `git clone https://github.com/iReexus/SLA-Ritel.git`
2. Buat berkas `.env` di folder utama. Minta nilainya langsung ke pemilik lewat jalur aman.
3. Di terminal pertama, dari folder utama:

   ```powershell
   $env:VERCEL_DEV_PORT=3300; cargo run
   ```

4. Di terminal kedua, dari folder utama:

   ```powershell
   cd web; npm install; npm run dev
   ```

5. Buka http://localhost:5174. Halaman sprinter ada di http://localhost:5174/sprinter.

**Perhatian:** bila `SHEET_ID` sama dengan yang dipakai aplikasi utama, percobaan di komputer sendiri ikut mengubah data tersebut. Pakai salinan Sheet untuk mencoba.

Nama variabel `.env`:

- Wajib: `GOOGLE_SERVICE_ACCOUNT_JSON`, `SHEET_ID`, `SESSION_SECRET`, `PIN_PEPPER`, `ADMIN_PIN_AWAL`.
- Pilihan: `PIN_HASH`, `COOKIE_SECURE`, `CEK_LOKASI`, `LOKASI_TOKO`, `LOKASI_GUDANG`, `RADIUS_LOKASI_M`, `AKURASI_MAKS_M`.

`PIN_PEPPER` jangan diganti setelah dipakai, karena semua PIN teracak akan berhenti berfungsi. Mengganti `SESSION_SECRET` mengeluarkan semua orang dan membuat token Ginee harus diisi ulang.

### Memasang versi baru

1. Buat branch, ubah kode, lalu push.
2. Buat pull request ke `main`.
3. Setelah digabung ke `main`, Vercel memasang versi baru otomatis.

Pemasangan pertama ke akun Google dan Vercel baru dijelaskan di `README.md`.

## 11. Keputusan penting dan alasannya

| Keputusan | Alasan |
| --- | --- |
| Google Sheet tetap menjadi database | Data dan rumus lama tetap dipakai |
| Server memakai Rust | Pilihan tetap pemilik proyek |
| Saat menyimpan, aplikasi hanya membaca kolom yang perlu | Agar simpan dan tombol sprinter tidak lambat |
| Aplikasi tidak menulis ke kolom rumus | Agar rumus Sheet tidak rusak |
| Label 100 x 120 mm | Sesuai kertas printer yang dipakai |
| Tombol Sampai Gudang langsung menyimpan | Pemilik tidak ingin ada pilihan tambahan |
| Order di SJ boleh ditambah, dihapus, atau diganti | Untuk memperbaiki salah input |
| Daftar picker punya tab sendiri | Agar bisa ditambah, diubah, dan dihapus seperti sprinter |
| Fitur Upload Excel WMS dihapus | Tidak terpakai lagi, rincian barang diambil dari Ginee |
| Dialog bawaan browser diganti dialog buatan sendiri | Agar tampilan seragam |
| Repo dibuat publik | Agar rekan bisa ikut dan perubahan terpasang otomatis lewat GitHub |
| Branch `main` tidak diproteksi | Pilihan pemilik |

### Perbedaan antara obrolan dan kode

- **Panel Rincian Keterlambatan.** Di obrolan, pemilik meminta panel ini hilang bila tepat waktu 100%. Di kode sekarang panel selalu tampil, karena perubahan setelahnya mengembalikannya. Pada 29 Desember 2026 pemilik memutuskan panel dibiarkan selalu tampil.
- **Edit order.** Permintaan awal adalah jumlah order harus tetap. Permintaan itu lalu diubah, dan kode sekarang mengizinkan menambah dan menghapus order.
- **Contoh `.env`.** `README.md` menyebut `.env.example`, tetapi berkas itu tidak ada di repo. Pemilik memilih tidak menambahkannya.

Fitur cek lokasi, antrean tombol di HP, notifikasi suara, dan beberapa picker per order tidak dibahas di obrolan ini. Penjelasannya di dokumen ini berasal dari kode.

## 12. Belum selesai, masih rusak, dan risikonya

### Belum selesai atau belum pasti

- Perpindahan penuh dari Apps Script: belum pasti.
- Cadangan data otomatis: belum ada.

Tidak ditemukan kerusakan yang pasti saat menulis dokumen ini, tetapi pemeriksaannya hanya membaca kode dan mencoba akses API. Fitur tidak diuji satu per satu.

### Risiko

| Risiko | Akibat |
| --- | --- |
| Tidak ada cadangan otomatis | Data yang terhapus atau rusak bisa sulit dipulihkan. Menghapus order lewat Edit juga menghapus barisnya di `data sla` |
| Dua admin menyimpan pada saat yang sama | Nomor SJ bisa kembar atau data saling menimpa, karena penguncian hanya berlaku di dalam satu proses server |
| Token Ginee habis | Nama konsumen, jam proses, dan rincian barang tidak terisi sampai token diganti. Order tanpa jam proses tidak masuk hitungan SLA |
| Ginee mengubah sistemnya | Pengambilan data bisa berhenti. Akses memakai token login akun, bukan kunci API khusus. Apakah cara ini didukung resmi: belum pasti |
| Lokasi berasal dari HP | Lokasi bisa tidak akurat atau dipalsukan. Tekanan tanpa data lokasi masih diterima dan dicatat "tanpa lokasi" |
| Judul, urutan, atau rumus kolom Sheet diubah manual | Data bisa masuk ke kolom yang salah atau laporan keliru |
| Google Sheet makin besar | Laporan bisa melambat karena data dibaca penuh. Batas amannya belum diukur |
| PIN admin dipakai bersama | Tidak diketahui orang mana yang mengubah data |
| Mengganti PIN tidak menutup sesi yang masih aktif | Orang yang sudah masuk tetap bisa memakai aplikasi sampai sesinya habis. Akun sprinter bisa dinonaktifkan untuk memutus aksesnya |
| Repo publik dan `main` tidak diproteksi | Kode bisa dibaca siapa saja, dan kolaborator bisa langsung mengubah aplikasi yang aktif |

## 13. Data atau API dari aplikasi kantor

Kode tidak menyebut aplikasi kantor selain Ginee/WMS. Daftar ini adalah kebutuhan yang terlihat dari cara aplikasi bekerja, bukan kesepakatan dengan kantor.

| Kebutuhan | Untuk apa | Cara sekarang |
| --- | --- | --- |
| Data order per nomor pesanan: nama penerima dan tanggal order | Surat jalan dan laporan | Ginee, dengan token manual |
| Jam order masuk dan jam pengepakan selesai | Menghitung lama proses dan SLA | Ginee, dengan token manual |
| Rincian barang: SKU, nama, jumlah, rak | Rincian order dan jumlah barang per picker | Ginee, dengan token manual |
| Akses API resmi yang tidak cepat habis masa berlakunya | Agar token tidak perlu diganti manual | Belum ada |
| Daftar resmi sprinter dan picker | Agar nama tidak diketik ulang | Diketik admin |

Apakah kantor memiliki API untuk data tersebut: belum pasti.

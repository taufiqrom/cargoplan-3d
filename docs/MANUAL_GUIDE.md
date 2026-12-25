# Panduan Penggunaan Aplikasi: CargoPlan 3D

Panduan ini ditujukan untuk **Admin Logistik** dan **Operator Gudang** dalam mengoperasikan aplikasi **CargoPlan 3D** sehari-hari: mengelola katalog barang, menyusun rencana muatan, membaca simulasi 3D, mencentang checklist pemuatan, mengekspor laporan, dan mengatur hak akses pengguna.

> Untuk panduan instalasi, start/stop server, firewall jaringan LAN, dan database, lihat [`docs/MANUAL_START.md`](MANUAL_START.md).

---

## 1. Peran & Hak Akses Pengguna

Aplikasi memiliki 2 peran (*role*) yang tersimpan di tabel `app_users`:

| Fitur / Aksi | Tamu (Belum Login) | Operator Gudang (`OPERATOR_GUDANG`) | Admin (`ADMIN`) |
| :--- | :---: | :---: | :---: |
| Melihat Ringkasan & Rencana Muatan | Ya | Ya | Ya |
| Membaca Master Barang & Download Template | Ya | Ya | Ya |
| Tambah / Ubah / Hapus / Import Master Barang | Tidak | Tidak | Ya |
| Membaca Perencanaan & Visualisasi 3D | Ya | Ya | Ya |
| Upload Excel Rencana, Simpan & Jalankan Optimasi 3D | Tidak | Tidak | Ya |
| Hapus Rencana Muatan (dari halaman Ringkasan) | Tidak | Tidak | Ya |
| Melihat Laporan & Export Excel / PDF Landscape | Ya | Ya | Ya |
| Mencentang Checklist Pemuatan Lapangan | Tidak | Ya | Ya |
| Mengakses Menu **Akses & User** (`/users`) | Tidak | Tidak | Ya |

Akun awal dibuat dari `ADMIN_USERNAME`/`ADMIN_PASSWORD` dan `OPERATOR_USERNAME`/`OPERATOR_PASSWORD` di file `apps/web/.env.local` melalui perintah `npm run seed:users`. Setelah masuk sebagai **Admin**, seluruh akun dan password dapat dikelola langsung dari menu **Akses & User**.

---

## 2. Alur Kerja Utama

```text
1. Masuk (Login)
   ↓
2. Siapkan Master Barang (/database)
   • Tambah manual atau Upload Template_Master_Barang.xlsx
   ↓
3. Buat Rencana & Optimasi 3D (/planning)
   • Pilih Kontainer / Armada Trucking (atau ukuran kustom)
   • Tambahkan barang atau Upload Template_Perencanaan_Muatan.xlsx
   • Isi Catatan Rencana (mis. tujuan pengiriman: "All BJM")
   • Klik "Hitung & Optimasi Muatan"
   ↓
4. Periksa Penataan 3D & Jalankan Playback Urutan Muat
   ↓
5. Panduan Lapangan, Checklist & Ekspor (/report)
   • Centang setiap unit yang sudah masuk kontainer
   • Unduh Laporan Excel atau PDF Landscape
```

---

## 3. Masuk & Keluar Akun (`/login`)

1. Klik tombol **Masuk** di kanan atas navbar.
2. Masukkan **Username** dan **Password**.
3. Gunakan tombol **Lihat** / **Sembunyikan** di kolom password untuk memeriksa ketikan.
4. Klik **Masuk ke Aplikasi**. Setelah berhasil, aplikasi membuka halaman **Perencanaan 3D**.
5. Untuk keluar, klik tombol **Keluar** di kanan atas navbar.

---

## 4. Halaman Ringkasan (`/`)

Halaman utama menampilkan:

- **Panel Ringkasan Aktual**: jumlah **Master SKU**, **Kontainer** (preset aktif), dan **Rencana** langsung dari database PostgreSQL 19.
- **Alur Operasional**: pintasan cepat menuju **Master Barang & SKU**, **Perencanaan & Optimasi**, dan **Checklist & Ekspor**.
- **Tabel Rencana Muatan Terbaru**:
  - Menampilkan **No. Rencana**, **Tanggal**, **Kontainer**, **Tujuan / Catatan** (diambil dari `Catatan Rencana (opsional)`), **Status** (`DRAFT` / `OPTIMIZED` / `COMPLETED`), **Utilisasi Vol** (dilengkapi bar visual), dan **Muat / Gagal**.
  - **Paginasi**: gunakan pilihan **Per halaman** (`10` atau `30`) serta tombol **Sebelumnya** / **Berikutnya** di bagian bawah tabel. Posisi halaman tersimpan di URL (`/?page=...&pageSize=...`).
  - **Aksi**:
    - **3D**: membuka rencana tersebut di viewport 3D (`/planning?plan=...`).
    - **Laporan**: membuka ringkasan, checklist, dan ekspor (`/report?plan=...`).
    - **Hapus** *(khusus Admin)*: menghapus rencana beserta seluruh detail barang dan hasil penataan 3D terkait setelah konfirmasi.

---

## 5. Master Database Barang (`/database`)

Halaman ini menyimpan katalog dimensi fisik dan aturan penataan setiap SKU.

### 5.1 Mencari & Melihat Barang
- Ketik SKU atau nama barang di kotak **Cari SKU atau nama barang**.
- Kotak warna kecil di sebelah SKU menunjukkan warna kotak yang dipakai di visualisasi 3D dan laporan Excel.
- Aturan fisik ditampilkan dengan label jelas: **Boleh tumpuk** / **Jangan tumpuk**, **Rotasi 3D** / **Tetap**, **Rapuh**, dan **Maks ... kg**.

### 5.2 Tambah / Ubah / Hapus Barang (Khusus Admin)
1. Klik **Tambah Barang** (atau **Ubah** pada baris yang diinginkan).
2. Isi field:
   - **SKU**: kode unik barang (mis. `BOX-01`).
   - **Warna 3D (Hex)**: otomatis dipilih berbeda dari barang lain, bisa diubah manual (`#RRGGBB`).
   - **Nama Barang**: nama deskriptif (maks. 150 karakter).
   - **Panjang / Lebar / Tinggi (cm)**: harus lebih dari `0`. Volume (`m³`) dihitung otomatis oleh database.
   - **Berat Satuan (kg)** dan **Maks Beban Tumpuk (kg)** (`0` berarti tidak dibatasi selain aturan tumpuk).
   - Centang **Boleh Ditumpuk**, **Boleh Rotasi 3D**, atau **Rapuh (Fragile)** sesuai sifat barang.
3. Klik **Simpan Barang**. Tekan `Escape` atau klik **Tutup** untuk menutup modal.
4. Untuk menghapus barang, klik **Hapus** lalu konfirmasi. Barang yang masih dipakai dalam rencana muatan tidak dapat dihapus demi menjaga integritas histori.

### 5.3 Import Excel Master Barang (Khusus Admin)
1. Klik **Download Template Excel** untuk mendapatkan `Template_Master_Barang.xlsx`.
2. Isi data pada sheet **`Master_Barang`** (jangan mengubah nama sheet). Ukuran file maksimal **5 MB**.
3. Kolom yang tersedia (lihat juga sheet `Panduan` di dalam file):

| Kolom | Wajib | Keterangan |
| :--- | :---: | :--- |
| `nama_barang` | Ya | Nama lengkap barang (maks. 150 karakter) |
| `panjang_cm`, `lebar_cm`, `tinggi_cm` | Ya | Dimensi dalam cm (`> 0`) |
| `berat_kg` | Ya | Berat satuan dalam kg (`> 0`) |
| `boleh_ditumpuk` | Tidak | `YA` atau `TIDAK` (default `YA`) |
| `boleh_rotasi` | Tidak | `YA` atau `TIDAK` (default `YA`) |
| `is_fragile` | Tidak | `YA` atau `TIDAK` (default `TIDAK`) |
| `maks_beban_tumpuk_kg` | Tidak | `0` = tidak dibatasi selain aturan tumpuk |
| `sku`, `warna_hex` | Otomatis | Dibuat otomatis bila kolom tidak disertakan |

4. Klik **Upload Excel Master** dan pilih file `.xlsx` / `.xls`. Notifikasi akan menampilkan jumlah barang yang berhasil diimpor dan jumlah baris yang dilewati (bila ada).

---

## 6. Perencanaan & Visualisasi 3D (`/planning`)

### 6.1 Pilih Kontainer / Armada (`01 Kontainer`)
- **Preset**: pilih salah satu dari 12 tipe bawaan database (ukuran interior dalam cm & kapasitas berat maksimum dalam kg):
  - **Pickup & Van**: Blind Van (`210 x 140 x 125`), Pickup Box (`235 x 160 x 135`), Pickup Bak (`240 x 165 x 120`).
  - **Trucking**: CDE Box (`310 x 165 x 165`), CDD Box (`420 x 190 x 190`), CDD Long Box (`530 x 200 x 210`), Fuso Box (`600 x 230 x 230`), Tronton Box (`940 x 240 x 240`), Tronton Wingbox (`940 x 240 x 245`).
  - **Kontainer ISO**: `20ft Standard`, `40ft Standard`, `40ft High Cube`.
- **Kustom**: masukkan nama, panjang, lebar, tinggi (`cm`), dan kapasitas berat maksimum (`kg`) sesuai armada khusus.

### 6.2 Susun Daftar Muatan (`02 Daftar Muatan`)
- **Input manual** *(Admin)*: pilih barang dari dropdown, isi **Qty** (`1` sampai `1500`), **Prio** (`1` sampai `99`), lalu klik **Tambah**. Jika barang yang sama ditambahkan lagi, jumlahnya diakumulasikan.
- **Upload Excel** *(Admin)*:
  1. Klik **Template Excel** untuk mengunduh `Template_Perencanaan_Muatan.xlsx`.
  2. Isi sheet **`Rencana_Muatan`**:
     - `nama_barang` *(wajib)*: harus sama persis dengan yang sudah terdaftar di **Master Barang**.
     - `qty_rencana` *(wajib)*: bilangan bulat `> 0` (total maks. `1500` unit per rencana).
     - `prioritas_tujuan` *(opsional)*: angka `1` sampai `99` (default `1`).
     - `catatan` *(opsional)*: catatan tambahan untuk operator.
  3. Klik **Upload Excel** dan pilih file tersebut.
- **Catatan Rencana (opsional)**: isi tujuan pengiriman atau keterangan rencana (mis. `All BJM`, `Cabang Surabaya`). Nilai ini akan tampil di kolom **Tujuan / Catatan** pada halaman **Ringkasan**.

### 6.3 Jalankan Optimasi Solver Rust
1. Pilih mode optimasi:
   - **Mode Cepat (2 detik)**: cocok untuk pengecekan cepat sehari-hari.
   - **Mode Maksimal (18 detik)**: eksplorasi lebih lama untuk memaksimalkan ruang.
2. Klik **Hitung & Optimasi Muatan**.
3. Setelah selesai, aplikasi menyimpan rencana, menjalankan solver **Rust BRKGA + EMS** dalam satuan millimeter integer (mendukung 6 orientasi rotasi 3D dan validasi *support area* >= 65%), lalu menampilkan hasil langsung di viewport 3D.

### 6.4 Navigasi Visualisasi 3D
- **Putar kamera**: klik kiri + geser.
- **Zoom**: scroll mouse / cubit (*pinch*) di layar sentuh.
- **Geser kamera (*pan*)**: klik kanan + geser.
- **Reset Kamera**: kembalikan sudut pandang awal.
- **Garis oranye**: menandai sisi **pintu belakang** kontainer/truk (area yang dimuat paling akhir).
- **Hover / klik kotak**: melihat nomor urutan muat, SKU, nama barang, koordinat `(X, Y, Z)` cm, dimensi setelah rotasi, serta zona/sisi.
- **Kontrol urutan muat**: gunakan tombol **Sebelumnya**, **Putar** / **Jeda**, **Berikutnya**, **Tampilkan Semua**, atau geser **slider** untuk memantau urutan pemuatan langkah demi langkah.
- Untuk membuka rencana lama, gunakan dropdown **Rencana tersimpan** di bagian atas halaman.

---

## 7. Laporan, Checklist Lapangan & Ekspor (`/report`)

Pilih rencana dari dropdown **Pilih Rencana** di kanan atas halaman.

### 7.1 Ringkasan Utilisasi & Rekap
- **Panel Utilisasi** (hijau tua): menampilkan persentase dan nilai aktual **Utilisasi Volume** (`m³`) dan **Utilisasi Berat** (`kg`).
- **Kartu Ringkasan**: jumlah **Unit Termuat**, **Unit Tidak Muat**, dan progress bar **Checklist Lapangan** (`sudah dicek / total unit`) beserta status rencana.
- **Rekap Barang Masuk (Per SKU)**: daftar barang yang berhasil dimuat beserta total beratnya.
- **Barang Tidak Muat & Alasan**: daftar unit yang gagal masuk beserta penyebabnya (mis. ruang kosong kurang, *support area* < 65%, atau terhalang aturan tumpuk).

### 7.2 Panduan Penataan & Checklist Lapangan
- Gunakan sakelar tampilan:
  - **Per Langkah**: tabel urut `#1`, `#2`, dst. lengkap dengan warna SKU, zona & sisi, koordinat `(X, Y, Z)`, orientasi (`Standar` / `Diputar`), instruksi operator, dan tombol **Lihat di 3D** untuk langsung menyorot kotak tersebut di halaman `/planning`.
  - **Per Grup Zona**: kartu dikelompokkan berdasarkan zona kedalaman & sisi agar mudah dikerjakan bersama di lapangan.
- **Admin** dan **Operator Gudang** dapat mencentang kotak cek pada setiap langkah. Perubahan tersimpan langsung ke database. Jika seluruh langkah sudah tercentang, status rencana otomatis berubah menjadi **`COMPLETED`**.

### 7.3 Ekspor Laporan
- **Export Excel**: mengunduh `Laporan_<Nomor_Rencana>.xlsx` berisi 4 sheet:
  1. `Ringkasan`: informasi kontainer, tanggal, status, utilisasi volume & berat, total unit, dan waktu kalkulasi.
  2. `Rekap_Masuk`: daftar SKU yang termuat lengkap dengan sel warna produk.
  3. `Barang_Tidak_Muat`: daftar SKU yang tidak muat beserta alasannya.
  4. `Panduan_Penataan`: langkah muat lengkap (`X/Y/Z`, dimensi `P/L/T`, rotasi, zona, sisi, instruksi operator, dan warna produk).
- **Export PDF Landscape**: mengunduh PDF A4 *landscape* siap cetak yang menyertakan tangkapan visual 3D kontainer dan tabel panduan penataan untuk operator lapangan.

---

## 8. Manajemen Akses & User (`/users`, Khusus Admin)

Menu **Akses & User** di navbar hanya muncul saat login sebagai **Admin**.

- **Tambah User**: klik **Tambah User**, isi `Username` (min. 3 karakter, huruf/angka/`.`/`_`/`-`), `Nama Tampilan`, pilih `Role` (`Admin` atau `Operator Gudang`), pastikan `Akun Aktif` dicentang, dan isi `Password` (min. 6 karakter).
- **Ubah Role / Status / Reset Password**: klik **Ubah & Password** pada baris akun.
  - Kosongkan kolom **Password Baru** jika tidak ingin mengganti password.
  - Gunakan tombol **Lihat** / **Sembunyikan** untuk memeriksa password baru sebelum disimpan.
  - Hapus centang **Akun Aktif** untuk memblokir sementara akses login tanpa menghapus histori akun.
- **Hapus User**: klik **Hapus** lalu konfirmasi.
- **Pengaman Otomatis**:
  - Admin tidak dapat menghapus, menonaktifkan, atau menurunkan role akun yang sedang digunakan sendiri.
  - Sistem selalu mewajibkan minimal **1 akun Admin aktif** agar tidak terkunci keluar.

---

## 9. Akses dari Komputer / HP di Jaringan Lokal (LAN)

1. Pada komputer server, pastikan aplikasi berjalan (`npm run build && npm run start` disarankan untuk multi-perangkat) dan port TCP **`3000`** sudah diizinkan di firewall.
2. Dari PC/tablet/HP pada jaringan Wi-Fi/LAN yang sama, buka: `http://<IP_SERVER>:3000`.
3. Jangan membuka port `5432` (PostgreSQL) atau `8081` (Solver Rust) ke jaringan.

Detail perintah firewall Windows/Linux tersedia di [`docs/MANUAL_START.md`](MANUAL_START.md#9-akses-dari-jaringan-lokal-lan--wi-fi).

---

## 10. Kendala Umum Penggunaan

| Kendala | Penyebab Umum | Cara Mengatasi |
| :--- | :--- | :--- |
| Tampilan tidak berubah setelah update | Cache browser atau tab lama | Tekan **`Ctrl + Shift + R`** (hard refresh) |
| Tombol **Tambah / Hapus / Optimasi** tidak muncul | Belum login atau login sebagai `Operator Gudang` | Masuk menggunakan akun ber-role **Admin** |
| Menu **Akses & User** tidak terlihat | Akun bukan **Admin** | Masuk sebagai **Admin** |
| Upload Excel Master / Rencana ditolak | Nama sheet salah, file > 5 MB, atau `nama_barang` belum ada di Master | Gunakan template terbaru (`Master_Barang` / `Rencana_Muatan`) dan pastikan nama barang sama persis |
| Optimasi gagal (`solver offline`) | Service Rust port `8081` belum jalan | Jalankan solver Rust dan cek `http://127.0.0.1:8081/health` |
| Tidak bisa login dari perangkat lain (`http://`) | Cookie `Secure` aktif tanpa HTTPS | Set `AUTH_COOKIE_SECURE=false` di `apps/web/.env.local` selama masih menggunakan HTTP lokal |
| Barang tidak dapat dihapus di Master | Masih dipakai oleh rencana muatan | Hapus rencana terkait terlebih dahulu atau pertahankan demi histori |

# Manual Start Aplikasi: CargoPlan 3D

Panduan ini berisi langkah menyalakan, memeriksa, menghentikan, dan mengatasi kendala umum aplikasi **CargoPlan 3D** di **Windows (PowerShell)** dan **Linux (Bash)**.

## 1. Ringkasan Komponen & Port

| Komponen | Lokasi | Port | Fungsi |
| :--- | :--- | :--- | :--- |
| PostgreSQL 19 | Service Windows `postgresql-x64-19` / systemd `postgresql` | `5432` | Menyimpan master barang, kontainer, rencana, urutan 3D, checklist, dan user RBAC |
| Solver Rust | `services/solver-rust/target/release/cargoplan-solver-rust` (`.exe` di Windows) | `8081` | Mesin optimasi 3D bin packing (BRKGA + EMS, satuan mm integer) |
| Web App (Next.js) | `apps/web` | `3000` | UI (`/database`, `/planning`, `/report`), API, visualisasi Three.js, ekspor Excel/PDF |

## 2. Start Harian (Setelah Setup Awal Selesai)

### Langkah 1: Pastikan PostgreSQL 19 berjalan

**Windows (PowerShell):**

```powershell
Get-Service postgresql-x64-19
```

Jika status bukan `Running`, nyalakan service (PowerShell **Run as administrator**):

```powershell
Start-Service postgresql-x64-19
```

**Linux (Bash):**

```bash
sudo systemctl status postgresql
```

Jika status bukan `active (running)`, nyalakan service:

```bash
sudo systemctl start postgresql
```

### Langkah 2: Jalankan Solver Rust (Terminal 1)

**Windows (PowerShell):**

```powershell
cd D:\Project\cargoplan-3d\services\solver-rust
.\target\release\cargoplan-solver-rust.exe
```

**Linux (Bash):**

```bash
cd /path/to/cargoplan-3d/services/solver-rust
./target/release/cargoplan-solver-rust
```

Biarkan jendela terminal ini tetap terbuka selama aplikasi dipakai.

### Langkah 3: Jalankan Web App (Terminal 2)

Mode pengembangan (`dev`):

```bash
cd apps/web
npm run dev
```

Atau mode produksi (`build` sekali, lalu `start`):

```bash
cd apps/web
npm run build
npm run start
```

### Langkah 4: Buka Aplikasi

Buka browser ke: `http://localhost:3000`

- Masuk sebagai **Admin** untuk kelola master barang, upload Excel, buat rencana, dan jalankan optimasi.
- Masuk sebagai **Operator Gudang** untuk membaca rencana 3D, laporan, dan memperbarui checklist lapangan.

## 3. Verifikasi Cepat

**Windows (PowerShell):**

```powershell
Invoke-RestMethod http://127.0.0.1:8081/health
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

**Linux (Bash):**

```bash
curl -sS http://127.0.0.1:8081/health && echo
curl -sS http://127.0.0.1:3000/api/health && echo
```

Hasil yang diharapkan:
- Port `8081`: `status = ok`, `service = cargoplan-solver-rust`.
- Port `3000`: `status = ok`, `database = ok`, `solver = ok`.

## 4. Cara Menghentikan Aplikasi

- Pada Terminal 1 (Solver Rust): tekan `Ctrl + C`.
- Pada Terminal 2 (Web App): tekan `Ctrl + C`.
- PostgreSQL dapat dibiarkan tetap berjalan.

Jika proses solver berjalan di background (tanpa jendela terminal):

**Windows (PowerShell):**

```powershell
Get-Process cargoplan-solver-rust -ErrorAction SilentlyContinue | Stop-Process -Force
```

**Linux (Bash):**

```bash
pkill -f cargoplan-solver-rust || true
```

## 5. Setup Awal (Hanya Sekali / Pindah Komputer)

1. Pastikan terpasang:
   - **Windows**: **PostgreSQL 19**, **Node.js 26 LTS**, **Rust (`stable-x86_64-pc-windows-gnu`) + WinLibs MinGW-w64** (atau Docker Desktop).
   - **Linux** (contoh Debian/Ubuntu): **PostgreSQL 19**, **Node.js 26 LTS**, **Rust (`rustup`)**, serta paket build C (`build-essential`, `pkg-config`).
2. Clone repository jika di komputer baru:

```bash
git clone https://github.com/taufiqrom/cargoplan-3d.git
cd cargoplan-3d
```

3. Pastikan berada di prompt shell biasa (`PS ...>` atau `$`), bukan di dalam `psql` (`postgres-#`). Jika masih di `psql`, ketik `\q` lalu Enter.
4. Buat database dan jalankan **1 skrip instalasi lengkap** `db/install_all.sql` (berisi skema inti, tabel user RBAC, 12 preset kontainer & trucking, contoh master barang, dan view):

**Windows (PowerShell):**

```powershell
psql -U postgres -c "CREATE DATABASE cargoplan_3d;"
psql -U postgres -d cargoplan_3d -f db\install_all.sql
```

**Linux (Bash):**

```bash
sudo -u postgres psql -c "CREATE DATABASE cargoplan_3d;"
psql -h localhost -U postgres -d cargoplan_3d -f db/install_all.sql
```

*(Jika user `postgres` belum punya password di Linux, atur dulu lewat `sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD '<PASSWORD_KUAT>';"`. Untuk upgrade database lama yang sudah ada, jalankan `db/install_all.sql` atau migrasi terpisah di `db/init/` seperti `003_trucking_presets.sql`.)*

Daftar 12 preset `master_kontainer` bawaan (dimensi interior rata-rata):

| Kode | Nama | P x L x T (cm) | Volume (m³) | Maks Berat (kg) |
| :--- | :--- | :--- | ---: | ---: |
| `bv_std` | Blind Van (Gran Max / L300) | 210 x 140 x 125 | 3.68 | 800 |
| `pickup_box` | Pickup Box (L300 / Carry) | 235 x 160 x 135 | 5.08 | 1.000 |
| `pickup_bak` | Pickup Bak (L300 / Carry) | 240 x 165 x 120 | 4.75 | 1.000 |
| `cde_box` | CDE Box (Engkel 4 Roda) | 310 x 165 x 165 | 8.44 | 2.000 |
| `cdd_box` | CDD Box (Double 6 Roda) | 420 x 190 x 190 | 15.16 | 4.000 |
| `cdd_long` | CDD Long Box | 530 x 200 x 210 | 22.26 | 5.000 |
| `20std` | 20ft Standard | 590 x 235 x 239 | 33.14 | 28.000 |
| `fuso_box` | Fuso Box (Medium Truck) | 600 x 230 x 230 | 31.74 | 8.000 |
| `tronton_box` | Tronton Box (10 Roda) | 940 x 240 x 240 | 54.14 | 15.000 |
| `wingbox` | Tronton Wingbox | 940 x 240 x 245 | 55.27 | 18.000 |
| `40std` | 40ft Standard | 1203 x 235 x 239 | 67.57 | 26.500 |
| `40hc` | 40ft High Cube | 1203 x 235 x 269 | 76.05 | 26.480 |

5. Salin konfigurasi environment dan isi nilainya:

**Windows (PowerShell):**

```powershell
Copy-Item .env.example apps\web\.env.local
```

**Linux (Bash):**

```bash
cp .env.example apps/web/.env.local
```

Edit `apps/web/.env.local`:
- `POSTGRES_PASSWORD`: password user `postgres`.
- `DATABASE_URL`: `postgresql://postgres:<PASSWORD_URL_ENCODED>@localhost:5432/cargoplan_3d` (pastikan ada karakter `@` sebelum `localhost`, dan URL-encode karakter khusus seperti `@`, `#`, `:`, `/`, `%`, `&`).
- `AUTH_SECRET`: string acak minimal 32 karakter (di Linux bisa dibuat dengan `openssl rand -hex 32`).
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`: akun Admin awal.
- `OPERATOR_USERNAME` / `OPERATOR_PASSWORD`: akun Operator Gudang awal.

6. Install dependensi web dan seed akun awal:

```bash
cd apps/web
npm install
npm run seed:users
```

7. Build & uji solver Rust:

```bash
cd services/solver-rust
cargo test
cargo build --release
```

## 6. Rebuild Setelah Mengubah Kode Rust

Jika ada perubahan di `services/solver-rust/src/`:

**Windows (PowerShell):**

```powershell
Get-Process cargoplan-solver-rust -ErrorAction SilentlyContinue | Stop-Process -Force
cd D:\Project\cargoplan-3d\services\solver-rust
cargo test
cargo build --release
.\target\release\cargoplan-solver-rust.exe
```

**Linux (Bash):**

```bash
pkill -f cargoplan-solver-rust || true
cd /path/to/cargoplan-3d/services/solver-rust
cargo test
cargo build --release
./target/release/cargoplan-solver-rust
```

## 7. Alternatif Docker Compose (Windows & Linux)

**Windows (PowerShell):**

```powershell
Copy-Item apps\web\.env.local .env
# Hanya solver Rust (tetap memakai PostgreSQL 19 lokal & npm run dev):
docker compose up -d --build solver-rust
```

**Linux (Bash):**

```bash
cp apps/web/.env.local .env
# Hanya solver Rust (tetap memakai PostgreSQL 19 lokal & npm run dev):
docker compose up -d --build solver-rust
```

Untuk menjalankan seluruh stack lewat Docker (`docker compose up --build`), hentikan service PostgreSQL lokal terlebih dahulu (`Stop-Service postgresql-x64-19` di Windows atau `sudo systemctl stop postgresql` di Linux) agar port `5432` tidak bentrok.

## 8. Troubleshooting Singkat

| Gejala / Error | Penyebab | Solusi |
| :--- | :--- | :--- |
| `invalid command \Project` di terminal | Menjalankan perintah `psql -f ...` saat masih di dalam prompt `postgres-#` | Ketik `\q`, lalu jalankan perintah `psql` di PowerShell |
| `FATAL: password authentication failed for user "Postgres"` | Nama user huruf besar (`P`) | Gunakan huruf kecil: `psql -U postgres` |
| `error: password authentication failed for user "postgres"` saat `npm run seed:users` | `DATABASE_URL` tidak sama dengan `POSTGRES_PASSWORD` (masih `CHANGE_ME`) | Perbarui `DATABASE_URL` di `apps/web/.env.local` |
| `TypeError: Invalid URL` saat `npm run seed:users` | Karakter `@` hilang sebelum `localhost` atau karakter khusus di password belum di-URL-encode | Perbaiki format `postgresql://postgres:<enc>@localhost:5432/cargoplan_3d` |
| Tombol **Hitung & Optimasi Muatan** gagal (`solver offline`) | `cargoplan-solver-rust.exe` belum jalan | Jalankan Langkah 2 di atas, lalu cek `http://127.0.0.1:8081/health` |
| `cargo` atau `psql` tidak dikenali di terminal | Terminal dibuka sebelum instalasi atau update `PATH` | Tutup lalu buka terminal baru |
| `eval() is not supported` atau error Trusted Types saat `npm run dev` | Kebijakan CSP produksi aktif di mode dev | Pastikan memakai `next.config.ts` terbaru (Trusted Types report-only di dev, enforce di produksi) lalu hard refresh `Ctrl + Shift + R` |
| Upload Excel Master / Rencana ditolak | Nama sheet salah, ukuran > 5 MB, atau `nama_barang` belum ada di Master | Gunakan template terbaru dari tombol **Download Template Excel** (`Master_Barang` untuk master, `Rencana_Muatan` untuk perencanaan) |

## 9. Akses dari Jaringan Lokal (LAN / Wi-Fi)

Script `npm run dev` dan `npm run start` di `apps/web/package.json` sudah di-bind ke `0.0.0.0:3000`, sehingga dapat diakses dari perangkat lain (PC/tablet/HP) dalam satu jaringan. Untuk penggunaan harian antar perangkat, disarankan memakai mode produksi:

```bash
cd apps/web
npm run build
npm run start
```

### Buka Firewall Hanya untuk Port `3000`

Jangan membuka port `5432` (PostgreSQL) maupun `8081` (Solver Rust) ke jaringan; keduanya cukup diakses secara internal oleh web app melalui `localhost`.

**Windows (PowerShell Run as Administrator):**

```powershell
# Cek IP lokal komputer server
Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object InterfaceAlias, IPAddress

# Izinkan akses TCP 3000 hanya pada jaringan Private (kantor/rumah)
New-NetFirewallRule -DisplayName "CargoPlan 3D Web (Port 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
```

**Linux (Bash):**

```bash
# Cek IP lokal server
hostname -I

# Izinkan akses TCP 3000 (ufw)
sudo ufw allow 3000/tcp
```

Akses dari perangkat lain di jaringan yang sama melalui browser:

```text
http://<IP_SERVER>:3000
```

Pastikan `AUTH_COOKIE_SECURE=false` di `apps/web/.env.local` selama masih memakai `http://` di jaringan lokal (set `true` hanya setelah memakai HTTPS/reverse proxy).

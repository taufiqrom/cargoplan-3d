# CargoPlan 3D

Aplikasi perencanaan, optimasi 3D bin packing, dan panduan penataan muatan kontainer.

## Struktur Monorepo

- `docs/MANUAL_GUIDE.md`: Panduan penggunaan lengkap untuk Admin & Operator Gudang.
- `docs/MANUAL_START.md`: Panduan instalasi, start/stop harian (Windows & Linux), dan akses jaringan LAN.
- `docs/ARSITEKTUR.md`: Panduan arsitektur sistem dan stack.
- `docs/schema_postgresql.sql`: Skema database PostgreSQL 19 (native `uuidv7()`).
- `db/install_all.sql`: Skrip instalasi database **1 kali jalan** (gabungan skema inti, tabel RBAC, 12 preset kontainer & trucking, contoh barang, dan view; aman dijalankan ulang).
- `db/init/`: Skrip migrasi terpisah untuk inisialisasi otomatis Docker (`001_schema_postgresql.sql`, `002_auth_rbac.sql`, `003_trucking_presets.sql`).
- `services/solver-rust/`: HTTP microservice Rust (Axum + Tokio) untuk optimasi BRKGA + EMS dalam satuan milimeter integer.
- `apps/web/`: Aplikasi Next.js 16 + React 19.3 + TypeScript + Tailwind CSS + Three.js.
- `docker-compose.yml`: Orkestrasi PostgreSQL 19, `solver-rust`, dan `web`.

## Persiapan Lokal

Panduan harian dan troubleshooting lengkap tersedia di [`docs/MANUAL_START.md`](docs/MANUAL_START.md) (Windows PowerShell & Linux Bash).

1. Salin `.env.example` menjadi `.env` (untuk Docker) dan `apps/web/.env.local` (untuk mode lokal), lalu isi `POSTGRES_PASSWORD`, `DATABASE_URL`, `AUTH_SECRET` (>= 32 karakter acak), serta password awal `ADMIN_PASSWORD` dan `OPERATOR_PASSWORD`.
2. Buat database `cargoplan_3d` di PostgreSQL 19 dan jalankan **1 skrip instalasi lengkap** `db/install_all.sql`:

**Windows (PowerShell):**
```powershell
Copy-Item .env.example apps\web\.env.local
psql -U postgres -c "CREATE DATABASE cargoplan_3d;"
psql -U postgres -d cargoplan_3d -f db\install_all.sql
```

**Linux (Bash):**
```bash
cp .env.example apps/web/.env.local
sudo -u postgres psql -c "CREATE DATABASE cargoplan_3d;"
psql -h localhost -U postgres -d cargoplan_3d -f db/install_all.sql
```

*(Untuk upgrade database lama yang sudah memiliki skema awal, cukup jalankan `db/init/003_trucking_presets.sql` atau `db/install_all.sql` karena bersifat idempoten. Docker Compose otomatis menjalankan seluruh file di `db/init/`.)*

Preset yang otomatis tersedia (12 tipe): Blind Van, Pickup Box, Pickup Bak, CDE Box, CDD Box, CDD Long Box, Fuso Box, Tronton Box, Tronton Wingbox, `20ft Standard`, `40ft Standard`, dan `40ft High Cube`. Detail ukuran ada di [`docs/MANUAL_START.md`](docs/MANUAL_START.md).

3. Seed akun RBAC (`ADMIN` dan `OPERATOR_GUDANG`):

```bash
cd apps/web
npm install
npm run seed:users
```

4. Jalankan solver Rust (memerlukan `rustup` + linker C/C++ seperti `build-essential` di Linux, atau Docker):

```bash
cd services/solver-rust
cargo test
cargo run --release
```

5. Jalankan web app:

```bash
cd apps/web
npm run dev
```

## Menjalankan dengan Docker Compose

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
# Edit .env dan ganti seluruh nilai CHANGE_ME
docker compose up --build
```

**Linux (Bash):**
```bash
cp .env.example .env
# Edit .env dan ganti seluruh nilai CHANGE_ME
docker compose up --build
```

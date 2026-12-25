# CargoPlan 3D

Aplikasi perencanaan, optimasi 3D bin packing, dan panduan penataan muatan kontainer.

## Struktur Monorepo

- `docs/ARSITEKTUR.md`: Panduan arsitektur sistem dan stack.
- `docs/schema_postgresql.sql`: Skema database PostgreSQL 19 (native `uuidv7()`).
- `db/init/`: Skrip inisialisasi database (`001_schema_postgresql.sql` dan `002_auth_rbac.sql`).
- `services/solver-rust/`: HTTP microservice Rust (Axum + Tokio) untuk optimasi BRKGA + EMS dalam satuan milimeter integer.
- `apps/web/`: Aplikasi Next.js 16 + React 19.3 + TypeScript + Tailwind CSS + Three.js.
- `docker-compose.yml`: Orkestrasi PostgreSQL 19, `solver-rust`, dan `web`.

## Persiapan Lokal (Windows PowerShell)

1. Salin `.env.example` menjadi `.env` (dan `apps/web/.env.local`), lalu isi `POSTGRES_PASSWORD`, `AUTH_SECRET` (>= 32 karakter acak), serta password awal `ADMIN_PASSWORD` dan `OPERATOR_PASSWORD`.
2. Buat database `cargoplan_3d` di PostgreSQL 19 dan jalankan skrip skema:

```powershell
psql -U postgres -c "CREATE DATABASE cargoplan_3d;"
psql -U postgres -d cargoplan_3d -f db\init\001_schema_postgresql.sql
psql -U postgres -d cargoplan_3d -f db\init\002_auth_rbac.sql
```

3. Seed akun RBAC (`ADMIN` dan `OPERATOR_GUDANG`):

```powershell
cd apps\web
npm run seed:users
```

4. Jalankan solver Rust (memerlukan `rustup` + linker C/C++ atau Docker):

```powershell
cd services\solver-rust
cargo test
cargo run --release
```

5. Jalankan web app:

```powershell
cd apps\web
npm run dev
```

## Menjalankan dengan Docker Compose

```powershell
Copy-Item .env.example .env
# Edit .env dan ganti seluruh nilai CHANGE_ME
docker compose up --build
```

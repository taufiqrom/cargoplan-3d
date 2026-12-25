# Arsitektur Sistem — CargoPlan 3D

Dokumen ini merupakan panduan arsitektur teknis untuk pengembangan aplikasi **CargoPlan 3D** (Optimasi Muatan Kontainer 3D) dari tahap prototipe menuju sistem produksi (*multi-user*).

## 1. Ringkasan *Tech Stack* & Versi (Standar Keamanan Des 2026)

Seluruh komponen menggunakan versi stabil atau LTS terbaru untuk menjamin performa tinggi sekaligus menutup celah keamanan yang diketahui (*zero known high-severity vulnerabilities*).

| Lapisan | Teknologi | Versi Minimum | Peran & Alasan Pemilihan |
| :--- | :--- | :--- | :--- |
| **Database** | **PostgreSQL** | **PostgreSQL 19** | Mendukung `uuidv7()` bawaan (*native*) untuk *primary key* berurutan waktu, performa *indexing* optimal, dan *patch* keamanan terkini. |
| **Fullstack / Web** | **Next.js** + **Node.js** | **Next.js 16.5.2 (Active LTS)** / **Node.js 26 LTS (Lithium)** | Node.js 26 memiliki dukungan keamanan panjang hingga April 2029. Next.js 16.5.2 menutup celah keamanan *high severity*. |
| **Frontend UI** | **React** + **Three.js** | **React 19.3** | Mendukung **Trusted Types** secara bawaan di browser untuk mencegah XSS (*Cross-Site Scripting*), aman untuk aplikasi visualisasi 3D. |
| **3D Solver Engine** | **Rust** | **Rust 1.100.1 (Stable)** | Sangat cepat untuk menghitung ribuan kombinasi *3D Bin Packing* (**BRKGA + EMS**) serta *memory-safe* (mencegah *buffer overflow*). |
| **Import / Export** | **SheetJS (`xlsx`)** & **jsPDF** | Terbaru | Mendukung *upload* template Excel terpisah, ekspor multi-sheet Excel, dan laporan PDF *landscape* panduan lapangan. |

---

## 2. Diagram Alur Arsitektur

```text
[ Browser / User (Admin & Operator Gudang) ]
       │ (HTTPS + CSP + Trusted Types)
       ▼
[ Frontend: Next.js 16.5.2 + React 19.3 + Three.js ]
   ├── /database  : CRUD Master Barang + Upload/Download Template Excel
   ├── /planning  : Pilih Kontainer, Upload Rencana, Visualisasi 3D Interaktif
   └── /report    : Ringkasan, Panduan Penataan Lapangan, Checklist, Ekspor PDF/Excel
       │
       ▼
[ Backend API: Node.js 26 LTS (Next.js Route Handlers) ]
   ├── Validasi Input & Sanitasi Excel (Cegah Formula Injection)
   ├── Manajemen Akses (RBAC: Admin vs Operator Gudang)
   │
   ├──► [ Solver Service: Rust 1.100.1 (Axum/Tokio) ]
   │        • Algoritma: BRKGA + Empty Maximal Spaces (EMS)
   │        • Satuan Internal: Milimeter (Integer)
   │        • 6 Orientasi Rotasi 3D + Validasi Support Area ≥ 65%
   │
   └──► [ Database: PostgreSQL 19 ]
            • master_barang, master_kontainer
            • rencana_muatan, detail_rencana_muatan
            • hasil_penataan_3d, view v_panduan_penataan
```

---

## 3. Struktur Direktori Proyek (Monorepo)

```text
cargoplan-3d/
├── docs/
│   ├── ARSITEKTUR.md
│   └── schema_postgresql.sql
├── apps/
│   └── web/                          # Next.js 16.5.2 (App Router)
│       ├── src/
│       │   ├── app/
│       │   │   ├── database/         # Halaman Master Barang
│       │   │   ├── planning/         # Halaman Perencanaan & 3D
│       │   │   ├── report/           # Halaman Laporan & Panduan Penataan
│       │   │   └── api/
│       │   │       ├── items/        # CRUD & Import Excel Master
│       │   │       ├── plans/        # CRUD & Import Excel Rencana
│       │   │       ├── optimize/     # Proxy ke Solver Rust
│       │   │       └── checklist/    # Update status muat lapangan
│       │   ├── components/           # Three.js Viewer, Tabel, Modal
│       │   └── lib/                  # DB Client (ORM), Validator Excel
│       └── package.json
├── services/
│   └── solver-rust/                  # Rust 1.100.1 (BRKGA + EMS)
│       ├── src/
│       │   ├── main.rs               # HTTP Server (Axum)
│       │   ├── models.rs             # Struct Kontainer, Kargo, EMS
│       │   ├── ems.rs                # Logika pemecahan 6 sub-ruang kosong
│       │   └── brkga.rs              # Mesin evolusi Biased Random-Key GA
│       └── Cargo.toml
└── docker-compose.yml                # Orkestrasi PostgreSQL 19, Web, & Solver
```

---

## 4. Desain Mesin Optimasi (`services/solver-rust`)

Untuk kargo yang **sangat bervariasi (heterogen / *loose cargo*)** dengan prioritas **utilisasi ruang maksimal**, mesin optimasi menggunakan pendekatan hibrida 2 lapis:

1. **Lapisan *Decoder* — *Empty Maximal Spaces (EMS)***
   * Menyimpan seluruh daftar balok ruang kosong terbesar di dalam kontainer.
   * Setiap kali kotak ditempatkan, ruang yang beririsan dipotong menjadi maksimal **6 sub-ruang baru**, lalu ruang kecil/redundan (*subset*) dieliminasi.
   * Mendukung **6 orientasi rotasi 3D** dan validasi *support area* minimal **65%**.
2. **Lapisan *Metaheuristic* — *BRKGA***
   * Setiap kromosom sepanjang `2N` menentukan urutan masuk barang (`N` pertama) dan preferensi rotasi (`N` kedua).
   * Mendukung mode **Optimasi Cepat (2 detik)** dan **Optimasi Maksimal (15–30 detik)**.
   * Seluruh dimensi dikirim dan dihitung dalam satuan **milimeter (*integer*)** untuk menghindari *floating-point error*.

---

## 5. Checklist Keamanan Wajib (Production)

- [ ] **Cegah SQL Injection:** Gunakan *parameterized queries* atau ORM (Drizzle/Prisma) untuk semua transaksi ke PostgreSQL 19.
- [ ] **Keamanan Upload Excel:** Batasi ukuran file maks 5 MB, cek MIME type `.xlsx`/`.xls`, dan sanitasi karakter awal formula (`=`, `+`, `-`, `@`) untuk mencegah *CSV/Formula Injection*.
- [ ] **Keamanan Browser:** Aktifkan header *Content Security Policy (CSP)* dan dukungan *Trusted Types* di React 19.3.
- [ ] **Audit Dependensi:** Jalankan `npm audit` dan `cargo audit` di *pipeline* CI/CD sebelum *deployment*.
- [ ] **RBAC Sederhana:** Pisahkan hak akses **Admin** (kelola master barang & jalankan optimasi) dan **Operator Gudang** (baca panduan 3D & centang checklist lapangan).
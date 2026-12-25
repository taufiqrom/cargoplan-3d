-- ============================================================================
-- SKEMA DATABASE POSTGRESQL 19 - CARGOPLAN 3D (OPTIMASI MUATAN KONTAINER)
-- ============================================================================
-- Jalankan script ini pada database PostgreSQL 19 Anda untuk menggantikan
-- penyimpanan localStorage dari mockup CargoPlan 3D menjadi database relasional.

-- PostgreSQL 19 sudah mendukung uuidv7() secara native tanpa perlu ekstensi pgcrypto
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. FUNGSI TRIGGER OTOMATIS UNTUK updated_at
-- ============================================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 2. TABEL MASTER BARANG (Katalog Dimensi & Aturan Fisik)
-- ============================================================================
CREATE TABLE master_barang (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    sku VARCHAR(50) NOT NULL UNIQUE,
    nama_barang VARCHAR(150) NOT NULL,
    panjang_cm NUMERIC(8,2) NOT NULL CHECK (panjang_cm > 0),
    lebar_cm NUMERIC(8,2) NOT NULL CHECK (lebar_cm > 0),
    tinggi_cm NUMERIC(8,2) NOT NULL CHECK (tinggi_cm > 0),
    -- Volume otomatis dihitung dalam meter kubik (m3)
    volume_m3 NUMERIC(12,6) GENERATED ALWAYS AS ((panjang_cm * lebar_cm * tinggi_cm) / 1000000.0) STORED,
    berat_kg NUMERIC(10,2) NOT NULL CHECK (berat_kg > 0),
    warna_hex VARCHAR(7) NOT NULL DEFAULT '#3B82F6' CHECK (warna_hex ~ '^#[0-9A-Fa-f]{6}$'),
    boleh_ditumpuk BOOLEAN NOT NULL DEFAULT TRUE,
    boleh_rotasi BOOLEAN NOT NULL DEFAULT TRUE,
    is_fragile BOOLEAN NOT NULL DEFAULT FALSE,
    maks_beban_tumpuk_kg NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (maks_beban_tumpuk_kg >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_master_barang_updated_at
BEFORE UPDATE ON master_barang
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_master_barang_sku ON master_barang(sku);
CREATE INDEX idx_master_barang_nama ON master_barang(nama_barang);

-- ============================================================================
-- 3. TABEL MASTER KONTAINER (Tipe & Kapasitas)
-- ============================================================================
CREATE TABLE master_kontainer (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    kode_tipe VARCHAR(20) NOT NULL UNIQUE, -- cth: '20std', '40std', '40hc'
    nama_kontainer VARCHAR(100) NOT NULL,
    panjang_cm NUMERIC(8,2) NOT NULL CHECK (panjang_cm > 0),
    lebar_cm NUMERIC(8,2) NOT NULL CHECK (lebar_cm > 0),
    tinggi_cm NUMERIC(8,2) NOT NULL CHECK (tinggi_cm > 0),
    volume_m3 NUMERIC(12,4) GENERATED ALWAYS AS ((panjang_cm * lebar_cm * tinggi_cm) / 1000000.0) STORED,
    maks_berat_kg NUMERIC(10,2) NOT NULL CHECK (maks_berat_kg > 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- ============================================================================
-- 4. TABEL RENCANA MUATAN (Header Transaksi Perencanaan / Stuffing)
-- ============================================================================
CREATE TABLE rencana_muatan (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    nomor_rencana VARCHAR(50) NOT NULL UNIQUE,
    tanggal_rencana DATE NOT NULL DEFAULT CURRENT_DATE,
    kontainer_id UUID REFERENCES master_kontainer(id),
    -- Dimensi snapshot (berguna jika menggunakan kontainer kustom)
    nama_kontainer VARCHAR(100) NOT NULL,
    kontainer_panjang_cm NUMERIC(8,2) NOT NULL,
    kontainer_lebar_cm NUMERIC(8,2) NOT NULL,
    kontainer_tinggi_cm NUMERIC(8,2) NOT NULL,
    kontainer_maks_berat_kg NUMERIC(10,2) NOT NULL,
    -- Ringkasan hasil optimasi
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'OPTIMIZED', 'COMPLETED', 'CANCELLED')),
    utilisasi_volume_pct NUMERIC(5,2) DEFAULT 0,
    utilisasi_berat_pct NUMERIC(5,2) DEFAULT 0,
    total_volume_termuat_m3 NUMERIC(12,4) DEFAULT 0,
    total_berat_termuat_kg NUMERIC(12,2) DEFAULT 0,
    total_unit_termuat INTEGER DEFAULT 0,
    total_unit_tidak_muat INTEGER DEFAULT 0,
    waktu_kalkulasi_ms INTEGER DEFAULT 0,
    catatan TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_rencana_muatan_updated_at
BEFORE UPDATE ON rencana_muatan
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 5. TABEL DETAIL RENCANA MUATAN (Daftar Input Barang & Qty)
-- ============================================================================
CREATE TABLE detail_rencana_muatan (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    rencana_id UUID NOT NULL REFERENCES rencana_muatan(id) ON DELETE CASCADE,
    barang_id UUID NOT NULL REFERENCES master_barang(id),
    qty_rencana INTEGER NOT NULL CHECK (qty_rencana > 0),
    qty_termuat INTEGER NOT NULL DEFAULT 0 CHECK (qty_termuat >= 0),
    qty_tidak_muat INTEGER NOT NULL DEFAULT 0 CHECK (qty_tidak_muat >= 0),
    prioritas_tujuan INTEGER NOT NULL DEFAULT 1,
    catatan TEXT,
    UNIQUE (rencana_id, barang_id)
);

-- ============================================================================
-- 6. TABEL HASIL PENATAAN 3D (Urutan Muat Lapangan & Koordinat X, Y, Z)
-- ============================================================================
CREATE TABLE hasil_penataan_3d (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    rencana_id UUID NOT NULL REFERENCES rencana_muatan(id) ON DELETE CASCADE,
    barang_id UUID NOT NULL REFERENCES master_barang(id),
    urutan_muat INTEGER NOT NULL CHECK (urutan_muat > 0),
    -- Koordinat posisi sudut kiri-bawah-belakang di dalam kontainer (cm)
    posisi_x_cm NUMERIC(8,2) NOT NULL CHECK (posisi_x_cm >= 0),
    posisi_y_cm NUMERIC(8,2) NOT NULL CHECK (posisi_y_cm >= 0),
    posisi_z_cm NUMERIC(8,2) NOT NULL CHECK (posisi_z_cm >= 0),
    -- Dimensi setelah rotasi 3D (cm)
    dimensi_l_cm NUMERIC(8,2) NOT NULL,
    dimensi_w_cm NUMERIC(8,2) NOT NULL,
    dimensi_h_cm NUMERIC(8,2) NOT NULL,
    is_diputar BOOLEAN NOT NULL DEFAULT FALSE,
    zona_kedalaman VARCHAR(50),
    sisi_posisi VARCHAR(30),
    instruksi_operator TEXT,
    sudah_dimuat_lapangan BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (rencana_id, urutan_muat)
);

CREATE INDEX idx_hasil_penataan_rencana ON hasil_penataan_3d(rencana_id, urutan_muat);

-- ============================================================================
-- 7. SEED DATA AWAL (Preset Kontainer & Contoh Master Barang)
-- ============================================================================
INSERT INTO master_kontainer (kode_tipe, nama_kontainer, panjang_cm, lebar_cm, tinggi_cm, maks_berat_kg) VALUES
('20std', '20ft Standard', 590, 235, 239, 28000),
('40std', '40ft Standard', 1203, 235, 239, 26500),
('40hc',  '40ft High Cube', 1203, 235, 269, 26480)
ON CONFLICT (kode_tipe) DO NOTHING;

INSERT INTO master_barang (sku, nama_barang, panjang_cm, lebar_cm, tinggi_cm, berat_kg, warna_hex, boleh_ditumpuk, boleh_rotasi, is_fragile, maks_beban_tumpuk_kg) VALUES
('PAL-01', 'Palet Kertas HVS A4',   120, 100, 90, 420.0, '#6366F1', TRUE,  TRUE, FALSE, 500),
('BRG-01', 'Karton Gelas Kaca',      45,  35, 30,  12.0, '#F59E0B', FALSE, TRUE, TRUE,    0),
('AC-01',  'Unit AC Split Outdoor',  85,  35, 65,  28.0, '#10B981', TRUE,  TRUE, FALSE, 150),
('KOPI-1', 'Mesin Kopi Komersial',   60,  50, 70,  35.5, '#3B82F6', TRUE,  TRUE, FALSE, 150),
('TV-55',  'LED TV 55 Inch',        135,  18, 82,  18.5, '#EF4444', FALSE, TRUE, TRUE,    0),
('SNK-01', 'Dus Snack Ringan',       50,  40, 40,   6.5, '#EC4899', TRUE,  TRUE, FALSE,  40)
ON CONFLICT (sku) DO NOTHING;

-- ============================================================================
-- 8. CONTOH VIEW UNTUK LAPORAN PANDUAN PENATAAN LAPANGAN
-- ============================================================================
CREATE OR REPLACE VIEW v_panduan_penataan AS
SELECT
    r.nomor_rencana,
    h.urutan_muat,
    b.sku,
    b.nama_barang,
    h.posisi_x_cm,
    h.posisi_y_cm,
    h.posisi_z_cm,
    h.dimensi_l_cm,
    h.dimensi_w_cm,
    h.dimensi_h_cm,
    h.is_diputar,
    h.zona_kedalaman,
    h.sisi_posisi,
    h.instruksi_operator,
    h.sudah_dimuat_lapangan
FROM hasil_penataan_3d h
JOIN rencana_muatan r ON r.id = h.rencana_id
JOIN master_barang b ON b.id = h.barang_id
ORDER BY r.nomor_rencana, h.urutan_muat;
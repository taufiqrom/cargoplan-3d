-- ============================================================================
-- MIGRASI 003: PRESET ARMADA TRUCKING & BOX PICKUP (INDONESIA)
-- ============================================================================
-- Dimensi interior rata-rata dalam cm dan kapasitas muat maksimum dalam kg.
-- Idempoten: aman dijalankan berulang kali.

INSERT INTO master_kontainer (kode_tipe, nama_kontainer, panjang_cm, lebar_cm, tinggi_cm, maks_berat_kg, is_active) VALUES
('bv_std',      'Blind Van (Gran Max / L300)', 210, 140, 125,   800, TRUE),
('pickup_box',  'Pickup Box (L300 / Carry)',   235, 160, 135,  1000, TRUE),
('pickup_bak',  'Pickup Bak (L300 / Carry)',   240, 165, 120,  1000, TRUE),
('cde_box',     'CDE Box (Engkel 4 Roda)',     310, 165, 165,  2000, TRUE),
('cdd_box',     'CDD Box (Double 6 Roda)',     420, 190, 190,  4000, TRUE),
('cdd_long',    'CDD Long Box',                530, 200, 210,  5000, TRUE),
('fuso_box',    'Fuso Box (Medium Truck)',     600, 230, 230,  8000, TRUE),
('tronton_box', 'Tronton Box (10 Roda)',       940, 240, 240, 15000, TRUE),
('wingbox',     'Tronton Wingbox',             940, 240, 245, 18000, TRUE)
ON CONFLICT (kode_tipe) DO NOTHING;

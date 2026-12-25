export interface MasterBarang {
  id: string;
  sku: string;
  nama_barang: string;
  panjang_cm: number;
  lebar_cm: number;
  tinggi_cm: number;
  volume_m3: number;
  berat_kg: number;
  warna_hex: string;
  boleh_ditumpuk: boolean;
  boleh_rotasi: boolean;
  is_fragile: boolean;
  maks_beban_tumpuk_kg: number;
  created_at: string;
  updated_at: string;
}

export interface MasterKontainer {
  id: string;
  kode_tipe: string;
  nama_kontainer: string;
  panjang_cm: number;
  lebar_cm: number;
  tinggi_cm: number;
  volume_m3: number;
  maks_berat_kg: number;
  is_active: boolean;
}

export interface RencanaMuatan {
  id: string;
  nomor_rencana: string;
  tanggal_rencana: string;
  kontainer_id: string | null;
  nama_kontainer: string;
  kontainer_panjang_cm: number;
  kontainer_lebar_cm: number;
  kontainer_tinggi_cm: number;
  kontainer_maks_berat_kg: number;
  status: "DRAFT" | "OPTIMIZED" | "COMPLETED" | "CANCELLED";
  utilisasi_volume_pct: number;
  utilisasi_berat_pct: number;
  total_volume_termuat_m3: number;
  total_berat_termuat_kg: number;
  total_unit_termuat: number;
  total_unit_tidak_muat: number;
  waktu_kalkulasi_ms: number;
  catatan: string | null;
  created_at: string;
  updated_at: string;
}

export interface DetailRencanaMuatan {
  id: string;
  rencana_id: string;
  barang_id: string;
  sku: string;
  nama_barang: string;
  warna_hex: string;
  panjang_cm: number;
  lebar_cm: number;
  tinggi_cm: number;
  berat_kg: number;
  qty_rencana: number;
  qty_termuat: number;
  qty_tidak_muat: number;
  prioritas_tujuan: number;
  catatan: string | null;
}

export interface PlacementRow {
  id: string;
  rencana_id: string;
  barang_id: string;
  urutan_muat: number;
  sku: string;
  nama_barang: string;
  warna_hex: string;
  is_fragile: boolean;
  berat_kg: number;
  posisi_x_cm: number;
  posisi_y_cm: number;
  posisi_z_cm: number;
  dimensi_l_cm: number;
  dimensi_w_cm: number;
  dimensi_h_cm: number;
  is_diputar: boolean;
  zona_kedalaman: string | null;
  sisi_posisi: string | null;
  instruksi_operator: string | null;
  sudah_dimuat_lapangan: boolean;
}

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  role: "ADMIN" | "OPERATOR_GUDANG";
}

export interface AppUserRecord {
  id: string;
  username: string;
  display_name: string;
  role: "ADMIN" | "OPERATOR_GUDANG";
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

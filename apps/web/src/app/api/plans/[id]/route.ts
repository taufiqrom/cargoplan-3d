import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";

const uuidSchema = z.string().uuid();

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID rencana tidak valid." }, { status: 400 });
  }

  try {
    const planRes = await query(
      `SELECT id, nomor_rencana, tanggal_rencana::text AS tanggal_rencana, kontainer_id,
              nama_kontainer,
              kontainer_panjang_cm::float8 AS kontainer_panjang_cm,
              kontainer_lebar_cm::float8 AS kontainer_lebar_cm,
              kontainer_tinggi_cm::float8 AS kontainer_tinggi_cm,
              kontainer_maks_berat_kg::float8 AS kontainer_maks_berat_kg,
              status,
              utilisasi_volume_pct::float8 AS utilisasi_volume_pct,
              utilisasi_berat_pct::float8 AS utilisasi_berat_pct,
              total_volume_termuat_m3::float8 AS total_volume_termuat_m3,
              total_berat_termuat_kg::float8 AS total_berat_termuat_kg,
              total_unit_termuat, total_unit_tidak_muat, waktu_kalkulasi_ms,
              catatan, created_at, updated_at
       FROM rencana_muatan
       WHERE id = $1`,
      [id]
    );
    if (planRes.rows.length === 0) {
      return NextResponse.json({ error: "Rencana tidak ditemukan." }, { status: 404 });
    }
    const plan = planRes.rows[0];

    const detailsRes = await query(
      `SELECT d.id, d.rencana_id, d.barang_id, b.sku, b.nama_barang, b.warna_hex,
              b.panjang_cm::float8 AS panjang_cm,
              b.lebar_cm::float8 AS lebar_cm,
              b.tinggi_cm::float8 AS tinggi_cm,
              b.berat_kg::float8 AS berat_kg,
              d.qty_rencana, d.qty_termuat, d.qty_tidak_muat, d.prioritas_tujuan, d.catatan
       FROM detail_rencana_muatan d
       JOIN master_barang b ON b.id = d.barang_id
       WHERE d.rencana_id = $1
       ORDER BY d.prioritas_tujuan ASC, b.sku ASC`,
      [id]
    );

    // Join v_panduan_penataan view with hasil_penataan_3d ids/colors for 3D viewer & checklist.
    const placementsRes = await query(
      `SELECT h.id, h.rencana_id, h.barang_id, v.urutan_muat, v.sku, v.nama_barang,
              b.warna_hex, b.is_fragile, b.berat_kg::float8 AS berat_kg,
              v.posisi_x_cm::float8 AS posisi_x_cm,
              v.posisi_y_cm::float8 AS posisi_y_cm,
              v.posisi_z_cm::float8 AS posisi_z_cm,
              v.dimensi_l_cm::float8 AS dimensi_l_cm,
              v.dimensi_w_cm::float8 AS dimensi_w_cm,
              v.dimensi_h_cm::float8 AS dimensi_h_cm,
              v.is_diputar, v.zona_kedalaman, v.sisi_posisi,
              v.instruksi_operator, v.sudah_dimuat_lapangan
       FROM v_panduan_penataan v
       JOIN hasil_penataan_3d h ON h.urutan_muat = v.urutan_muat AND h.rencana_id = $1
       JOIN master_barang b ON b.id = h.barang_id
       WHERE v.nomor_rencana = $2
       ORDER BY v.urutan_muat ASC`,
      [id, plan.nomor_rencana]
    );

    return NextResponse.json({
      plan,
      details: detailsRes.rows,
      placements: placementsRes.rows,
    });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal mengambil detail rencana." }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID rencana tidak valid." }, { status: 400 });
  }

  try {
    const { rowCount } = await query(`DELETE FROM rencana_muatan WHERE id = $1`, [id]);
    if (!rowCount) {
      return NextResponse.json({ error: "Rencana tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menghapus rencana." }, { status: 500 });
  }
}

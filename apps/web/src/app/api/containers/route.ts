import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";

export async function GET() {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const { rows } = await query(
      `SELECT id, kode_tipe, nama_kontainer,
              panjang_cm::float8 AS panjang_cm,
              lebar_cm::float8 AS lebar_cm,
              tinggi_cm::float8 AS tinggi_cm,
              volume_m3::float8 AS volume_m3,
              maks_berat_kg::float8 AS maks_berat_kg,
              is_active
       FROM master_kontainer
       WHERE is_active = TRUE
       ORDER BY panjang_cm ASC, tinggi_cm ASC`
    );
    return NextResponse.json({ containers: rows });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json(
        { error: "Database PostgreSQL 19 belum terhubung atau skema belum diinisialisasi." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Gagal mengambil master kontainer." }, { status: 500 });
  }
}

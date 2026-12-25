import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import { itemSchema } from "@/lib/validation";

const uuidSchema = z.string().uuid();

const SELECT_ITEM_COLS = `
  id, sku, nama_barang,
  panjang_cm::float8 AS panjang_cm,
  lebar_cm::float8 AS lebar_cm,
  tinggi_cm::float8 AS tinggi_cm,
  volume_m3::float8 AS volume_m3,
  berat_kg::float8 AS berat_kg,
  warna_hex, boleh_ditumpuk, boleh_rotasi, is_fragile,
  maks_beban_tumpuk_kg::float8 AS maks_beban_tumpuk_kg,
  created_at, updated_at
`;

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID barang tidak valid." }, { status: 400 });
  }

  try {
    const body = await req.json();
    const parsed = itemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data barang tidak valid." },
        { status: 400 }
      );
    }
    const d = parsed.data;
    const { rows } = await query(
      `UPDATE master_barang
       SET sku=$1, nama_barang=$2, panjang_cm=$3, lebar_cm=$4, tinggi_cm=$5,
           berat_kg=$6, warna_hex=$7, boleh_ditumpuk=$8, boleh_rotasi=$9,
           is_fragile=$10, maks_beban_tumpuk_kg=$11
       WHERE id=$12
       RETURNING ${SELECT_ITEM_COLS}`,
      [
        d.sku,
        d.nama_barang,
        d.panjang_cm,
        d.lebar_cm,
        d.tinggi_cm,
        d.berat_kg,
        d.warna_hex,
        d.boleh_ditumpuk,
        d.boleh_rotasi,
        d.is_fragile,
        d.maks_beban_tumpuk_kg,
        id,
      ]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Barang tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ item: rows[0] });
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code === "23505") {
      return NextResponse.json({ error: "SKU sudah dipakai barang lain." }, { status: 409 });
    }
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal memperbarui barang." }, { status: 500 });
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
    return NextResponse.json({ error: "ID barang tidak valid." }, { status: 400 });
  }

  try {
    const { rowCount } = await query(`DELETE FROM master_barang WHERE id = $1`, [id]);
    if (!rowCount) {
      return NextResponse.json({ error: "Barang tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code === "23503") {
      return NextResponse.json(
        { error: "Barang masih dipakai dalam rencana muatan dan tidak dapat dihapus." },
        { status: 409 }
      );
    }
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menghapus barang." }, { status: 500 });
  }
}

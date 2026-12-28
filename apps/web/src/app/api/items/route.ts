import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import { itemSchema } from "@/lib/validation";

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

export async function GET(req: NextRequest) {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (q) {
      const like = `%${q}%`;
      const { rows } = await query(
        `SELECT ${SELECT_ITEM_COLS}
         FROM master_barang
         WHERE sku ILIKE $1 OR nama_barang ILIKE $1
         ORDER BY sku ASC`,
        [like]
      );
      return NextResponse.json({ items: rows });
    }
    const { rows } = await query(
      `SELECT ${SELECT_ITEM_COLS} FROM master_barang ORDER BY sku ASC`
    );
    return NextResponse.json({ items: rows });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json(
        { error: "Database PostgreSQL 19 belum terhubung atau skema belum dijalankan." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Gagal memuat master barang." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = itemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Input barang tidak valid." },
        { status: 400 }
      );
    }
    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO master_barang
         (sku, nama_barang, panjang_cm, lebar_cm, tinggi_cm, berat_kg, warna_hex,
          boleh_ditumpuk, boleh_rotasi, is_fragile, maks_beban_tumpuk_kg)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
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
      ]
    );
    return NextResponse.json({ item: rows[0] }, { status: 201 });
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code === "23505") {
      return NextResponse.json({ error: "SKU sudah terdaftar." }, { status: 409 });
    }
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menambahkan barang." }, { status: 500 });
  }
}

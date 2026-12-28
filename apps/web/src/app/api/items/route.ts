import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import { itemSchema } from "@/lib/validation";

const bulkDeleteSchema = z.union([
  z.object({
    all: z.literal(true),
  }),
  z.object({
    ids: z.array(z.string().uuid()).min(1, "Pilih minimal 1 barang untuk dihapus.").max(1000),
  }),
]);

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

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = bulkDeleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Permintaan hapus tidak valid." },
        { status: 400 }
      );
    }

    const deleteAll = "all" in parsed.data;
    const ids = "ids" in parsed.data ? parsed.data.ids : [];

    const { rows } = await query<{ deleted_count: number; skipped_skus: string[] }>(
      `WITH targets AS (
         SELECT id, sku
         FROM master_barang
         WHERE ($1::boolean = TRUE OR id = ANY($2::uuid[]))
       ),
       in_use AS (
         SELECT DISTINCT t.id, t.sku
         FROM targets t
         WHERE EXISTS (SELECT 1 FROM detail_rencana_muatan d WHERE d.barang_id = t.id)
            OR EXISTS (SELECT 1 FROM hasil_penataan_3d h WHERE h.barang_id = t.id)
       ),
       deleted AS (
         DELETE FROM master_barang
         WHERE id IN (SELECT id FROM targets)
           AND id NOT IN (SELECT id FROM in_use)
         RETURNING id
       )
       SELECT
         (SELECT COUNT(*)::int FROM deleted) AS deleted_count,
         COALESCE((SELECT array_agg(sku ORDER BY sku) FROM in_use), '{}'::text[]) AS skipped_skus`,
      [deleteAll, ids]
    );

    const deletedCount = rows[0]?.deleted_count ?? 0;
    const skippedSkus = rows[0]?.skipped_skus ?? [];

    if (deletedCount === 0 && skippedSkus.length > 0) {
      const preview = skippedSkus.slice(0, 5).join(", ");
      return NextResponse.json(
        {
          error: `Tidak ada barang yang dapat dihapus karena masih dipakai dalam rencana muatan (${preview}${skippedSkus.length > 5 ? ", ..." : ""}).`,
          deleted: 0,
          skipped: skippedSkus.length,
          skipped_skus: skippedSkus,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      deleted: deletedCount,
      skipped: skippedSkus.length,
      skipped_skus: skippedSkus,
    });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menghapus barang." }, { status: 500 });
  }
}

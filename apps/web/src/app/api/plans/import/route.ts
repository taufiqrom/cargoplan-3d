import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import {
  readSheetRows,
  sanitizeImportText,
  validateExcelFile,
  validateZipMagicBytes,
} from "@/lib/excel";

interface MatchedItem {
  id: string;
  sku: string;
  nama_barang: string;
  warna_hex: string;
  panjang_cm: number;
  lebar_cm: number;
  tinggi_cm: number;
  berat_kg: number;
}

function normalizeRowKeys(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.trim().toLowerCase()] = v;
  }
  return out;
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Pilih file Excel rencana muatan." }, { status: 400 });
    }

    const fileError = validateExcelFile(file);
    if (fileError) {
      return NextResponse.json({ error: fileError }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!validateZipMagicBytes(buffer, file.name)) {
      return NextResponse.json({ error: "Format biner Excel tidak valid." }, { status: 400 });
    }

    const rawRows = readSheetRows(buffer, "Rencana_Muatan");
    if (rawRows.length === 0) {
      return NextResponse.json(
        { error: "Sheet Rencana_Muatan kosong atau tidak ditemukan." },
        { status: 400 }
      );
    }

    const requested: Array<{
      nameKey: string;
      skuKey: string;
      label: string;
      qty: number;
      priority: number;
      note: string;
      rowNum: number;
    }> = [];
    const errors: string[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const r = normalizeRowKeys(rawRows[i]);
      const nameRaw = sanitizeImportText(r.nama_barang ?? r.nama);
      const skuRaw = sanitizeImportText(r.sku);
      if (!nameRaw && !skuRaw) continue;

      const label = nameRaw || skuRaw;
      const qtyRaw = String(r.qty_rencana ?? r.qty ?? "").trim().replace(",", ".");
      const qty = Math.floor(Number(qtyRaw));
      const priorityRaw = Number(String(r.prioritas_tujuan ?? r.prioritas ?? 1).trim());
      const priority = Number.isFinite(priorityRaw)
        ? Math.min(99, Math.max(1, Math.floor(priorityRaw)))
        : 1;
      const note = sanitizeImportText(r.catatan).slice(0, 300);

      if (!Number.isFinite(qty) || qty <= 0) {
        errors.push(`Baris ${i + 2} (${label}): qty_rencana harus bilangan bulat > 0.`);
        continue;
      }
      requested.push({
        nameKey: nameRaw.toLowerCase(),
        skuKey: skuRaw.toUpperCase(),
        label,
        qty,
        priority,
        note,
        rowNum: i + 2,
      });
    }

    if (requested.length === 0) {
      return NextResponse.json(
        { error: errors[0] ?? "Tidak ada baris rencana valid.", errors: errors.slice(0, 100) },
        { status: 400 }
      );
    }

    const names = [...new Set(requested.map((x) => x.nameKey).filter(Boolean))];
    const skus = [...new Set(requested.map((x) => x.skuKey).filter(Boolean))];
    const { rows: catalog } = await query<MatchedItem>(
      `SELECT id, sku, nama_barang, warna_hex,
              panjang_cm::float8 AS panjang_cm,
              lebar_cm::float8 AS lebar_cm,
              tinggi_cm::float8 AS tinggi_cm,
              berat_kg::float8 AS berat_kg
       FROM master_barang
       WHERE LOWER(TRIM(nama_barang)) = ANY($1::text[])
          OR UPPER(TRIM(sku)) = ANY($2::text[])`,
      [names, skus]
    );
    const byName = new Map(catalog.map((c) => [c.nama_barang.trim().toLowerCase(), c]));
    const bySku = new Map(catalog.map((c) => [c.sku.trim().toUpperCase(), c]));

    // Aggregate duplicate items inside the uploaded sheet.
    const merged = new Map<
      string,
      {
        barang_id: string;
        sku: string;
        nama_barang: string;
        warna_hex: string;
        qty_rencana: number;
        prioritas_tujuan: number;
        catatan: string;
      }
    >();

    for (const row of requested) {
      const item = (row.nameKey ? byName.get(row.nameKey) : undefined) ??
        (row.skuKey ? bySku.get(row.skuKey) : undefined);
      if (!item) {
        errors.push(`Baris ${row.rowNum}: "${row.label}" belum terdaftar di Master Barang.`);
        continue;
      }
      const prev = merged.get(item.id);
      if (prev) {
        prev.qty_rencana += row.qty;
        if (row.note) {
          prev.catatan = prev.catatan ? `${prev.catatan}; ${row.note}` : row.note;
        }
      } else {
        merged.set(item.id, {
          barang_id: item.id,
          sku: item.sku,
          nama_barang: item.nama_barang,
          warna_hex: item.warna_hex,
          qty_rencana: row.qty,
          prioritas_tujuan: row.priority,
          catatan: row.note,
        });
      }
    }

    const lines = [...merged.values()];
    if (lines.length === 0) {
      return NextResponse.json(
        {
          error: errors[0] ?? "Tidak ada nama_barang yang cocok dengan Master Barang.",
          errors: errors.slice(0, 100),
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      lines,
      skipped: errors.length,
      errors: errors.slice(0, 100),
    });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal membaca file Excel rencana." }, { status: 500 });
  }
}

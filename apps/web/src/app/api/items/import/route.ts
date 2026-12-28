import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { requireRole } from "@/lib/auth";
import { generateSkuFromName, pickDistinctColor } from "@/lib/colors";
import { isPgMissingTableOrConnError, withTransaction } from "@/lib/db";
import {
  parseBoolCell,
  readSheetRows,
  sanitizeImportText,
  validateExcelFile,
  validateZipMagicBytes,
} from "@/lib/excel";
import { itemSchema } from "@/lib/validation";

function normalizeRowKeys(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.trim().toLowerCase()] = v;
  }
  return out;
}

function parseNumberCell(value: unknown): number | string {
  if (typeof value === "number") return value;
  const cleaned = sanitizeImportText(value).replace(/\s+/g, "").replace(",", ".");
  if (!cleaned) return "";
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : cleaned;
}

interface ExistingItemRef {
  id: string;
  sku: string;
  nama_barang: string;
  warna_hex: string;
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Pilih file Excel terlebih dahulu." }, { status: 400 });
    }

    const fileError = validateExcelFile(file);
    if (fileError) {
      return NextResponse.json({ error: fileError }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!validateZipMagicBytes(buffer, file.name)) {
      return NextResponse.json(
        { error: "Isi file bukan berkas Excel (.xlsx/.xls) yang valid." },
        { status: 400 }
      );
    }

    const rawRows = readSheetRows(buffer, "Master_Barang");
    if (rawRows.length === 0) {
      return NextResponse.json(
        { error: "Sheet Master_Barang kosong atau tidak ditemukan." },
        { status: 400 }
      );
    }

    const summary = await withTransaction(async (client) => {
      const { rows: existing } = await client.query<ExistingItemRef>(
        `SELECT id, sku, nama_barang, warna_hex FROM master_barang`
      );

      const usedColors = new Set(existing.map((e) => e.warna_hex.toUpperCase()));
      const usedSkus = new Set(existing.map((e) => e.sku.toUpperCase()));
      const bySku = new Map(existing.map((e) => [e.sku.toUpperCase(), e]));
      const byName = new Map(existing.map((e) => [e.nama_barang.trim().toLowerCase(), e]));

      const validItems: Array<z.infer<typeof itemSchema>> = [];
      const errors: string[] = [];

      for (let i = 0; i < rawRows.length; i++) {
        const r = normalizeRowKeys(rawRows[i]);
        const nama = sanitizeImportText(r.nama_barang ?? r.nama);
        const skuInput = sanitizeImportText(r.sku);
        if (!nama && !skuInput) continue;

        if (!nama) {
          errors.push(`Baris ${i + 2}: nama_barang wajib diisi.`);
          continue;
        }

        const matchedExisting = skuInput
          ? bySku.get(skuInput.toUpperCase())
          : byName.get(nama.toLowerCase());

        const sku = matchedExisting
          ? matchedExisting.sku
          : skuInput || generateSkuFromName(nama, usedSkus);

        const hexRaw = sanitizeImportText(r.warna_hex);
        let warnaHex: string;
        if (/^#[0-9A-Fa-f]{6}$/.test(hexRaw)) {
          warnaHex = hexRaw.toUpperCase();
          usedColors.add(warnaHex);
        } else if (matchedExisting && /^#[0-9A-Fa-f]{6}$/.test(matchedExisting.warna_hex)) {
          warnaHex = matchedExisting.warna_hex.toUpperCase();
        } else {
          warnaHex = pickDistinctColor(usedColors);
        }

        const maxLoadRaw = r.maks_beban_tumpuk_kg;
        const candidate = {
          sku,
          nama_barang: nama,
          panjang_cm: parseNumberCell(r.panjang_cm),
          lebar_cm: parseNumberCell(r.lebar_cm),
          tinggi_cm: parseNumberCell(r.tinggi_cm),
          berat_kg: parseNumberCell(r.berat_kg),
          warna_hex: warnaHex,
          boleh_ditumpuk: parseBoolCell(r.boleh_ditumpuk, true),
          boleh_rotasi: parseBoolCell(r.boleh_rotasi, true),
          is_fragile: parseBoolCell(r.is_fragile, false),
          maks_beban_tumpuk_kg:
            maxLoadRaw === "" || maxLoadRaw == null ? 0 : parseNumberCell(maxLoadRaw),
        };

        const parsed = itemSchema.safeParse(candidate);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          const field = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
          errors.push(`Baris ${i + 2} (${nama}): ${field}${issue?.message ?? "Data tidak valid"}`);
          continue;
        }

        validItems.push(parsed.data);
        // Track newly staged items so duplicate names inside one sheet stay consistent.
        if (!matchedExisting) {
          const ref: ExistingItemRef = {
            id: "",
            sku: parsed.data.sku,
            nama_barang: parsed.data.nama_barang,
            warna_hex: parsed.data.warna_hex,
          };
          bySku.set(parsed.data.sku.toUpperCase(), ref);
          byName.set(parsed.data.nama_barang.trim().toLowerCase(), ref);
        }
      }

      if (validItems.length === 0) {
        return { imported: 0, errors };
      }

      let count = 0;
      for (const d of validItems) {
        await client.query(
          `INSERT INTO master_barang
             (sku, nama_barang, panjang_cm, lebar_cm, tinggi_cm, berat_kg, warna_hex,
              boleh_ditumpuk, boleh_rotasi, is_fragile, maks_beban_tumpuk_kg)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           ON CONFLICT (sku) DO UPDATE SET
             nama_barang = EXCLUDED.nama_barang,
             panjang_cm = EXCLUDED.panjang_cm,
             lebar_cm = EXCLUDED.lebar_cm,
             tinggi_cm = EXCLUDED.tinggi_cm,
             berat_kg = EXCLUDED.berat_kg,
             warna_hex = EXCLUDED.warna_hex,
             boleh_ditumpuk = EXCLUDED.boleh_ditumpuk,
             boleh_rotasi = EXCLUDED.boleh_rotasi,
             is_fragile = EXCLUDED.is_fragile,
             maks_beban_tumpuk_kg = EXCLUDED.maks_beban_tumpuk_kg`,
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
        count++;
      }

      return { imported: count, errors };
    });

    if (summary.imported === 0) {
      return NextResponse.json(
        {
          error: summary.errors[0] ?? "Tidak ada baris valid untuk diimpor.",
          errors: summary.errors.slice(0, 100),
          skipped: summary.errors.length,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      imported: summary.imported,
      skipped: summary.errors.length,
      errors: summary.errors.slice(0, 100),
    });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal memproses import Excel." }, { status: 500 });
  }
}

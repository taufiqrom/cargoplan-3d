import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import { buildWorkbookBuffer } from "@/lib/excel";

interface MasterBarangExportRow {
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
}

export async function GET() {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const { rows } = await query<MasterBarangExportRow>(
      `SELECT sku, nama_barang,
              panjang_cm::float8 AS panjang_cm,
              lebar_cm::float8 AS lebar_cm,
              tinggi_cm::float8 AS tinggi_cm,
              volume_m3::float8 AS volume_m3,
              berat_kg::float8 AS berat_kg,
              warna_hex, boleh_ditumpuk, boleh_rotasi, is_fragile,
              maks_beban_tumpuk_kg::float8 AS maks_beban_tumpuk_kg
       FROM master_barang
       ORDER BY sku ASC`
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "Belum ada data master barang untuk di-backup." },
        { status: 404 }
      );
    }

    const buffer = buildWorkbookBuffer([
      {
        name: "Master_Barang",
        rows: rows.map((item) => ({
          sku: item.sku,
          nama_barang: item.nama_barang,
          panjang_cm: item.panjang_cm,
          lebar_cm: item.lebar_cm,
          tinggi_cm: item.tinggi_cm,
          volume_m3: Number(item.volume_m3.toFixed(6)),
          berat_kg: item.berat_kg,
          warna_hex: item.warna_hex,
          boleh_ditumpuk: item.boleh_ditumpuk ? "YA" : "TIDAK",
          boleh_rotasi: item.boleh_rotasi ? "YA" : "TIDAK",
          is_fragile: item.is_fragile ? "YA" : "TIDAK",
          maks_beban_tumpuk_kg: item.maks_beban_tumpuk_kg,
        })),
      },
    ]);

    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `Backup_Master_Barang_${stamp}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json(
        { error: "Database PostgreSQL 19 belum terhubung atau skema belum dijalankan." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Gagal membuat file backup Excel." },
      { status: 500 }
    );
  }
}

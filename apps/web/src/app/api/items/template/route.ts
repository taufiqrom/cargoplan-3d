import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { buildWorkbookBuffer } from "@/lib/excel";

export async function GET() {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  const buffer = buildWorkbookBuffer([
    {
      name: "Panduan",
      rows: [
        { Kolom: "nama_barang", Wajib: "Ya", Keterangan: "Nama lengkap barang, maks 150 karakter" },
        { Kolom: "panjang_cm", Wajib: "Ya", Keterangan: "Panjang dalam sentimeter (> 0)" },
        { Kolom: "lebar_cm", Wajib: "Ya", Keterangan: "Lebar dalam sentimeter (> 0)" },
        { Kolom: "tinggi_cm", Wajib: "Ya", Keterangan: "Tinggi dalam sentimeter (> 0)" },
        { Kolom: "berat_kg", Wajib: "Ya", Keterangan: "Berat satuan dalam kilogram (> 0)" },
        { Kolom: "boleh_ditumpuk", Wajib: "Tidak", Keterangan: "Isi YA atau TIDAK (default YA)" },
        { Kolom: "boleh_rotasi", Wajib: "Tidak", Keterangan: "Isi YA atau TIDAK (default YA)" },
        { Kolom: "is_fragile", Wajib: "Tidak", Keterangan: "Isi YA atau TIDAK (default TIDAK)" },
        { Kolom: "maks_beban_tumpuk_kg", Wajib: "Tidak", Keterangan: "0 berarti tidak dibatasi selain aturan stackable" },
        { Kolom: "(otomatis) sku", Wajib: "Otomatis", Keterangan: "Dibuat otomatis dari nama_barang jika kolom sku tidak disertakan" },
        { Kolom: "(otomatis) warna_hex", Wajib: "Otomatis", Keterangan: "Diatur otomatis berbeda untuk setiap produk" },
      ],
    },
    {
      name: "Master_Barang",
      rows: [
        {
          nama_barang: "Karton Produk Contoh",
          panjang_cm: 60,
          lebar_cm: 40,
          tinggi_cm: 40,
          berat_kg: 15,
          boleh_ditumpuk: "YA",
          boleh_rotasi: "YA",
          is_fragile: "TIDAK",
          maks_beban_tumpuk_kg: 120,
        },
      ],
    },
  ]);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Template_Master_Barang.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}

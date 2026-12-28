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
        { Kolom: "nama_barang", Wajib: "Ya", Keterangan: "Harus sama dengan nama_barang yang sudah ada di Master Barang" },
        { Kolom: "qty_rencana", Wajib: "Ya", Keterangan: "Jumlah unit bulat (> 0, maks total 1500 unit per rencana)" },
        { Kolom: "prioritas_tujuan", Wajib: "Tidak", Keterangan: "Angka 1 sampai 99 (default 1)" },
        { Kolom: "catatan", Wajib: "Tidak", Keterangan: "Catatan tambahan untuk operator (opsional)" },
      ],
    },
    {
      name: "Rencana_Muatan",
      rows: [
        { nama_barang: "Palet Kertas HVS A4", qty_rencana: 4, prioritas_tujuan: 1, catatan: "Muat paling belakang" },
        { nama_barang: "Unit AC Split Outdoor", qty_rencana: 8, prioritas_tujuan: 1, catatan: "" },
        { nama_barang: "Karton Gelas Kaca", qty_rencana: 10, prioritas_tujuan: 2, catatan: "Barang rapuh" },
      ],
    },
  ]);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Template_Perencanaan_Muatan.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}

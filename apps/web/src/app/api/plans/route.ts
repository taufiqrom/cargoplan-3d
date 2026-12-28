import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query, withTransaction } from "@/lib/db";
import { planCreateSchema } from "@/lib/validation";

const SELECT_PLAN_COLS = `
  id, nomor_rencana, tanggal_rencana::text AS tanggal_rencana, kontainer_id,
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
`;

function generatePlanNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(Math.random() * 9000 + 1000);
  return `PLAN-${y}${m}${d}-${rand}`;
}

export async function GET() {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const { rows } = await query(
      `SELECT ${SELECT_PLAN_COLS} FROM rencana_muatan ORDER BY created_at DESC LIMIT 100`
    );
    return NextResponse.json({ plans: rows });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json(
        { error: "Database PostgreSQL 19 belum terhubung atau skema belum diinisialisasi." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Gagal mengambil daftar rencana." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = planCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data rencana tidak valid." },
        { status: 400 }
      );
    }
    const d = parsed.data;
    const nomorRencana = d.nomor_rencana || generatePlanNumber();
    const tanggalRencana = d.tanggal_rencana || new Date().toISOString().slice(0, 10);

    const created = await withTransaction(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO rencana_muatan
           (nomor_rencana, tanggal_rencana, kontainer_id, nama_kontainer,
            kontainer_panjang_cm, kontainer_lebar_cm, kontainer_tinggi_cm,
            kontainer_maks_berat_kg, status, catatan)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'DRAFT',$9)
         RETURNING ${SELECT_PLAN_COLS}`,
        [
          nomorRencana,
          tanggalRencana,
          d.kontainer_id ?? null,
          d.nama_kontainer,
          d.kontainer_panjang_cm,
          d.kontainer_lebar_cm,
          d.kontainer_tinggi_cm,
          d.kontainer_maks_berat_kg,
          d.catatan ?? null,
        ]
      );
      const plan = rows[0];
      for (const line of d.items) {
        await client.query(
          `INSERT INTO detail_rencana_muatan
             (rencana_id, barang_id, qty_rencana, prioritas_tujuan, catatan)
           VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (rencana_id, barang_id) DO UPDATE SET
             qty_rencana = EXCLUDED.qty_rencana,
             prioritas_tujuan = EXCLUDED.prioritas_tujuan,
             catatan = EXCLUDED.catatan`,
          [plan.id, line.barang_id, line.qty_rencana, line.prioritas_tujuan, line.catatan ?? null]
        );
      }
      return plan;
    });

    return NextResponse.json({ plan: created }, { status: 201 });
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code === "23505") {
      return NextResponse.json({ error: "Nomor rencana sudah digunakan." }, { status: 409 });
    }
    if (code === "23503") {
      return NextResponse.json(
        { error: "Referensi kontainer atau barang tidak ditemukan." },
        { status: 400 }
      );
    }
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menyimpan rencana muatan." }, { status: 500 });
  }
}

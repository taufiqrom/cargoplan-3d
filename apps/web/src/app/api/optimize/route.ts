import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query, withTransaction } from "@/lib/db";
import { optimizeSchema } from "@/lib/validation";

interface PlanHeader {
  id: string;
  kontainer_panjang_cm: number;
  kontainer_lebar_cm: number;
  kontainer_tinggi_cm: number;
  kontainer_maks_berat_kg: number;
}

interface PlanLine {
  barang_id: string;
  sku: string;
  nama_barang: string;
  panjang_cm: number;
  lebar_cm: number;
  tinggi_cm: number;
  berat_kg: number;
  qty_rencana: number;
  prioritas_tujuan: number;
  boleh_ditumpuk: boolean;
  boleh_rotasi: boolean;
  is_fragile: boolean;
  maks_beban_tumpuk_kg: number;
}

interface SolverPlacement {
  load_order: number;
  item_id: string;
  x_mm: number;
  y_mm: number;
  z_mm: number;
  l_mm: number;
  w_mm: number;
  h_mm: number;
  rotated: boolean;
  depth_zone: string;
  side_position: string;
  operator_instruction: string;
}

interface SolverUnplaced {
  item_id: string;
  qty_unplaced: number;
  reason: string;
}

interface SolverResponse {
  volume_utilization_pct: number;
  weight_utilization_pct: number;
  total_volume_loaded_mm3: number;
  total_weight_loaded_g: number;
  total_units_loaded: number;
  total_units_unplaced: number;
  calculation_time_ms: number;
  placements: SolverPlacement[];
  unplaced: SolverUnplaced[];
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = optimizeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Parameter optimasi tidak valid." },
        { status: 400 }
      );
    }
    const { rencana_id, mode } = parsed.data;

    const planRes = await query<PlanHeader>(
      `SELECT id,
              kontainer_panjang_cm::float8 AS kontainer_panjang_cm,
              kontainer_lebar_cm::float8 AS kontainer_lebar_cm,
              kontainer_tinggi_cm::float8 AS kontainer_tinggi_cm,
              kontainer_maks_berat_kg::float8 AS kontainer_maks_berat_kg
       FROM rencana_muatan WHERE id = $1`,
      [rencana_id]
    );
    if (planRes.rows.length === 0) {
      return NextResponse.json({ error: "Rencana tidak ditemukan." }, { status: 404 });
    }
    const plan = planRes.rows[0];

    const linesRes = await query<PlanLine>(
      `SELECT d.barang_id, b.sku, b.nama_barang,
              b.panjang_cm::float8 AS panjang_cm,
              b.lebar_cm::float8 AS lebar_cm,
              b.tinggi_cm::float8 AS tinggi_cm,
              b.berat_kg::float8 AS berat_kg,
              d.qty_rencana, d.prioritas_tujuan,
              b.boleh_ditumpuk, b.boleh_rotasi, b.is_fragile,
              b.maks_beban_tumpuk_kg::float8 AS maks_beban_tumpuk_kg
       FROM detail_rencana_muatan d
       JOIN master_barang b ON b.id = d.barang_id
       WHERE d.rencana_id = $1`,
      [rencana_id]
    );
    if (linesRes.rows.length === 0) {
      return NextResponse.json(
        { error: "Rencana belum memiliki daftar barang." },
        { status: 400 }
      );
    }

    // Convert cm -> integer mm, kg -> integer grams for exact Rust solver arithmetic.
    const solverPayload = {
      container: {
        length_mm: Math.round(plan.kontainer_panjang_cm * 10),
        width_mm: Math.round(plan.kontainer_lebar_cm * 10),
        height_mm: Math.round(plan.kontainer_tinggi_cm * 10),
        max_weight_g: Math.round(plan.kontainer_maks_berat_kg * 1000),
      },
      items: linesRes.rows.map((l) => ({
        item_id: l.barang_id,
        sku: l.sku,
        name: l.nama_barang,
        length_mm: Math.round(l.panjang_cm * 10),
        width_mm: Math.round(l.lebar_cm * 10),
        height_mm: Math.round(l.tinggi_cm * 10),
        weight_g: Math.round(l.berat_kg * 1000),
        qty: l.qty_rencana,
        priority: l.prioritas_tujuan,
        stackable: l.boleh_ditumpuk,
        rotatable: l.boleh_rotasi,
        fragile: l.is_fragile,
        max_stack_load_g: Math.round(l.maks_beban_tumpuk_kg * 1000),
      })),
      mode,
      time_limit_ms: mode === "max" ? 18_000 : 2_000,
    };

    const solverUrl = process.env.SOLVER_URL || "http://localhost:8081";
    const timeoutMs = Number(process.env.SOLVER_TIMEOUT_MS || "45000");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let solverRes: Response;
    try {
      solverRes = await fetch(`${solverUrl}/optimize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(solverPayload),
        signal: controller.signal,
        cache: "no-store",
      });
    } catch {
      return NextResponse.json(
        {
          error:
            "Layanan solver Rust tidak dapat dihubungi di " +
            solverUrl +
            ". Pastikan services/solver-rust sudah berjalan.",
        },
        { status: 503 }
      );
    } finally {
      clearTimeout(timer);
    }

    if (!solverRes.ok) {
      const errBody = await solverRes.json().catch(() => ({}));
      const msg =
        typeof errBody.error === "string"
          ? errBody.error
          : `Solver mengembalikan status ${solverRes.status}`;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const result = (await solverRes.json()) as SolverResponse;

    // Count loaded units per barang_id and map unplaced reasons.
    const loadedCount = new Map<string, number>();
    for (const p of result.placements) {
      loadedCount.set(p.item_id, (loadedCount.get(p.item_id) ?? 0) + 1);
    }
    const unplacedMap = new Map<string, SolverUnplaced>();
    for (const u of result.unplaced) {
      unplacedMap.set(u.item_id, u);
    }

    await withTransaction(async (client) => {
      await client.query(`DELETE FROM hasil_penataan_3d WHERE rencana_id = $1`, [rencana_id]);

      for (const p of result.placements) {
        await client.query(
          `INSERT INTO hasil_penataan_3d
             (rencana_id, barang_id, urutan_muat, posisi_x_cm, posisi_y_cm, posisi_z_cm,
              dimensi_l_cm, dimensi_w_cm, dimensi_h_cm, is_diputar,
              zona_kedalaman, sisi_posisi, instruksi_operator, sudah_dimuat_lapangan)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,FALSE)`,
          [
            rencana_id,
            p.item_id,
            p.load_order,
            p.x_mm / 10,
            p.y_mm / 10,
            p.z_mm / 10,
            p.l_mm / 10,
            p.w_mm / 10,
            p.h_mm / 10,
            p.rotated,
            p.depth_zone,
            p.side_position,
            p.operator_instruction,
          ]
        );
      }

      for (const line of linesRes.rows) {
        const loaded = loadedCount.get(line.barang_id) ?? 0;
        const unp = unplacedMap.get(line.barang_id);
        const notLoaded = unp ? unp.qty_unplaced : Math.max(0, line.qty_rencana - loaded);
        await client.query(
          `UPDATE detail_rencana_muatan
           SET qty_termuat = $1,
               qty_tidak_muat = $2,
               catatan = COALESCE($3, catatan)
           WHERE rencana_id = $4 AND barang_id = $5`,
          [loaded, notLoaded, unp ? unp.reason : null, rencana_id, line.barang_id]
        );
      }

      await client.query(
        `UPDATE rencana_muatan
         SET status = 'OPTIMIZED',
             utilisasi_volume_pct = $1,
             utilisasi_berat_pct = $2,
             total_volume_termuat_m3 = $3,
             total_berat_termuat_kg = $4,
             total_unit_termuat = $5,
             total_unit_tidak_muat = $6,
             waktu_kalkulasi_ms = $7
         WHERE id = $8`,
        [
          result.volume_utilization_pct,
          result.weight_utilization_pct,
          result.total_volume_loaded_mm3 / 1_000_000_000,
          result.total_weight_loaded_g / 1000,
          result.total_units_loaded,
          result.total_units_unplaced,
          result.calculation_time_ms,
          rencana_id,
        ]
      );
    });

    return NextResponse.json({ result });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menjalankan optimasi." }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import { checklistSchema } from "@/lib/validation";

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(["ADMIN", "OPERATOR_GUDANG"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = checklistSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Payload checklist tidak valid." },
        { status: 400 }
      );
    }

    const { rows } = await query(
      `UPDATE hasil_penataan_3d
       SET sudah_dimuat_lapangan = $1
       WHERE id = $2
       RETURNING id, rencana_id, urutan_muat, sudah_dimuat_lapangan`,
      [parsed.data.sudah_dimuat_lapangan, parsed.data.placement_id]
    );
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "Langkah penataan tidak ditemukan." },
        { status: 404 }
      );
    }

    // Promote plan status to COMPLETED automatically when every placement is checked off.
    const rencanaId = rows[0].rencana_id;
    const stats = await query<{ total: string; done: string }>(
      `SELECT COUNT(*)::text AS total,
              SUM(CASE WHEN sudah_dimuat_lapangan THEN 1 ELSE 0 END)::text AS done
       FROM hasil_penataan_3d WHERE rencana_id = $1`,
      [rencanaId]
    );
    const total = Number(stats.rows[0]?.total ?? 0);
    const done = Number(stats.rows[0]?.done ?? 0);
    if (total > 0) {
      await query(
        `UPDATE rencana_muatan SET status = $1 WHERE id = $2 AND status IN ('OPTIMIZED', 'COMPLETED')`,
        [done === total ? "COMPLETED" : "OPTIMIZED", rencanaId]
      );
    }

    return NextResponse.json({
      placement: rows[0],
      completed_count: done,
      total_count: total,
    });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal memperbarui checklist lapangan." }, { status: 500 });
  }
}

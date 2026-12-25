import Link from "next/link";
import { isPgMissingTableOrConnError, query } from "@/lib/db";

export const dynamic = "force-dynamic";

interface OverviewStats {
  itemCount: number;
  containerCount: number;
  planCount: number;
  recentPlans: Array<{
    id: string;
    nomor_rencana: string;
    nama_kontainer: string;
    status: string;
    utilisasi_volume_pct: number;
    total_unit_termuat: number;
    total_unit_tidak_muat: number;
    tanggal_rencana: string;
  }>;
  dbError: string | null;
}

async function loadOverview(): Promise<OverviewStats> {
  try {
    const [itemsRes, containersRes, plansCountRes, recentRes] = await Promise.all([
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM master_barang"),
      query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM master_kontainer WHERE is_active = TRUE"
      ),
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM rencana_muatan"),
      query<{
        id: string;
        nomor_rencana: string;
        nama_kontainer: string;
        status: string;
        utilisasi_volume_pct: number;
        total_unit_termuat: number;
        total_unit_tidak_muat: number;
        tanggal_rencana: string;
      }>(
        `SELECT id, nomor_rencana, nama_kontainer, status,
                utilisasi_volume_pct::float8 AS utilisasi_volume_pct,
                total_unit_termuat, total_unit_tidak_muat,
                tanggal_rencana::text AS tanggal_rencana
         FROM rencana_muatan
         ORDER BY created_at DESC
         LIMIT 8`
      ),
    ]);

    return {
      itemCount: Number(itemsRes.rows[0]?.count ?? 0),
      containerCount: Number(containersRes.rows[0]?.count ?? 0),
      planCount: Number(plansCountRes.rows[0]?.count ?? 0),
      recentPlans: recentRes.rows,
      dbError: null,
    };
  } catch (err) {
    return {
      itemCount: 0,
      containerCount: 0,
      planCount: 0,
      recentPlans: [],
      dbError: isPgMissingTableOrConnError(err)
        ? "Database PostgreSQL 19 belum terhubung atau skema belum diinisialisasi. Atur DATABASE_URL lalu jalankan db/init/001_schema_postgresql.sql."
        : "Gagal membaca ringkasan dari database.",
    };
  }
}

export default async function HomePage() {
  const stats = await loadOverview();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#cfd5dc] pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#14191d] tracking-tight">
            Operasional Muatan Kontainer
          </h1>
          <p className="text-sm text-[#4b5560] mt-1">
            Kelola katalog dimensi barang, hitung penataan 3D dengan solver Rust, dan
            pantau checklist pemuatan lapangan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/database"
            className="min-h-[44px] px-4 rounded border border-[#6b7785] bg-white hover:bg-[#f4f5f2] text-[#14191d] text-sm font-medium flex items-center"
          >
            Buka Master Barang
          </Link>
          <Link
            href="/planning"
            className="min-h-[44px] px-4 rounded bg-[#c2410c] hover:bg-[#9a3412] text-white text-sm font-medium flex items-center"
          >
            Buat Rencana Muatan
          </Link>
        </div>
      </div>

      {stats.dbError && (
        <div
          role="alert"
          className="p-4 rounded-md border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm"
        >
          <strong className="font-semibold">Status Database:</strong> {stats.dbError}
        </div>
      )}

      {!stats.dbError && (
        <section aria-label="Ringkasan data aktual" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-[#cfd5dc] rounded-md p-4">
            <div className="text-xs font-medium text-[#4b5560]">Master Barang Aktif</div>
            <div className="text-3xl font-semibold text-[#14191d] font-mono-num mt-1">
              {stats.itemCount}
            </div>
            <Link
              href="/database"
              className="text-xs font-medium text-[#0f2d46] underline mt-2 inline-block"
            >
              Kelola katalog SKU
            </Link>
          </div>
          <div className="bg-white border border-[#cfd5dc] rounded-md p-4">
            <div className="text-xs font-medium text-[#4b5560]">Tipe Kontainer Preset</div>
            <div className="text-3xl font-semibold text-[#14191d] font-mono-num mt-1">
              {stats.containerCount}
            </div>
            <span className="text-xs text-[#4b5560] mt-2 inline-block">
              Tersedia untuk perencanaan
            </span>
          </div>
          <div className="bg-white border border-[#cfd5dc] rounded-md p-4">
            <div className="text-xs font-medium text-[#4b5560]">Total Rencana Muatan</div>
            <div className="text-3xl font-semibold text-[#14191d] font-mono-num mt-1">
              {stats.planCount}
            </div>
            <Link
              href="/report"
              className="text-xs font-medium text-[#0f2d46] underline mt-2 inline-block"
            >
              Lihat laporan dan checklist
            </Link>
          </div>
        </section>
      )}

      <section className="bg-white border border-[#cfd5dc] rounded-md">
        <div className="px-4 py-3 border-b border-[#cfd5dc] flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#14191d]">Rencana Muatan Terbaru</h2>
          <Link href="/planning" className="text-sm font-medium text-[#0f2d46] underline">
            Buka Perencanaan 3D
          </Link>
        </div>

        {stats.recentPlans.length === 0 ? (
          <div className="p-6 text-sm text-[#4b5560]">
            Belum ada rencana muatan tersimpan. Mulai dengan memilih kontainer dan daftar
            barang di halaman Perencanaan 3D.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#f4f5f2] text-[#4b5560] text-xs border-b border-[#cfd5dc]">
                  <th className="py-2.5 px-4 font-semibold">No. Rencana</th>
                  <th className="py-2.5 px-4 font-semibold">Tanggal</th>
                  <th className="py-2.5 px-4 font-semibold">Kontainer</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Utilisasi Vol</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Termuat / Gagal</th>
                  <th className="py-2.5 px-4 font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentPlans.map((p) => (
                  <tr key={p.id} className="border-b border-[#e5e9ee] last:border-b-0">
                    <td className="py-3 px-4 font-mono-num font-medium text-[#14191d]">
                      {p.nomor_rencana}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-[#4b5560]">{p.tanggal_rencana}</td>
                    <td className="py-3 px-4 text-[#14191d]">{p.nama_kontainer}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 text-xs font-medium rounded border ${
                          p.status === "COMPLETED"
                            ? "bg-[#ecfdf5] text-[#166534] border-[#166534]"
                            : p.status === "OPTIMIZED"
                            ? "bg-[#fff7ed] text-[#9a3412] border-[#9a3412]"
                            : "bg-[#f4f5f2] text-[#4b5560] border-[#6b7785]"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right text-[#14191d]">
                      {Number(p.utilisasi_volume_pct).toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right text-[#14191d]">
                      {p.total_unit_termuat} / {p.total_unit_tidak_muat}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/planning?plan=${p.id}`}
                          className="text-[#0f2d46] font-medium underline"
                        >
                          3D
                        </Link>
                        <Link
                          href={`/report?plan=${p.id}`}
                          className="text-[#0f2d46] font-medium underline"
                        >
                          Laporan
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

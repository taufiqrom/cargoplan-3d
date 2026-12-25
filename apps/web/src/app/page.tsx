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
      <section className="container-hero-surface hero-elevated text-white p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
        <div className="lg:col-span-7 space-y-3">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Operasional Muatan Kontainer
          </h1>
          <p className="text-sm sm:text-[15px] text-[#e0f2fe] max-w-2xl leading-relaxed">
            Kelola katalog dimensi barang, hitung penataan 3D dengan solver Rust BRKGA + EMS,
            dan pantau checklist pemuatan lapangan.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              href="/planning"
              className="min-h-[44px] px-5 rounded-md bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] text-white text-sm font-semibold flex items-center transition-colors"
            >
              Buat Rencana Muatan
            </Link>
            <Link
              href="/database"
              className="min-h-[44px] px-5 rounded-md border border-[#93c5fd] bg-[#094ea3] hover:bg-[#084c99] text-white text-sm font-medium flex items-center transition-colors"
            >
              Buka Master Barang
            </Link>
          </div>
        </div>

        {!stats.dbError && (
          <div
            aria-label="Ringkasan data aktual"
            className="lg:col-span-5 grid grid-cols-3 rounded-lg bg-[#084c99]/75 border border-[#60a5fa]/60 divide-x divide-[#60a5fa]/50"
          >
            <div className="p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#dbeafe]">Master SKU</div>
              <div className="text-2xl sm:text-3xl font-bold text-white font-mono-num mt-1">
                {stats.itemCount}
              </div>
              <Link
                href="/database"
                className="text-[11px] font-medium text-[#fde68a] hover:underline mt-1 inline-block"
              >
                Kelola
              </Link>
            </div>
            <div className="p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#dbeafe]">Kontainer</div>
              <div className="text-2xl sm:text-3xl font-bold text-white font-mono-num mt-1">
                {stats.containerCount}
              </div>
              <span className="text-[11px] text-[#dbeafe] mt-1 inline-block">
                Preset aktif
              </span>
            </div>
            <div className="p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#dbeafe]">Rencana</div>
              <div className="text-2xl sm:text-3xl font-bold text-white font-mono-num mt-1">
                {stats.planCount}
              </div>
              <Link
                href="/report"
                className="text-[11px] font-medium text-[#fde68a] hover:underline mt-1 inline-block"
              >
                Laporan
              </Link>
            </div>
          </div>
        )}
      </section>

      {stats.dbError && (
        <div
          role="alert"
          className="p-4 rounded-lg border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm"
        >
          <strong className="font-semibold">Status Database:</strong> {stats.dbError}
        </div>
      )}

      <section aria-label="Alur operasional" className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <Link
          href="/database"
          className="md:col-span-4 surface-panel p-5 hover:border-[#0b63ce] transition-colors flex flex-col justify-between gap-2"
        >
          <div>
            <div className="text-xs font-mono-num font-semibold text-[#c2410c]">01 / KATALOG</div>
            <h2 className="text-base font-semibold text-[#0f172a] mt-1">Master Barang & SKU</h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Simpan dimensi fisik, berat satuan, warna 3D, serta aturan tumpuk dan rotasi tiap SKU.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#0b63ce] underline">Buka katalog</span>
        </Link>

        <Link
          href="/planning"
          className="md:col-span-4 surface-panel p-5 border-[#0b63ce]/50 bg-[#f0f7ff] hover:border-[#c2410c] transition-colors flex flex-col justify-between gap-2"
        >
          <div>
            <div className="text-xs font-mono-num font-semibold text-[#c2410c]">02 / SOLVER 3D</div>
            <h2 className="text-base font-semibold text-[#0f172a] mt-1">Perencanaan & Optimasi</h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Pilih tipe kontainer, susun muatan manual atau Excel, lalu jalankan pemutaran langkah 3D.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#c2410c] underline">Buka perencanaan</span>
        </Link>

        <Link
          href="/report"
          className="md:col-span-4 surface-panel p-5 hover:border-[#0b63ce] transition-colors flex flex-col justify-between gap-2"
        >
          <div>
            <div className="text-xs font-mono-num font-semibold text-[#c2410c]">03 / LAPANGAN</div>
            <h2 className="text-base font-semibold text-[#0f172a] mt-1">Checklist & Ekspor</h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Verifikasi barang termuat per zona, pantau item gagal muat, dan unduh Excel atau PDF.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#0b63ce] underline">Buka laporan</span>
        </Link>
      </section>

      <section className="surface-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[#bdd7f0] bg-[#f0f7ff] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0f172a]">Rencana Muatan Terbaru</h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Delapan rencana terakhir yang tersimpan di database PostgreSQL 19.
            </p>
          </div>
          <Link
            href="/planning"
            className="min-h-[40px] px-3.5 rounded-md border border-[#0b63ce] bg-white text-sm font-medium text-[#0b63ce] hover:bg-[#0b63ce] hover:text-white flex items-center transition-colors"
          >
            Buka Perencanaan 3D
          </Link>
        </div>

        {stats.recentPlans.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-[#475569]">
              Belum ada rencana muatan tersimpan. Mulai dengan memilih kontainer dan daftar
              barang di halaman Perencanaan 3D.
            </p>
            <Link
              href="/planning"
              className="inline-flex min-h-[44px] items-center px-5 rounded-md bg-[#c2410c] hover:bg-[#9a3412] text-white text-sm font-semibold transition-colors"
            >
              Buat Rencana Pertama
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#f0f7ff] text-[#475569] text-xs border-b border-[#bdd7f0]">
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">No. Rencana</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Kontainer</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 font-semibold min-w-[130px] whitespace-nowrap">Utilisasi Volume</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Muat / Gagal</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentPlans.map((p) => {
                  const pct = Math.min(100, Math.max(0, Number(p.utilisasi_volume_pct) || 0));
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-[#dbeafe] last:border-b-0 hover:bg-[#f0f7ff] transition-colors"
                    >
                      <td className="py-3 px-3 font-mono-num font-semibold text-[#0b63ce] whitespace-nowrap text-xs sm:text-sm">
                        {p.nomor_rencana}
                      </td>
                      <td className="py-3 px-3 font-mono-num text-[#475569] whitespace-nowrap text-xs sm:text-sm">
                        {p.tanggal_rencana}
                      </td>
                      <td className="py-3 px-3 text-[#0f172a] font-medium whitespace-nowrap text-xs sm:text-sm">
                        {p.nama_kontainer}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold rounded border ${
                            p.status === "COMPLETED"
                              ? "bg-[#ecfdf5] text-[#065f46] border-[#065f46]"
                              : p.status === "OPTIMIZED"
                              ? "bg-[#fff7ed] text-[#9a3412] border-[#9a3412]"
                              : "bg-[#f0f7ff] text-[#334155] border-[#64748b]"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-[#dbeafe] overflow-hidden min-w-[56px]">
                            <div
                              style={{ width: `${pct}%` }}
                              className={`h-full rounded-full ${
                                pct >= 70 ? "bg-[#0b63ce]" : "bg-[#c2410c]"
                              }`}
                            />
                          </div>
                          <span className="font-mono-num text-xs font-semibold text-[#0f172a] w-12 text-right">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-num text-right text-[#0f172a] whitespace-nowrap text-xs sm:text-sm">
                        <span className="text-[#065f46] font-semibold">{p.total_unit_termuat}</span>
                        {" / "}
                        <span className={p.total_unit_tidak_muat > 0 ? "text-[#991b1b] font-semibold" : "text-[#475569]"}>
                          {p.total_unit_tidak_muat}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/planning?plan=${p.id}`}
                            className="min-h-[36px] px-2.5 rounded-md bg-[#0b63ce] hover:bg-[#094ea3] text-white text-xs font-medium inline-flex items-center transition-colors"
                          >
                            3D
                          </Link>
                          <Link
                            href={`/report?plan=${p.id}`}
                            className="min-h-[36px] px-2.5 rounded-md border border-[#0b63ce] bg-white text-[#0b63ce] hover:bg-[#ebf4fc] text-xs font-medium inline-flex items-center transition-colors"
                          >
                            Laporan
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

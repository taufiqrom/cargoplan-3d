import Link from "next/link";
import { DeletePlanButton } from "@/components/DeletePlanButton";
import { getSessionUser } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";

export const dynamic = "force-dynamic";

interface OverviewStats {
  itemCount: number;
  containerCount: number;
  planCount: number;
  page: number;
  pageSize: 10 | 30;
  totalPages: number;
  recentPlans: Array<{
    id: string;
    nomor_rencana: string;
    nama_kontainer: string;
    status: string;
    utilisasi_volume_pct: number;
    total_unit_termuat: number;
    total_unit_tidak_muat: number;
    tanggal_rencana: string;
    catatan: string | null;
  }>;
  dbError: string | null;
}

async function loadOverview(rawPage?: string, rawPageSize?: string): Promise<OverviewStats> {
  const pageSize: 10 | 30 = rawPageSize === "30" ? 30 : 10;
  const parsedPage = Number.parseInt(rawPage ?? "1", 10);
  const requestedPage = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  try {
    const [itemsRes, containersRes, plansCountRes] = await Promise.all([
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM master_barang"),
      query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM master_kontainer WHERE is_active = TRUE"
      ),
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM rencana_muatan"),
    ]);

    const planCount = Number(plansCountRes.rows[0]?.count ?? 0);
    const totalPages = Math.max(1, Math.ceil(planCount / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const offset = (page - 1) * pageSize;

    const recentRes = await query<{
      id: string;
      nomor_rencana: string;
      nama_kontainer: string;
      status: string;
      utilisasi_volume_pct: number;
      total_unit_termuat: number;
      total_unit_tidak_muat: number;
      tanggal_rencana: string;
      catatan: string | null;
    }>(
      `SELECT id, nomor_rencana, nama_kontainer, status,
              utilisasi_volume_pct::float8 AS utilisasi_volume_pct,
              total_unit_termuat, total_unit_tidak_muat,
              tanggal_rencana::text AS tanggal_rencana,
              catatan
       FROM rencana_muatan
       ORDER BY created_at DESC
       LIMIT $1 OFFSET $2`,
      [pageSize, offset]
    );

    return {
      itemCount: Number(itemsRes.rows[0]?.count ?? 0),
      containerCount: Number(containersRes.rows[0]?.count ?? 0),
      planCount,
      page,
      pageSize,
      totalPages,
      recentPlans: recentRes.rows,
      dbError: null,
    };
  } catch (err) {
    return {
      itemCount: 0,
      containerCount: 0,
      planCount: 0,
      page: 1,
      pageSize,
      totalPages: 1,
      recentPlans: [],
      dbError: isPgMissingTableOrConnError(err)
        ? "Database PostgreSQL 19 belum terhubung atau skema belum diinisialisasi. Atur DATABASE_URL lalu jalankan db/install_all.sql."
        : "Gagal membaca ringkasan dari database.",
    };
  }
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; pageSize?: string }>;
}) {
  const params = await searchParams;
  const [stats, sessionUser] = await Promise.all([
    loadOverview(params.page, params.pageSize),
    getSessionUser(),
  ]);
  const isAdmin = sessionUser?.role === "ADMIN";
  const startRow = stats.planCount === 0 ? 0 : (stats.page - 1) * stats.pageSize + 1;
  const endRow = Math.min(stats.page * stats.pageSize, stats.planCount);

  return (
    <div className="space-y-6">
      <section className="container-hero-surface hero-elevated text-white p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
        <div className="lg:col-span-7 space-y-3">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Operasional Muatan Kontainer
          </h1>
          <p className="text-sm sm:text-[15px] text-[#dcfce7] max-w-2xl leading-relaxed">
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
              className="min-h-[44px] px-5 rounded-md border border-[#6eb889] bg-[#0f3d22] hover:bg-[#0b2e1a] text-white text-sm font-medium flex items-center transition-colors"
            >
              Buka Master Barang
            </Link>
          </div>
        </div>

        {!stats.dbError && (
          <div
            aria-label="Ringkasan data aktual"
            className="lg:col-span-5 grid grid-cols-3 rounded-lg bg-[#0b2e1a]/75 border border-[#3f8f5e]/60 divide-x divide-[#3f8f5e]/50"
          >
            <div className="p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#d5e7db]">Master SKU</div>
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
              <div className="text-[11px] font-medium text-[#d5e7db]">Kontainer</div>
              <div className="text-2xl sm:text-3xl font-bold text-white font-mono-num mt-1">
                {stats.containerCount}
              </div>
              <span className="text-[11px] text-[#d5e7db] mt-1 inline-block">
                Preset aktif
              </span>
            </div>
            <div className="p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#d5e7db]">Rencana</div>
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
          className="md:col-span-4 surface-panel p-5 hover:border-[#14532d] transition-colors flex flex-col justify-between gap-2"
        >
          <div>
            <div className="text-xs font-mono-num font-semibold text-[#c2410c]">01 / KATALOG</div>
            <h2 className="text-base font-semibold text-[#0f172a] mt-1">Master Barang & SKU</h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Simpan dimensi fisik, berat satuan, warna 3D, serta aturan tumpuk dan rotasi tiap SKU.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#14532d] underline">Buka katalog</span>
        </Link>

        <Link
          href="/planning"
          className="md:col-span-4 surface-panel p-5 border-[#14532d]/50 bg-[#f2f8f4] hover:border-[#c2410c] transition-colors flex flex-col justify-between gap-2"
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
          className="md:col-span-4 surface-panel p-5 hover:border-[#14532d] transition-colors flex flex-col justify-between gap-2"
        >
          <div>
            <div className="text-xs font-mono-num font-semibold text-[#c2410c]">03 / LAPANGAN</div>
            <h2 className="text-base font-semibold text-[#0f172a] mt-1">Checklist & Ekspor</h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Verifikasi barang termuat per zona, pantau item gagal muat, dan unduh Excel atau PDF.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#14532d] underline">Buka laporan</span>
        </Link>
      </section>

      <section className="surface-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[#bdd6c5] bg-[#f2f8f4] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0f172a]">Rencana Muatan Terbaru</h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Daftar rencana terbaru yang tersimpan di database PostgreSQL 19.
            </p>
          </div>
          <Link
            href="/planning"
            className="min-h-[40px] px-3.5 rounded-md border border-[#14532d] bg-white text-sm font-medium text-[#14532d] hover:bg-[#14532d] hover:text-white flex items-center transition-colors"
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
                <tr className="bg-[#f2f8f4] text-[#475569] text-xs border-b border-[#bdd6c5]">
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">No. Rencana</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Kontainer</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Tujuan / Catatan</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 font-semibold min-w-[120px] whitespace-nowrap">Utilisasi Vol</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Muat / Gagal</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentPlans.map((p) => {
                  const pct = Math.min(100, Math.max(0, Number(p.utilisasi_volume_pct) || 0));
                  const note = p.catatan?.trim() || "";
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-[#d5e7db] last:border-b-0 hover:bg-[#f2f8f4] transition-colors"
                    >
                      <td className="py-3 px-3 font-mono-num font-semibold text-[#14532d] whitespace-nowrap text-xs sm:text-sm">
                        {p.nomor_rencana}
                      </td>
                      <td className="py-3 px-3 font-mono-num text-[#475569] whitespace-nowrap text-xs sm:text-sm">
                        {p.tanggal_rencana}
                      </td>
                      <td className="py-3 px-3 text-[#0f172a] font-medium whitespace-nowrap text-xs sm:text-sm">
                        {p.nama_kontainer}
                      </td>
                      <td
                        title={note || undefined}
                        className={`py-3 px-3 max-w-[200px] truncate text-xs sm:text-sm ${
                          note ? "text-[#0f172a]" : "text-[#64748b]"
                        }`}
                      >
                        {note || "-"}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold rounded border ${
                            p.status === "COMPLETED"
                              ? "bg-[#ecfdf5] text-[#065f46] border-[#065f46]"
                              : p.status === "OPTIMIZED"
                              ? "bg-[#fff7ed] text-[#9a3412] border-[#9a3412]"
                              : "bg-[#f2f8f4] text-[#334155] border-[#64748b]"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-[#d5e7db] overflow-hidden min-w-[56px]">
                            <div
                              style={{ width: `${pct}%` }}
                              className={`h-full rounded-full ${
                                pct >= 70 ? "bg-[#14532d]" : "bg-[#c2410c]"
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
                            className="min-h-[36px] px-2.5 rounded-md bg-[#14532d] hover:bg-[#0f3d22] text-white text-xs font-medium inline-flex items-center transition-colors"
                          >
                            3D
                          </Link>
                          <Link
                            href={`/report?plan=${p.id}`}
                            className="min-h-[36px] px-2.5 rounded-md border border-[#14532d] bg-white text-[#14532d] hover:bg-[#e7f2ea] text-xs font-medium inline-flex items-center transition-colors"
                          >
                            Laporan
                          </Link>
                          {isAdmin && (
                            <DeletePlanButton id={p.id} nomorRencana={p.nomor_rencana} />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {stats.planCount > 0 && (
          <div className="px-4 py-3 border-t border-[#bdd6c5] bg-[#f2f8f4] flex flex-wrap items-center justify-between gap-3 text-xs text-[#334155]">
            <div className="font-mono-num">
              Menampilkan <strong>{startRow}</strong> - <strong>{endRow}</strong> dari{" "}
              <strong>{stats.planCount}</strong> rencana
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1.5" role="group" aria-label="Jumlah baris per halaman">
                <span className="text-[#475569]">Per halaman:</span>
                {([10, 30] as const).map((size) => {
                  const active = stats.pageSize === size;
                  return (
                    <Link
                      key={size}
                      href={`/?page=1&pageSize=${size}`}
                      aria-current={active ? "true" : undefined}
                      className={`min-h-[36px] min-w-[40px] px-2.5 rounded-md font-mono-num font-semibold inline-flex items-center justify-center border transition-colors ${
                        active
                          ? "bg-[#14532d] border-[#14532d] text-white"
                          : "bg-white border-[#64748b] text-[#0f172a] hover:bg-[#e7f2ea]"
                      }`}
                    >
                      {size}
                    </Link>
                  );
                })}
              </div>

              <nav aria-label="Paginasi rencana muatan" className="inline-flex items-center gap-1.5">
                {stats.page > 1 ? (
                  <Link
                    href={`/?page=${stats.page - 1}&pageSize=${stats.pageSize}`}
                    className="min-h-[36px] px-3 rounded-md border border-[#14532d] bg-white text-[#14532d] hover:bg-[#14532d] hover:text-white font-medium inline-flex items-center transition-colors"
                  >
                    Sebelumnya
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="min-h-[36px] px-3 rounded-md border border-[#bdd6c5] bg-white text-[#64748b] font-medium inline-flex items-center cursor-not-allowed"
                  >
                    Sebelumnya
                  </span>
                )}

                <span className="px-2 font-mono-num font-semibold text-[#0f172a]">
                  Hal {stats.page} / {stats.totalPages}
                </span>

                {stats.page < stats.totalPages ? (
                  <Link
                    href={`/?page=${stats.page + 1}&pageSize=${stats.pageSize}`}
                    className="min-h-[36px] px-3 rounded-md border border-[#14532d] bg-white text-[#14532d] hover:bg-[#14532d] hover:text-white font-medium inline-flex items-center transition-colors"
                  >
                    Berikutnya
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="min-h-[36px] px-3 rounded-md border border-[#bdd6c5] bg-white text-[#64748b] font-medium inline-flex items-center cursor-not-allowed"
                  >
                    Berikutnya
                  </span>
                )}
              </nav>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

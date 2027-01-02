"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { exportContainerVideoMp4 } from "@/lib/export-container-video";
import {
  exportPlanToExcel,
  exportPlanToPdf,
  type PdfIncludeOptions,
} from "@/lib/export-report";
import {
  buildPalletPickingGuide,
  DEFAULT_ITEMS_PER_PALLET,
  type PalletPickGroup,
} from "@/lib/picking-sequence";
import type {
  DetailRencanaMuatan,
  PlacementRow,
  RencanaMuatan,
  SessionUser,
} from "@/lib/types";

function ReportContent() {
  const searchParams = useSearchParams();
  const initialPlanId = searchParams.get("plan");

  const [user, setUser] = useState<SessionUser | null>(null);
  const [plans, setPlans] = useState<RencanaMuatan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [plan, setPlan] = useState<RencanaMuatan | null>(null);
  const [details, setDetails] = useState<DetailRencanaMuatan[]>([]);
  const [placements, setPlacements] = useState<PlacementRow[]>([]);
  const [viewMode, setViewMode] = useState<"picking" | "step" | "group">("picking");

  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"excel" | "pdf" | "video" | null>(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfOptions, setPdfOptions] = useState<PdfIncludeOptions>({
    picking: true,
    step: false,
    group: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const canCheck = user?.role === "ADMIN" || user?.role === "OPERATOR_GUDANG";

  const loadPlan = useCallback(async (id: string) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/plans/${id}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal memuat laporan rencana.");
        return;
      }
      setPlan(data.plan);
      setDetails(data.details ?? []);
      setPlacements(data.placements ?? []);
      setSelectedPlanId(id);
    } catch {
      setError("Gagal menghubungi server.");
    }
  }, []);

  useEffect(() => {
    async function init() {
      setLoading(true);
      try {
        const [meRes, pRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/plans", { cache: "no-store" }),
        ]);
        const me = await meRes.json().catch(() => ({}));
        const pData = await pRes.json().catch(() => ({}));
        setUser(me.user ?? null);
        const list = (pData.plans ?? []) as RencanaMuatan[];
        setPlans(list);
        if (!pRes.ok) setError(pData.error || "Database belum terhubung.");

        const targetId = initialPlanId || list[0]?.id;
        if (targetId) {
          await loadPlan(targetId);
        }
      } catch {
        setError("Gagal memuat daftar laporan.");
      } finally {
        setLoading(false);
      }
    }
    void init();
  }, [initialPlanId, loadPlan]);

  useEffect(() => {
    if (!pdfModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPdfModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pdfModalOpen]);

  async function toggleChecklist(row: PlacementRow) {
    setUpdatingId(row.id);
    setError(null);
    setFeedback(null);
    const nextValue = !row.sudah_dimuat_lapangan;
    try {
      const res = await fetch("/api/checklist", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placement_id: row.id,
          sudah_dimuat_lapangan: nextValue,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan status checklist.");
        return;
      }
      setPlacements((prev) =>
        prev.map((p) =>
          p.id === row.id ? { ...p, sudah_dimuat_lapangan: nextValue } : p
        )
      );
      if (plan && data.total_count > 0) {
        setPlan({
          ...plan,
          status: data.completed_count === data.total_count ? "COMPLETED" : "OPTIMIZED",
        });
      }
      setFeedback(
        `Langkah #${row.urutan_muat} ditandai ${nextValue ? "sudah dimuat" : "belum dimuat"}.`
      );
    } catch {
      setError("Koneksi gagal saat menyimpan checklist.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function togglePalletChecklist(pallet: PalletPickGroup) {
    const allChecked = pallet.checkedCount === pallet.totalQty;
    const nextValue = !allChecked;
    const targets = pallet.placements.filter((p) => p.sudah_dimuat_lapangan !== nextValue);
    if (targets.length === 0) return;

    const palletKey = `palet-${pallet.palletNumber}`;
    setUpdatingId(palletKey);
    setError(null);
    setFeedback(null);
    try {
      let lastStats: { completed_count: number; total_count: number } | null = null;
      const updatedIds = new Set<string>();
      for (const row of targets) {
        const res = await fetch("/api/checklist", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            placement_id: row.id,
            sudah_dimuat_lapangan: nextValue,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (updatedIds.size > 0) {
            setPlacements((prev) =>
              prev.map((p) =>
                updatedIds.has(p.id) ? { ...p, sudah_dimuat_lapangan: nextValue } : p
              )
            );
          }
          setError(data.error || "Gagal menyimpan status checklist palet.");
          return;
        }
        updatedIds.add(row.id);
        if (typeof data.total_count === "number") {
          lastStats = {
            completed_count: data.completed_count,
            total_count: data.total_count,
          };
        }
      }
      setPlacements((prev) =>
        prev.map((p) =>
          updatedIds.has(p.id) ? { ...p, sudah_dimuat_lapangan: nextValue } : p
        )
      );
      if (plan && lastStats && lastStats.total_count > 0) {
        setPlan({
          ...plan,
          status:
            lastStats.completed_count === lastStats.total_count ? "COMPLETED" : "OPTIMIZED",
        });
      }
      setFeedback(
        `Palet ${pallet.palletNumber} (${pallet.orderRangeLabel}) ditandai ${
          nextValue ? "selesai diambil & dimuat" : "belum dimuat"
        }.`
      );
    } catch {
      setError("Koneksi gagal saat menyimpan checklist palet.");
    } finally {
      setUpdatingId(null);
    }
  }

  const loadedDetails = useMemo(() => details.filter((d) => d.qty_termuat > 0), [details]);
  const unplacedDetails = useMemo(() => details.filter((d) => d.qty_tidak_muat > 0), [details]);
  const checkedCount = useMemo(
    () => placements.filter((p) => p.sudah_dimuat_lapangan).length,
    [placements]
  );
  const pallets = useMemo(
    () => buildPalletPickingGuide(placements, DEFAULT_ITEMS_PER_PALLET),
    [placements]
  );

  const groupedPlacements = useMemo(() => {
    const groups = new Map<string, PlacementRow[]>();
    for (const p of placements) {
      const key = `${p.zona_kedalaman ?? "Umum"} | Sisi ${p.sisi_posisi ?? "Tengah"}`;
      const arr = groups.get(key) ?? [];
      arr.push(p);
      groups.set(key, arr);
    }
    return [...groups.entries()];
  }, [placements]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 bg-white border border-[#e0e0e0] p-5">
        <div>
          <h1 className="text-2xl font-normal text-[#161616] tracking-tight">
            Laporan & Panduan Penataan Lapangan
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Ringkasan utilisasi, rekap barang masuk atau gagal muat, panduan urutan muat,
            checklist lapangan, dan ekspor Excel/PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="report-plan-select" className="text-xs font-medium text-[#525252]">
            Pilih Rencana
          </label>
          <select
            id="report-plan-select"
            value={selectedPlanId}
            onChange={(e) => {
              if (e.target.value) void loadPlan(e.target.value);
            }}
            className="min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm text-[#161616]"
          >
            {plans.length === 0 && <option value="">Belum ada rencana</option>}
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nomor_rencana}
                {p.catatan?.trim() ? ` - ${p.catatan.trim().slice(0, 32)}` : ""} ({p.status})
              </option>
            ))}
          </select>

          {plan && (
            <>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={async () => {
                  setExporting("excel");
                  setError(null);
                  try {
                    await exportPlanToExcel(plan, details, placements);
                  } catch {
                    setError("Gagal membuat file Excel.");
                  } finally {
                    setExporting(null);
                  }
                }}
                className="min-h-[44px] px-4 border border-[#161616] bg-white hover:bg-[#161616] hover:text-white disabled:opacity-60 text-[#161616] text-sm font-medium transition-colors"
              >
                {exporting === "excel" ? "Menyiapkan Excel..." : "Export Excel"}
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => setPdfModalOpen(true)}
                className="min-h-[44px] px-4 bg-[#c2410c] hover:bg-[#9a3412] disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                {exporting === "pdf" ? "Merender PDF..." : "Export PDF Landscape"}
              </button>
              <button
                type="button"
                disabled={exporting !== null || placements.length === 0}
                onClick={async () => {
                  setExporting("video");
                  setVideoProgress(0);
                  setError(null);
                  setFeedback(null);
                  try {
                    await exportContainerVideoMp4({
                      container: {
                        lengthCm: plan.kontainer_panjang_cm,
                        widthCm: plan.kontainer_lebar_cm,
                        heightCm: plan.kontainer_tinggi_cm,
                        label: plan.nama_kontainer,
                      },
                      placements,
                      fileNameBase: plan.nomor_rencana,
                      utilizationVolumePct: Number(plan.utilisasi_volume_pct),
                      utilizationWeightPct: Number(plan.utilisasi_berat_pct),
                      onProgress: setVideoProgress,
                    });
                    setFeedback("Video proses penataan 3D MP4 berhasil diunduh.");
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "Gagal membuat video proses penataan 3D MP4."
                    );
                  } finally {
                    setExporting(null);
                    setVideoProgress(0);
                  }
                }}
                className="min-h-[44px] px-4 bg-[#161616] hover:bg-[#262626] disabled:opacity-60 text-white text-sm font-medium font-mono-num transition-colors"
              >
                {exporting === "video"
                  ? `Render MP4 ${videoProgress}%`
                  : "Unduh Video MP4"}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 border border-[#a2191f] bg-[#fff1f1] text-[#a2191f] text-sm">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="p-3 border border-[#0e6027] bg-[#defbe6] text-[#0e6027] text-sm">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="p-6 bg-white border border-[#e0e0e0] text-sm text-[#525252]">
          Memuat laporan...
        </div>
      ) : !plan ? (
        <div className="p-6 bg-white border border-[#e0e0e0] text-sm text-[#525252]">
          Belum ada rencana muatan yang tersedia.{" "}
          <Link href="/planning" className="text-[#c2410c] underline font-medium">
            Buat rencana di halaman Perencanaan 3D.
          </Link>
        </div>
      ) : (
        <>
          <section
            aria-label="Identitas rencana muatan"
            className="bg-white border border-[#e0e0e0] px-5 py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm"
          >
            <div>
              <div className="text-xs text-[#525252]">No. Rencana</div>
              <div className="font-mono-num font-semibold text-[#161616] mt-0.5">
                {plan.nomor_rencana}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#525252]">Tanggal</div>
              <div className="font-mono-num text-[#161616] mt-0.5">{plan.tanggal_rencana}</div>
            </div>
            <div>
              <div className="text-xs text-[#525252]">Kontainer</div>
              <div className="font-medium text-[#161616] mt-0.5">{plan.nama_kontainer}</div>
            </div>
            <div>
              <div className="text-xs text-[#525252]">Tujuan / Catatan Rencana</div>
              <div className={`mt-0.5 ${plan.catatan?.trim() ? "font-semibold text-[#161616]" : "text-[#6f6f6f]"}`}>
                {plan.catatan?.trim() || "-"}
              </div>
            </div>
          </section>

          <section
            aria-label="Ringkasan utilisasi"
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-4 bg-[#161616] text-white border border-[#161616] border-b-2 border-b-[#c2410c] p-5 space-y-4">
              <div>
                <div className="text-xs text-[#c6c6c6] font-medium">Utilisasi Volume</div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="text-3xl font-semibold font-mono-num text-white">
                    {Number(plan.utilisasi_volume_pct).toFixed(2)}%
                  </span>
                  <span className="text-xs text-[#fdba74] font-mono-num">
                    {Number(plan.total_volume_termuat_m3).toFixed(3)} m3
                  </span>
                </div>
                <div className="h-2 bg-[#393939] overflow-hidden mt-2">
                  <div
                    style={{ width: `${Math.min(100, Math.max(0, Number(plan.utilisasi_volume_pct) || 0))}%` }}
                    className="h-full bg-[#c2410c]"
                  />
                </div>
              </div>
              <div>
                <div className="text-xs text-[#c6c6c6] font-medium">Utilisasi Berat</div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="text-2xl font-semibold font-mono-num text-white">
                    {Number(plan.utilisasi_berat_pct).toFixed(2)}%
                  </span>
                  <span className="text-xs text-[#c6c6c6] font-mono-num">
                    {Number(plan.total_berat_termuat_kg).toFixed(1)} kg
                  </span>
                </div>
                <div className="h-2 bg-[#393939] overflow-hidden mt-2">
                  <div
                    style={{ width: `${Math.min(100, Math.max(0, Number(plan.utilisasi_berat_pct) || 0))}%` }}
                    className="h-full bg-[#c6c6c6]"
                  />
                </div>
              </div>
            </div>

            <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="surface-panel p-5 flex flex-col justify-between">
                <div className="text-xs font-medium text-[#525252]">Unit Termuat</div>
                <div className="text-3xl font-semibold font-mono-num text-[#0e6027] mt-2">
                  {plan.total_unit_termuat}
                </div>
                <div className="text-xs text-[#525252] mt-2">Masuk ke kontainer</div>
              </div>
              <div className="surface-panel p-5 flex flex-col justify-between">
                <div className="text-xs font-medium text-[#525252]">Unit Tidak Muat</div>
                <div className="text-3xl font-semibold font-mono-num text-[#a2191f] mt-2">
                  {plan.total_unit_tidak_muat}
                </div>
                <div className="text-xs text-[#525252] mt-2">
                  {plan.total_unit_tidak_muat > 0 ? "Perlu rencana lanjutan" : "Seluruh unit masuk"}
                </div>
              </div>
              <div className="surface-panel p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#525252]">Checklist Lapangan</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 bg-[#f4f4f4] border border-[#e0e0e0] text-[#161616]">
                    {plan.status}
                  </span>
                </div>
                <div className="text-3xl font-semibold font-mono-num text-[#161616] mt-2">
                  {checkedCount} / {placements.length}
                </div>
                <div className="h-2 bg-[#e0e0e0] overflow-hidden mt-2">
                  <div
                    style={{
                      width: `${placements.length > 0 ? Math.round((checkedCount / placements.length) * 100) : 0}%`,
                    }}
                    className="h-full bg-[#0e6027]"
                  />
                </div>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="surface-panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#e0e0e0] bg-[#f4f4f4]">
                <h2 className="text-base font-semibold text-[#161616]">
                  Rekap Barang Masuk (Per SKU)
                </h2>
              </div>
              {loadedDetails.length === 0 ? (
                <div className="p-4 text-sm text-[#525252]">Belum ada barang termuat.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="bg-[#f4f4f4] text-xs text-[#525252] border-b border-[#161616]">
                        <th className="py-2 px-4 font-semibold">SKU</th>
                        <th className="py-2 px-4 font-semibold">Barang</th>
                        <th className="py-2 px-4 font-semibold text-right">Termuat</th>
                        <th className="py-2 px-4 font-semibold text-right">Total Berat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadedDetails.map((d) => (
                        <tr key={d.id} className="border-b border-[#e0e0e0] last:border-b-0">
                          <td className="py-2.5 px-4 font-mono-num font-medium">{d.sku}</td>
                          <td className="py-2.5 px-4">{d.nama_barang}</td>
                          <td className="py-2.5 px-4 font-mono-num text-right whitespace-nowrap">
                            {d.qty_termuat} / {d.qty_rencana}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-right whitespace-nowrap">
                            {(d.berat_kg * d.qty_termuat).toFixed(1)} kg
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="surface-panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#e0e0e0] bg-[#f4f4f4]">
                <h2 className="text-base font-semibold text-[#161616]">
                  Barang Tidak Muat & Alasan
                </h2>
              </div>
              {unplacedDetails.length === 0 ? (
                <div className="p-4 text-sm text-[#0e6027] bg-[#defbe6]">
                  Semua barang dalam rencana berhasil dimuat ke kontainer.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="bg-[#f4f4f4] text-xs text-[#525252] border-b border-[#161616]">
                        <th className="py-2 px-4 font-semibold">SKU</th>
                        <th className="py-2 px-4 font-semibold text-right">Gagal</th>
                        <th className="py-2 px-4 font-semibold">Alasan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unplacedDetails.map((d) => (
                        <tr key={d.id} className="border-b border-[#e0e0e0] last:border-b-0">
                          <td className="py-2.5 px-4 font-mono-num font-medium text-[#a2191f]">
                            {d.sku}
                            <div className="font-sans font-normal text-[#525252] text-xs">
                              {d.nama_barang}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-right text-[#a2191f]">
                            {d.qty_tidak_muat}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#161616]">
                            {d.catatan || "Ruang kosong atau aturan tumpuk tidak mencukupi"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <section className="surface-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e0e0e0] bg-[#f4f4f4] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#161616]">
                  Panduan Picking (1 Palet = {DEFAULT_ITEMS_PER_PALLET} Barang)
                </h2>
                <p className="text-xs text-[#525252] mt-0.5">
                  Resume barang yang diambil dan disusun per palet mengikuti urutan muat kontainer.
                  P = sejajar panjang kontainer (X), L = lebar (Y), T = tinggi ke atas (Z).
                  {!canCheck && " Masuk sebagai Admin atau Operator Gudang untuk mencentang checklist."}
                </p>
              </div>

              <div className="flex flex-wrap border border-[#161616] overflow-hidden">
                <button
                  type="button"
                  aria-pressed={viewMode === "picking"}
                  onClick={() => setViewMode("picking")}
                  className={`min-h-[40px] px-3.5 text-xs font-medium transition-colors ${
                    viewMode === "picking"
                      ? "bg-[#161616] text-white"
                      : "bg-white text-[#161616] hover:bg-[#f4f4f4]"
                  }`}
                >
                  1. Panduan Picking
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "step"}
                  onClick={() => setViewMode("step")}
                  className={`min-h-[40px] px-3.5 text-xs font-medium border-l border-[#161616] transition-colors ${
                    viewMode === "step"
                      ? "bg-[#161616] text-white"
                      : "bg-white text-[#161616] hover:bg-[#f4f4f4]"
                  }`}
                >
                  2. Per Langkah
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "group"}
                  onClick={() => setViewMode("group")}
                  className={`min-h-[40px] px-3.5 text-xs font-medium border-l border-[#161616] transition-colors ${
                    viewMode === "group"
                      ? "bg-[#161616] text-white"
                      : "bg-white text-[#161616] hover:bg-[#f4f4f4]"
                  }`}
                >
                  3. Per Grup Zona
                </button>
              </div>
            </div>

            {placements.length === 0 ? (
              <div className="p-6 text-sm text-[#525252]">
                Belum ada panduan picking. Jalankan optimasi di halaman Perencanaan 3D.
              </div>
            ) : viewMode === "picking" ? (
              <div className="divide-y divide-[#e0e0e0]">
                {pallets.map((pallet) => {
                  const allDone = pallet.checkedCount === pallet.totalQty;
                  const partial = pallet.checkedCount > 0 && !allDone;
                  const palletKey = `palet-${pallet.palletNumber}`;
                  return (
                    <div
                      key={palletKey}
                      className={`p-4 sm:p-5 space-y-3 ${
                        allDone ? "bg-[#defbe6]/40" : partial ? "bg-[#fff7ed]/40" : "bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] border border-[#e0e0e0] bg-white">
                            <input
                              type="checkbox"
                              checked={allDone}
                              ref={(el) => {
                                if (el) el.indeterminate = partial;
                              }}
                              disabled={!canCheck || updatingId === palletKey}
                              onChange={() => void togglePalletChecklist(pallet)}
                              aria-label={`Tandai Palet ${pallet.palletNumber} (${pallet.orderRangeLabel}) selesai dimuat`}
                              className="w-5 h-5 accent-[#0e6027]"
                            />
                          </label>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold text-[#161616]">
                                Palet {pallet.palletNumber}
                              </h3>
                              <span className="px-2 py-0.5 bg-[#161616] text-white text-xs font-mono-num">
                                Urutan {pallet.orderRangeLabel}
                              </span>
                            </div>
                            <div className="text-xs text-[#525252] mt-0.5">
                              {pallet.zonaSummary} | Sisi {pallet.sisiLabel}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num">
                          <span className="text-[#161616]">
                            <strong>{pallet.totalQty}</strong> unit
                          </span>
                          <span className="text-[#525252]">
                            {pallet.totalBeratKg.toFixed(1)} kg
                          </span>
                          <span className="px-2 py-0.5 bg-[#f4f4f4] border border-[#e0e0e0] text-[#161616]">
                            {pallet.checkedCount} / {pallet.totalQty} selesai
                          </span>
                          <Link
                            href={`/planning?plan=${plan.id}&step=${pallet.startOrder}`}
                            className="min-h-[38px] px-3 border border-[#161616] bg-white text-[#161616] hover:bg-[#161616] hover:text-white font-sans font-medium inline-flex items-center transition-colors"
                          >
                            Lihat di 3D
                          </Link>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-[#e0e0e0] bg-white">
                        <table className="w-full text-sm text-left border-collapse">
                          <thead>
                            <tr className="bg-[#f4f4f4] text-xs text-[#525252] border-b border-[#e0e0e0]">
                              <th className="py-2 px-4 font-semibold">SKU / Barang</th>
                              <th className="py-2 px-4 font-semibold text-right">QTY</th>
                              <th className="py-2 px-4 font-semibold text-right">Berat</th>
                              <th className="py-2 px-4 font-semibold">Zona & Sisi</th>
                              <th className="py-2 px-4 font-semibold">Catatan (Rotasi)</th>
                              <th className="py-2 px-4 font-semibold text-right">3D</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pallet.items.map((item) => (
                              <tr
                                key={`${palletKey}-${item.sku}`}
                                className="border-b border-[#e0e0e0] last:border-b-0"
                              >
                                <td className="py-2.5 px-4">
                                  <div className="inline-flex items-center gap-2 font-mono-num font-semibold text-[#161616]">
                                    <span
                                      aria-hidden="true"
                                      style={{ backgroundColor: item.warnaHex }}
                                      className="w-3 h-3 rounded-[2px] border border-[#161616]/60"
                                    />
                                    {item.sku}
                                    {item.hasFragile && (
                                      <span className="px-1.5 py-0.5 text-[10px] font-sans font-semibold bg-[#fff1f1] text-[#a2191f] border border-[#a2191f]">
                                        RAPUH
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-[#525252] pl-5">
                                    {item.namaBarang}
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 font-mono-num font-semibold text-right whitespace-nowrap text-[#161616]">
                                  QTY {item.qty}
                                </td>
                                <td className="py-2.5 px-4 font-mono-num text-right whitespace-nowrap text-xs text-[#525252]">
                                  {item.totalBeratKg.toFixed(1)} kg
                                </td>
                                <td className="py-2.5 px-4 text-xs text-[#525252]">
                                  {item.zonaList.join(" -> ")} | Sisi {item.sisiLabel}
                                </td>
                                <td className="py-2.5 px-4 text-xs">
                                  <span
                                    className={`font-mono-num ${
                                      item.hasRotated
                                        ? "font-semibold text-[#9a3412] bg-[#fff7ed] border border-[#fdba74] px-1.5 py-0.5 inline-block"
                                        : "text-[#161616]"
                                    }`}
                                  >
                                    {item.rotasiLabel}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <Link
                                    href={`/planning?plan=${plan.id}&step=${item.firstOrder}`}
                                    className="min-h-[34px] px-2.5 border border-[#8d8d8d] text-[#161616] hover:bg-[#161616] hover:text-white text-xs font-medium inline-flex items-center transition-colors"
                                  >
                                    #{item.firstOrder}
                                  </Link>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : viewMode === "step" ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="bg-[#f4f4f4] text-xs text-[#525252] border-b border-[#161616]">
                      <th className="py-2.5 px-3 font-semibold">Cek</th>
                      <th className="py-2.5 px-3 font-semibold">Langkah</th>
                      <th className="py-2.5 px-3 font-semibold">SKU / Barang</th>
                      <th className="py-2.5 px-3 font-semibold">Zona & Sisi</th>
                      <th className="py-2.5 px-3 font-semibold">Orientasi & Koordinat</th>
                      <th className="py-2.5 px-3 font-semibold">Instruksi Operator</th>
                      <th className="py-2.5 px-3 font-semibold">3D</th>
                    </tr>
                  </thead>
                  <tbody>
                    {placements.map((p) => (
                      <tr
                        key={p.id}
                        className={`border-b border-[#e0e0e0] last:border-b-0 ${
                          p.sudah_dimuat_lapangan ? "bg-[#defbe6]/60" : "hover:bg-[#f4f4f4]"
                        }`}
                      >
                        <td className="py-3 px-3">
                          <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px]">
                            <input
                              type="checkbox"
                              checked={p.sudah_dimuat_lapangan}
                              disabled={!canCheck || updatingId === p.id}
                              onChange={() => void toggleChecklist(p)}
                              aria-label={`Tandai langkah ${p.urutan_muat} ${p.sku} sudah dimuat`}
                              className="w-5 h-5 accent-[#0e6027]"
                            />
                          </label>
                        </td>
                        <td className="py-3 px-3 font-mono-num font-semibold text-[#161616]">
                          #{p.urutan_muat}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono-num font-medium text-[#161616] inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: p.warna_hex }}
                              className="w-2.5 h-2.5 rounded-[2px] border border-[#161616]/60"
                            />
                            {p.sku}
                          </div>
                          <div className="text-xs text-[#525252]">{p.nama_barang}</div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#161616]">
                          <div>{p.zona_kedalaman ?? "-"}</div>
                          <div className="text-[#525252]">Sisi {p.sisi_posisi ?? "-"}</div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono-num text-[#161616] whitespace-nowrap">
                          <div>
                            ({p.posisi_x_cm}, {p.posisi_y_cm}, {p.posisi_z_cm}) cm
                          </div>
                          <div className="text-[#525252]">
                            {p.dimensi_l_cm}x{p.dimensi_w_cm}x{p.dimensi_h_cm} cm |{" "}
                            {p.is_diputar ? "Diputar" : "Standar"}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#161616] max-w-xs">
                          {p.instruksi_operator}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <Link
                            href={`/planning?plan=${plan.id}&step=${p.urutan_muat}`}
                            className="min-h-[36px] px-2.5 border border-[#161616] text-[#161616] hover:bg-[#161616] hover:text-white text-xs font-medium inline-flex items-center transition-colors"
                          >
                            Lihat di 3D
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="divide-y divide-[#e0e0e0]">
                {groupedPlacements.map(([groupLabel, rows]) => (
                  <div key={groupLabel} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#161616]">{groupLabel}</h3>
                      <span className="text-xs font-mono-num text-[#525252]">
                        {rows.filter((r) => r.sudah_dimuat_lapangan).length} / {rows.length} selesai
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {rows.map((p) => (
                        <div
                          key={p.id}
                          className={`p-3 border text-xs flex items-center justify-between gap-2 ${
                            p.sudah_dimuat_lapangan
                              ? "border-[#0e6027] bg-[#defbe6]/70"
                              : "border-[#e0e0e0] bg-white"
                          }`}
                        >
                          <label className="flex items-start gap-2.5 flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={p.sudah_dimuat_lapangan}
                              disabled={!canCheck || updatingId === p.id}
                              onChange={() => void toggleChecklist(p)}
                              className="w-4 h-4 mt-0.5 accent-[#0e6027]"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#161616] font-mono-num">
                                #{p.urutan_muat} {p.sku}
                              </div>
                              <div className="text-[#525252] truncate">{p.nama_barang}</div>
                              <div className="font-mono-num text-[#525252]">
                                ({p.posisi_x_cm},{p.posisi_y_cm},{p.posisi_z_cm}) cm |{" "}
                                {p.is_diputar ? "Diputar" : "Standar"}
                              </div>
                            </div>
                          </label>
                          <Link
                            href={`/planning?plan=${plan.id}&step=${p.urutan_muat}`}
                            className="shrink-0 min-h-[36px] px-2.5 border border-[#161616] text-[#161616] hover:bg-[#161616] hover:text-white text-xs font-medium inline-flex items-center transition-colors"
                          >
                            3D
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
      {pdfModalOpen && plan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-export-title"
          className="fixed inset-0 z-50 bg-[#161616]/65 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#161616] w-full max-w-md overflow-hidden">
            <div className="bg-[#161616] text-white px-5 py-4 border-b-2 border-[#c2410c]">
              <h2 id="pdf-export-title" className="text-lg font-semibold text-white">
                Pilih Isi Export PDF
              </h2>
              <p className="text-xs text-[#c6c6c6] mt-0.5">
                Ringkasan, visualisasi 3D, dan barang tidak muat selalu disertakan.
              </p>
            </div>

            <div className="p-5 space-y-2.5">
              <label className="flex items-start gap-3 p-3 border border-[#e0e0e0] hover:bg-[#f4f4f4] min-h-[48px] transition-colors">
                <input
                  type="checkbox"
                  checked={pdfOptions.picking}
                  onChange={(e) =>
                    setPdfOptions((prev) => ({ ...prev, picking: e.target.checked }))
                  }
                  className="w-5 h-5 mt-0.5 accent-[#c2410c]"
                />
                <div className="text-sm">
                  <div className="font-semibold text-[#161616]">1. Panduan Picking</div>
                  <div className="text-xs text-[#525252]">
                    Resume per palet ({DEFAULT_ITEMS_PER_PALLET} barang/palet), QTY, zona, dan catatan rotasi.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 border border-[#e0e0e0] hover:bg-[#f4f4f4] min-h-[48px] transition-colors">
                <input
                  type="checkbox"
                  checked={pdfOptions.step}
                  onChange={(e) =>
                    setPdfOptions((prev) => ({ ...prev, step: e.target.checked }))
                  }
                  className="w-5 h-5 mt-0.5 accent-[#c2410c]"
                />
                <div className="text-sm">
                  <div className="font-semibold text-[#161616]">2. Per Langkah</div>
                  <div className="text-xs text-[#525252]">
                    Urutan muat detail tiap unit beserta koordinat (X, Y, Z) dan instruksi operator.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 border border-[#e0e0e0] hover:bg-[#f4f4f4] min-h-[48px] transition-colors">
                <input
                  type="checkbox"
                  checked={pdfOptions.group}
                  onChange={(e) =>
                    setPdfOptions((prev) => ({ ...prev, group: e.target.checked }))
                  }
                  className="w-5 h-5 mt-0.5 accent-[#c2410c]"
                />
                <div className="text-sm">
                  <div className="font-semibold text-[#161616]">3. Per Grup Zona</div>
                  <div className="text-xs text-[#525252]">
                    Daftar barang dikelompokkan per zona kedalaman dan sisi kontainer.
                  </div>
                </div>
              </label>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#e0e0e0]">
                <button
                  type="button"
                  onClick={() => setPdfModalOpen(false)}
                  className="min-h-[44px] px-4 border border-[#161616] bg-white hover:bg-[#f4f4f4] text-[#161616] text-sm font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => {
                    setPdfModalOpen(false);
                    setExporting("pdf");
                    setError(null);
                    try {
                      exportPlanToPdf(plan, details, placements, pdfOptions);
                    } catch {
                      setError("Gagal membuat file PDF.");
                    } finally {
                      setExporting(null);
                    }
                  }}
                  className="min-h-[44px] px-5 bg-[#c2410c] hover:bg-[#9a3412] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                >
                  Unduh PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[#4b5560]">Memuat halaman laporan...</div>
      }
    >
      <ReportContent />
    </Suspense>
  );
}

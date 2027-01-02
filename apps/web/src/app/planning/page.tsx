"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ChangeEvent } from "react";
import { exportContainerVideoMp4 } from "@/lib/export-container-video";
import type {
  MasterBarang,
  MasterKontainer,
  PlacementRow,
  RencanaMuatan,
  SessionUser,
} from "@/lib/types";

const ContainerViewer3D = dynamic(
  () => import("@/components/ContainerViewer3D").then((m) => m.ContainerViewer3D),
  {
    ssr: false,
    loading: () => (
      <div className="h-[380px] sm:h-[460px] border border-[#8d8d8d] bg-[#f4f4f4] flex items-center justify-center text-sm text-[#525252]">
        Menyiapkan viewport 3D...
      </div>
    ),
  }
);

interface DraftLine {
  barang_id: string;
  sku: string;
  nama_barang: string;
  warna_hex: string;
  qty_rencana: number;
  prioritas_tujuan: number;
  catatan: string;
}

interface OptimizePopupState {
  planId: string;
  modeLabel: string;
  calculationMs: number;
  volumePct: number;
  weightPct: number;
  unitsLoaded: number;
  unitsUnplaced: number;
}

function PlanningContent() {
  const searchParams = useSearchParams();
  const initialPlanId = searchParams.get("plan");
  const initialStepParam = searchParams.get("step");

  const [user, setUser] = useState<SessionUser | null>(null);
  const [containers, setContainers] = useState<MasterKontainer[]>([]);
  const [catalog, setCatalog] = useState<MasterBarang[]>([]);
  const [plans, setPlans] = useState<RencanaMuatan[]>([]);

  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [activePlan, setActivePlan] = useState<RencanaMuatan | null>(null);
  const [placements, setPlacements] = useState<PlacementRow[]>([]);

  const [containerMode, setContainerMode] = useState<string>("preset");
  const [selectedContainerId, setSelectedContainerId] = useState<string>("");
  const [customName, setCustomName] = useState("Kontainer Kustom");
  const [customL, setCustomL] = useState("590");
  const [customW, setCustomW] = useState("235");
  const [customH, setCustomH] = useState("239");
  const [customMaxKg, setCustomMaxKg] = useState("28000");

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [pickItemId, setPickItemId] = useState<string>("");
  const [pickQty, setPickQty] = useState("1");
  const [pickPriority, setPickPriority] = useState("1");
  const [planNote, setPlanNote] = useState("");
  const [solverMode, setSolverMode] = useState<"fast" | "max">("fast");

  const [visibleStep, setVisibleStep] = useState<number>(0);
  const [focusOrder, setFocusOrder] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const [loading, setLoading] = useState(true);
  const [optimizing, setOptimizing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importSkippedTotal, setImportSkippedTotal] = useState(0);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState<string>("");
  const [editPriority, setEditPriority] = useState<string>("");
  const [resultPopup, setResultPopup] = useState<OptimizePopupState | null>(null);

  const canPlan = user?.role === "ADMIN" || user?.role === "OPERATOR_GUDANG";

  const loadPlanDetail = useCallback(async (planId: string, jumpStep?: number | null) => {
    setError(null);
    try {
      const res = await fetch(`/api/plans/${planId}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal memuat detail rencana.");
        return;
      }
      const p = data.plan as RencanaMuatan;
      const list = (data.placements ?? []) as PlacementRow[];
      setActivePlan(p);
      setSelectedPlanId(p.id);
      setEditingLineId(null);
      setPlacements(list);
      setLines(
        (data.details ?? []).map((d: DraftLine & { catatan: string | null }) => ({
          barang_id: d.barang_id,
          sku: d.sku,
          nama_barang: d.nama_barang,
          warna_hex: d.warna_hex,
          qty_rencana: d.qty_rencana,
          prioritas_tujuan: d.prioritas_tujuan,
          catatan: d.catatan ?? "",
        }))
      );
      setPlanNote(p.catatan ?? "");
      if (p.kontainer_id) {
        setContainerMode("preset");
        setSelectedContainerId(p.kontainer_id);
      } else {
        setContainerMode("custom");
        setCustomName(p.nama_kontainer);
        setCustomL(String(p.kontainer_panjang_cm));
        setCustomW(String(p.kontainer_lebar_cm));
        setCustomH(String(p.kontainer_tinggi_cm));
        setCustomMaxKg(String(p.kontainer_maks_berat_kg));
      }

      if (jumpStep && jumpStep > 0 && jumpStep <= list.length) {
        setVisibleStep(jumpStep);
        setFocusOrder(jumpStep);
      } else {
        setVisibleStep(list.length);
        setFocusOrder(null);
      }
      setPlaying(false);
    } catch {
      setError("Gagal menghubungi server.");
    }
  }, []);

  useEffect(() => {
    async function init() {
      setLoading(true);
      try {
        const [meRes, cRes, iRes, pRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/containers", { cache: "no-store" }),
          fetch("/api/items", { cache: "no-store" }),
          fetch("/api/plans", { cache: "no-store" }),
        ]);
        const me = await meRes.json().catch(() => ({}));
        const cData = await cRes.json().catch(() => ({}));
        const iData = await iRes.json().catch(() => ({}));
        const pData = await pRes.json().catch(() => ({}));

        setUser(me.user ?? null);
        const contList = (cData.containers ?? []) as MasterKontainer[];
        const itemList = (iData.items ?? []) as MasterBarang[];
        const planList = (pData.plans ?? []) as RencanaMuatan[];
        setContainers(contList);
        setCatalog(itemList);
        setPlans(planList);

        if (contList.length > 0) setSelectedContainerId(contList[0].id);
        if (itemList.length > 0) setPickItemId(itemList[0].id);

        if (!cRes.ok) setError(cData.error || "Database belum terhubung.");

        if (initialPlanId) {
          const parsedStep = initialStepParam ? Number(initialStepParam) : null;
          await loadPlanDetail(initialPlanId, parsedStep);
        }
      } catch {
        setError("Gagal memuat data awal.");
      } finally {
        setLoading(false);
      }
    }
    void init();
  }, [initialPlanId, initialStepParam, loadPlanDetail]);

  // Step-by-step playback timer.
  useEffect(() => {
    if (!playing || placements.length === 0) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const intervalMs = reduced ? 900 : 450;
    const id = window.setInterval(() => {
      setVisibleStep((prev) => {
        if (prev >= placements.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, placements.length]);

  useEffect(() => {
    if (!resultPopup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setResultPopup(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resultPopup]);

  const activeContainerDims = (() => {
    if (containerMode === "preset") {
      const c = containers.find((x) => x.id === selectedContainerId);
      if (c) {
        return {
          lengthCm: c.panjang_cm,
          widthCm: c.lebar_cm,
          heightCm: c.tinggi_cm,
          maxWeightKg: c.maks_berat_kg,
          label: c.nama_kontainer,
        };
      }
    }
    return {
      lengthCm: Number(customL) || 590,
      widthCm: Number(customW) || 235,
      heightCm: Number(customH) || 239,
      maxWeightKg: Number(customMaxKg) || 28000,
      label: customName || "Kontainer Kustom",
    };
  })();

  function addLine() {
    const item = catalog.find((x) => x.id === pickItemId);
    if (!item) return;
    const qty = Math.max(1, Math.floor(Number(pickQty) || 1));
    const priority = Math.min(99, Math.max(1, Math.floor(Number(pickPriority) || 1)));
    setLines((prev) => {
      const existing = prev.find((l) => l.barang_id === item.id);
      if (existing) {
        return prev.map((l) =>
          l.barang_id === item.id ? { ...l, qty_rencana: l.qty_rencana + qty, prioritas_tujuan: priority } : l
        );
      }
      return [
        ...prev,
        {
          barang_id: item.id,
          sku: item.sku,
          nama_barang: item.nama_barang,
          warna_hex: item.warna_hex,
          qty_rencana: qty,
          prioritas_tujuan: priority,
          catatan: "",
        },
      ];
    });
    setActivePlan(null);
    setSelectedPlanId("");
  }

  function removeLine(barangId: string) {
    setLines((prev) => prev.filter((l) => l.barang_id !== barangId));
    if (editingLineId === barangId) setEditingLineId(null);
    setActivePlan(null);
    setSelectedPlanId("");
  }

  function startEditLine(line: DraftLine) {
    setEditingLineId(line.barang_id);
    setEditQty(String(line.qty_rencana));
    setEditPriority(String(line.prioritas_tujuan));
  }

  function saveEditLine() {
    if (!editingLineId) return;
    const qty = Math.min(1500, Math.max(1, Math.floor(Number(editQty) || 1)));
    const priority = Math.min(99, Math.max(1, Math.floor(Number(editPriority) || 1)));
    setLines((prev) =>
      prev.map((l) =>
        l.barang_id === editingLineId
          ? { ...l, qty_rencana: qty, prioritas_tujuan: priority }
          : l
      )
    );
    setEditingLineId(null);
    setActivePlan(null);
    setSelectedPlanId("");
    setOptimizeError(null);
  }

  async function handleImportPlan(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setError(null);
    setFeedback(null);
    setImportErrors([]);
    setImportSkippedTotal(0);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/plans/import", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      const rowErrors = Array.isArray(data.errors) ? (data.errors as string[]) : [];
      if (!res.ok) {
        setError(data.error || "Gagal membaca file Excel rencana.");
        if (rowErrors.length > 0) {
          setImportErrors(rowErrors);
          setImportSkippedTotal(Number(data.skipped) || rowErrors.length);
        }
        return;
      }
      const skippedCount = Number(data.skipped) || rowErrors.length;
      if (rowErrors.length > 0) {
        setImportErrors(rowErrors);
        setImportSkippedTotal(skippedCount);
      }
      setLines(data.lines ?? []);
      setEditingLineId(null);
      setActivePlan(null);
      setSelectedPlanId("");
      setFeedback(
        `Berhasil memuat ${(data.lines ?? []).length} SKU dari Excel.${
          skippedCount > 0 ? ` ${skippedCount} baris dilewati, lihat detail di bawah.` : ""
        }`
      );
    } catch {
      setError("Upload Excel rencana gagal.");
    } finally {
      setImporting(false);
    }
  }

  async function handleOptimize(mode: "fast" | "max") {
    if (lines.length === 0) {
      const msg = "Tambahkan minimal 1 barang ke daftar muatan terlebih dahulu.";
      setError(msg);
      setOptimizeError(msg);
      return;
    }
    const totalUnits = lines.reduce((sum, l) => sum + l.qty_rencana, 0);
    if (totalUnits > 1500) {
      const msg = `Total unit (${totalUnits}) melebihi batas maksimum solver (1500 unit).`;
      setError(msg);
      setOptimizeError(msg);
      return;
    }
    setSolverMode(mode);
    setOptimizing(true);
    setError(null);
    setOptimizeError(null);
    setFeedback(null);
    setResultPopup(null);
    setPlaying(false);
    try {
      let planId = selectedPlanId;
      if (!planId) {
        const preset =
          containerMode === "preset"
            ? containers.find((c) => c.id === selectedContainerId)
            : null;
        const createRes = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kontainer_id: preset ? preset.id : null,
            nama_kontainer: activeContainerDims.label,
            kontainer_panjang_cm: activeContainerDims.lengthCm,
            kontainer_lebar_cm: activeContainerDims.widthCm,
            kontainer_tinggi_cm: activeContainerDims.heightCm,
            kontainer_maks_berat_kg: activeContainerDims.maxWeightKg,
            catatan: planNote || null,
            items: lines.map((l) => ({
              barang_id: l.barang_id,
              qty_rencana: l.qty_rencana,
              prioritas_tujuan: l.prioritas_tujuan,
              catatan: l.catatan || null,
            })),
          }),
        });
        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok) {
          const msg = createData.error || "Gagal menyimpan rencana muatan.";
          setError(msg);
          setOptimizeError(msg);
          return;
        }
        planId = createData.plan.id;
      }

      const optRes = await fetch("/api/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rencana_id: planId, mode }),
      });
      const optData = await optRes.json().catch(() => ({}));
      if (!optRes.ok) {
        const msg = optData.error || "Optimasi gagal dijalankan.";
        setError(msg);
        setOptimizeError(msg);
        return;
      }

      const pListRes = await fetch("/api/plans", { cache: "no-store" });
      const pListData = await pListRes.json().catch(() => ({}));
      setPlans(pListData.plans ?? []);

      await loadPlanDetail(planId);
      const modeLabel = mode === "max" ? "Mode Maksimal" : "Mode Cepat";
      const summary = optData.result;
      setFeedback(
        `Optimasi ${modeLabel} selesai dalam ${summary.calculation_time_ms} ms. Utilisasi volume ${summary.volume_utilization_pct}% (${summary.total_units_loaded} termuat, ${summary.total_units_unplaced} tidak muat).`
      );
      setResultPopup({
        planId,
        modeLabel,
        calculationMs: Number(summary.calculation_time_ms) || 0,
        volumePct: Number(summary.volume_utilization_pct) || 0,
        weightPct: Number(summary.weight_utilization_pct) || 0,
        unitsLoaded: Number(summary.total_units_loaded) || 0,
        unitsUnplaced: Number(summary.total_units_unplaced) || 0,
      });
    } catch {
      const msg = "Koneksi gagal saat menghubungi solver optimasi.";
      setError(msg);
      setOptimizeError(msg);
    } finally {
      setOptimizing(false);
    }
  }

  async function handleDownloadVideo() {
    if (placements.length === 0 || exportingVideo) return;
    setExportingVideo(true);
    setVideoProgress(0);
    setError(null);
    setFeedback(null);
    try {
      await exportContainerVideoMp4({
        container: activeContainerDims,
        placements,
        fileNameBase: activePlan?.nomor_rencana || activeContainerDims.label,
        utilizationVolumePct: activePlan ? Number(activePlan.utilisasi_volume_pct) : null,
        utilizationWeightPct: activePlan ? Number(activePlan.utilisasi_berat_pct) : null,
        onProgress: setVideoProgress,
      });
      setFeedback("Video proses penataan 3D MP4 berhasil diunduh.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal membuat video proses penataan 3D MP4."
      );
    } finally {
      setExportingVideo(false);
      setVideoProgress(0);
    }
  }

  const totalDraftUnits = lines.reduce((sum, l) => sum + l.qty_rencana, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 bg-white border border-[#e0e0e0] p-5">
        <div>
          <h1 className="text-2xl font-normal text-[#161616] tracking-tight">
            Perencanaan & Visualisasi 3D
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Pilih kontainer, susun daftar muatan, jalankan solver Rust BRKGA + EMS, lalu
            periksa posisi setiap kotak secara interaktif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="select-saved-plan" className="text-xs font-medium text-[#525252]">
              Rencana tersimpan
            </label>
            <select
              id="select-saved-plan"
              value={selectedPlanId}
              onChange={(e) => {
                const id = e.target.value;
                if (id) void loadPlanDetail(id);
                else {
                  setSelectedPlanId("");
                  setActivePlan(null);
                  setPlacements([]);
                  setLines([]);
                  setVisibleStep(0);
                  setFocusOrder(null);
                }
              }}
              className="min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm text-[#161616]"
            >
              <option value="">Rencana baru</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nomor_rencana} ({p.nama_kontainer})
                </option>
              ))}
            </select>
          </div>
          {activePlan && (
            <Link
              href={`/report?plan=${activePlan.id}`}
              className="min-h-[44px] px-4 border border-[#161616] bg-white hover:bg-[#161616] hover:text-white text-[#161616] text-sm font-medium flex items-center transition-colors"
            >
              Buka Laporan
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 border border-[#a2191f] bg-[#fff1f1] text-[#a2191f] text-sm font-medium">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="p-3.5 border border-[#0e6027] bg-[#defbe6] text-[#0e6027] text-sm font-medium">
          {feedback}
        </div>
      )}
      {importErrors.length > 0 && (
        <div
          role="alert"
          className="border border-[#c2410c] bg-[#fff7ed] text-[#9a3412] p-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#9a3412]">
              Detail Baris yang Dilewati ({importSkippedTotal} baris)
            </h2>
            <button
              type="button"
              onClick={() => {
                setImportErrors([]);
                setImportSkippedTotal(0);
              }}
              className="min-h-[36px] px-3 border border-[#c2410c] bg-white hover:bg-[#ffedd5] text-[#9a3412] text-xs font-medium transition-colors"
            >
              Tutup Detail
            </button>
          </div>
          <ul className="max-h-60 overflow-y-auto list-disc list-inside space-y-1 text-xs font-mono-num text-[#161616] bg-white border border-[#fdba74] p-3">
            {importErrors.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
          {importSkippedTotal > importErrors.length && (
            <p className="text-xs text-[#9a3412]">
              Menampilkan {importErrors.length} error pertama dari {importSkippedTotal} baris
              bermasalah.
            </p>
          )}
        </div>
      )}

      {loading ? (
        <div className="p-8 surface-panel text-sm text-[#525252]">
          Memuat data kontainer dan katalog barang...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Container + Cargo List + Run Solver */}
          <div className="lg:col-span-5 space-y-4">
            <section className="surface-panel p-5 space-y-3.5">
              <div className="flex items-center gap-2.5 border-b border-[#e0e0e0] pb-2.5">
                <span className="px-2 py-0.5 bg-[#161616] text-white text-[11px] font-mono-num font-semibold">
                  01
                </span>
                <h2 className="text-base font-semibold text-[#161616]">Kontainer</h2>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`min-h-[44px] px-3 border text-sm font-medium flex items-center justify-center gap-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                    containerMode === "preset"
                      ? "bg-[#161616] border-[#161616] text-white"
                      : "bg-white border-[#8d8d8d] text-[#161616] hover:bg-[#f4f4f4]"
                  }`}
                >
                  <input
                    type="radio"
                    name="containerMode"
                    checked={containerMode === "preset"}
                    onChange={() => setContainerMode("preset")}
                    className="sr-only"
                  />
                  Preset
                </label>
                <label
                  className={`min-h-[44px] px-3 border text-sm font-medium flex items-center justify-center gap-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                    containerMode === "custom"
                      ? "bg-[#161616] border-[#161616] text-white"
                      : "bg-white border-[#8d8d8d] text-[#161616] hover:bg-[#f4f4f4]"
                  }`}
                >
                  <input
                    type="radio"
                    name="containerMode"
                    checked={containerMode === "custom"}
                    onChange={() => setContainerMode("custom")}
                    className="sr-only"
                  />
                  Kustom
                </label>
              </div>

              {containerMode === "preset" ? (
                <div>
                  <label htmlFor="preset-container" className="block text-xs font-medium text-[#525252] mb-1">
                    Tipe Kontainer
                  </label>
                  <select
                    id="preset-container"
                    value={selectedContainerId}
                    onChange={(e) => {
                      setSelectedContainerId(e.target.value);
                      setSelectedPlanId("");
                    }}
                    className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm text-[#161616]"
                  >
                    {containers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nama_kontainer} ({c.panjang_cm} x {c.lebar_cm} x {c.tinggi_cm} cm, maks{" "}
                        {c.maks_berat_kg} kg)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label htmlFor="c-name" className="block text-xs font-medium text-[#525252] mb-1">
                      Nama Kontainer
                    </label>
                    <input
                      id="c-name"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm text-[#161616]"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label htmlFor="c-l" className="block text-xs text-[#525252] mb-1">P (cm)</label>
                      <input id="c-l" type="number" min="1" value={customL} onChange={(e) => setCustomL(e.target.value)} className="w-full min-h-[44px] px-2 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num" />
                    </div>
                    <div>
                      <label htmlFor="c-w" className="block text-xs text-[#525252] mb-1">L (cm)</label>
                      <input id="c-w" type="number" min="1" value={customW} onChange={(e) => setCustomW(e.target.value)} className="w-full min-h-[44px] px-2 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num" />
                    </div>
                    <div>
                      <label htmlFor="c-h" className="block text-xs text-[#525252] mb-1">T (cm)</label>
                      <input id="c-h" type="number" min="1" value={customH} onChange={(e) => setCustomH(e.target.value)} className="w-full min-h-[44px] px-2 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num" />
                    </div>
                    <div>
                      <label htmlFor="c-kg" className="block text-xs text-[#525252] mb-1">Maks kg</label>
                      <input id="c-kg" type="number" min="1" value={customMaxKg} onChange={(e) => setCustomMaxKg(e.target.value)} className="w-full min-h-[44px] px-2 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num" />
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="surface-panel p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e0e0e0] pb-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 bg-[#161616] text-white text-[11px] font-mono-num font-semibold">
                    02
                  </span>
                  <h2 className="text-base font-semibold text-[#161616]">
                    Daftar Muatan ({totalDraftUnits} unit)
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="/api/plans/template"
                    download="Template_Perencanaan_Muatan.xlsx"
                    className="min-h-[38px] px-3 border border-[#8d8d8d] text-xs font-medium text-[#161616] hover:bg-[#f4f4f4] flex items-center transition-colors"
                  >
                    Template Excel
                  </a>
                  {canPlan && (
                    <label
                      htmlFor="upload-plan-excel"
                      className={`min-h-[38px] px-3 border border-[#161616] text-xs font-medium text-[#161616] hover:bg-[#161616] hover:text-white flex items-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                        importing ? "opacity-60 pointer-events-none" : ""
                      }`}
                    >
                      {importing ? "Membaca..." : "Upload Excel"}
                      <input
                        id="upload-plan-excel"
                        type="file"
                        accept=".xlsx,.xls"
                        onChange={handleImportPlan}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
              </div>

              {canPlan && catalog.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-6">
                    <label htmlFor="pick-item" className="block text-xs text-[#525252] mb-1">
                      Pilih Barang
                    </label>
                    <select
                      id="pick-item"
                      value={pickItemId}
                      onChange={(e) => setPickItemId(e.target.value)}
                      className="w-full min-h-[44px] px-2 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm"
                    >
                      {catalog.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.sku} - {i.nama_barang}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="pick-qty" className="block text-xs text-[#525252] mb-1">
                      Qty
                    </label>
                    <input
                      id="pick-qty"
                      type="number"
                      min="1"
                      max="1500"
                      value={pickQty}
                      onChange={(e) => setPickQty(e.target.value)}
                      className="w-full min-h-[44px] px-2 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="pick-prio" className="block text-xs text-[#525252] mb-1">
                      Prio
                    </label>
                    <input
                      id="pick-prio"
                      type="number"
                      min="1"
                      max="99"
                      value={pickPriority}
                      onChange={(e) => setPickPriority(e.target.value)}
                      className="w-full min-h-[44px] px-2 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={addLine}
                      className="w-full min-h-[44px] bg-[#161616] hover:bg-[#262626] text-white text-xs font-medium"
                    >
                      Tambah
                    </button>
                  </div>
                </div>
              )}

              {lines.length === 0 ? (
                <div className="p-3 bg-[#f4f4f4] border border-[#e0e0e0] text-xs text-[#525252]">
                  Daftar muatan kosong. Tambahkan barang atau upload Template_Perencanaan_Muatan.xlsx.
                </div>
              ) : (
                <div className="overflow-x-auto border-t border-[#e0e0e0]">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="text-[#525252] border-b border-[#161616]">
                        <th className="py-2 pr-2 font-semibold">SKU</th>
                        <th className="py-2 pr-2 font-semibold text-right">Qty</th>
                        <th className="py-2 pr-2 font-semibold text-right">Prio</th>
                        {canPlan && <th className="py-2 font-semibold text-right">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => {
                        const isEditing = editingLineId === l.barang_id;
                        return (
                          <tr
                            key={l.barang_id}
                            className={`border-b border-[#e0e0e0] last:border-b-0 ${
                              isEditing ? "bg-[#fff7ed]" : ""
                            }`}
                          >
                            <td className="py-2 pr-2 text-[#161616]">
                              <span className="inline-flex items-center gap-1.5 font-mono-num font-medium">
                                <span
                                  aria-hidden="true"
                                  style={{ backgroundColor: l.warna_hex }}
                                  className="w-2.5 h-2.5 rounded-[2px] border border-[#161616]/60"
                                />
                                {l.sku}
                              </span>
                              <div className="text-[#525252]">{l.nama_barang}</div>
                            </td>
                            <td className="py-2 pr-2 font-mono-num text-right text-[#161616]">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min="1"
                                  max="1500"
                                  autoFocus
                                  aria-label={`Qty ${l.sku}`}
                                  value={editQty}
                                  onChange={(e) => setEditQty(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      saveEditLine();
                                    } else if (e.key === "Escape") {
                                      setEditingLineId(null);
                                    }
                                  }}
                                  className="w-16 min-h-[36px] px-1.5 text-right border border-[#c2410c] bg-white text-xs font-mono-num"
                                />
                              ) : (
                                l.qty_rencana
                              )}
                            </td>
                            <td className="py-2 pr-2 font-mono-num text-right text-[#525252]">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min="1"
                                  max="99"
                                  aria-label={`Prioritas ${l.sku}`}
                                  value={editPriority}
                                  onChange={(e) => setEditPriority(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      saveEditLine();
                                    } else if (e.key === "Escape") {
                                      setEditingLineId(null);
                                    }
                                  }}
                                  className="w-14 min-h-[36px] px-1.5 text-right border border-[#c2410c] bg-white text-xs font-mono-num text-[#161616]"
                                />
                              ) : (
                                l.prioritas_tujuan
                              )}
                            </td>
                            {canPlan && (
                              <td className="py-2 text-right whitespace-nowrap">
                                {isEditing ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={saveEditLine}
                                      className="min-h-[36px] px-2.5 bg-[#c2410c] hover:bg-[#9a3412] text-white text-xs font-medium transition-colors"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingLineId(null)}
                                      className="min-h-[36px] px-2 border border-[#8d8d8d] bg-white hover:bg-[#f4f4f4] text-[#161616] text-xs transition-colors"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => startEditLine(l)}
                                      className="min-h-[36px] px-2.5 border border-[#161616] bg-white hover:bg-[#f4f4f4] text-[#161616] text-xs font-medium transition-colors"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => removeLine(l.barang_id)}
                                      className="min-h-[36px] px-2 border border-[#a2191f] text-[#a2191f] hover:bg-[#fff1f1] text-xs transition-colors"
                                    >
                                      Hapus
                                    </button>
                                  </div>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <label htmlFor="plan-note" className="block text-xs text-[#525252] mb-1">
                  Catatan Rencana (opsional)
                </label>
                <input
                  id="plan-note"
                  value={planNote}
                  onChange={(e) => setPlanNote(e.target.value)}
                  disabled={!canPlan}
                  placeholder="Contoh: Pengiriman cabang Surabaya"
                  className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm disabled:opacity-60"
                />
              </div>

              <div className="pt-3 border-t border-[#e0e0e0] space-y-2.5">
                {canPlan ? (
                  <>
                    <div className="text-xs font-medium text-[#525252]">
                      Klik salah satu tombol untuk langsung menjalankan analisa 3D:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={optimizing || lines.length === 0}
                        onClick={() => void handleOptimize("fast")}
                        className="min-h-[46px] px-3 bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                      >
                        {optimizing && solverMode === "fast"
                          ? "Menghitung Mode Cepat..."
                          : "Mode Cepat (2 detik)"}
                      </button>
                      <button
                        type="button"
                        disabled={optimizing || lines.length === 0}
                        onClick={() => void handleOptimize("max")}
                        className="min-h-[46px] px-3 bg-[#161616] hover:bg-[#262626] active:bg-[#393939] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                      >
                        {optimizing && solverMode === "max"
                          ? "Menghitung Mode Maksimal..."
                          : "Mode Maksimal (18 detik)"}
                      </button>
                    </div>
                    <p className="text-xs text-[#525252]">
                      {optimizing
                        ? `Proses optimasi sedang berjalan (${solverMode === "max" ? "estimasi maks 18 detik" : "estimasi maks 2 detik"}). Popup akan muncul saat selesai.`
                        : lines.length === 0
                          ? "Tambahkan minimal 1 barang terlebih dahulu untuk mulai optimasi."
                          : `Siap menganalisa ${totalDraftUnits} unit. Popup ringkasan muncul otomatis saat selesai.`}
                    </p>
                    {optimizeError && (
                      <div
                        role="alert"
                        className="p-3 border border-[#a2191f] bg-[#fff1f1] text-[#a2191f] text-xs font-medium"
                      >
                        {optimizeError}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-[#525252]">
                    Masuk sebagai Admin atau Operator Gudang untuk menyimpan rencana dan
                    menjalankan optimasi solver.
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Right Panel: 3D Viewer & Step Playback */}
          <div className="lg:col-span-7 space-y-4">
            <section className="surface-panel overflow-hidden">
              <div className="bg-[#161616] text-white px-5 py-3.5 border-b-2 border-[#c2410c] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Visualisasi Kontainer 3D
                  </h2>
                  <p className="text-xs text-[#c6c6c6]">{activeContainerDims.label}</p>
                </div>
                {activePlan && (
                  <div className="flex flex-wrap gap-2 text-xs font-mono-num">
                    <span className="px-2.5 py-1 bg-[#262626] border border-[#525252] text-white">
                      Vol: <strong className="text-[#fdba74]">{Number(activePlan.utilisasi_volume_pct).toFixed(2)}%</strong>
                    </span>
                    <span className="px-2.5 py-1 bg-[#262626] border border-[#525252] text-white">
                      Berat: <strong>{Number(activePlan.utilisasi_berat_pct).toFixed(2)}%</strong>
                    </span>
                    <span className="px-2.5 py-1 bg-[#262626] border border-[#525252] text-white">
                      Muat: <strong>{activePlan.total_unit_termuat}</strong> / Gagal:{" "}
                      <strong>{activePlan.total_unit_tidak_muat}</strong>
                    </span>
                  </div>
                )}
              </div>

              <div className="p-4 sm:p-5 space-y-4">
              <ContainerViewer3D
                container={activeContainerDims}
                placements={placements}
                visibleStep={visibleStep}
                unplacedCount={activePlan ? activePlan.total_unit_tidak_muat : null}
                focusOrder={focusOrder}
              />

              {placements.length > 0 ? (
                <div className="space-y-3 pt-3 border-t border-[#e0e0e0]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[#161616] font-mono-num">
                      Urutan Muat: {visibleStep} / {placements.length}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setFocusOrder(null);
                          setVisibleStep((s) => Math.max(0, s - 1));
                        }}
                        className="min-h-[40px] px-3 border border-[#8d8d8d] bg-white hover:bg-[#f4f4f4] text-xs font-medium text-[#161616] transition-colors"
                      >
                        Sebelumnya
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!playing && visibleStep >= placements.length) {
                            setVisibleStep(0);
                          }
                          setFocusOrder(null);
                          setPlaying((p) => !p);
                        }}
                        className="min-h-[40px] px-4 bg-[#161616] hover:bg-[#262626] text-white text-xs font-medium transition-colors"
                      >
                        {playing ? "Jeda" : "Putar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setFocusOrder(null);
                          setVisibleStep((s) => Math.min(placements.length, s + 1));
                        }}
                        className="min-h-[40px] px-3 border border-[#8d8d8d] bg-white hover:bg-[#f4f4f4] text-xs font-medium text-[#161616] transition-colors"
                      >
                        Berikutnya
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setFocusOrder(null);
                          setVisibleStep(placements.length);
                        }}
                        className="min-h-[40px] px-3 border border-[#8d8d8d] bg-white hover:bg-[#f4f4f4] text-xs font-medium text-[#161616] transition-colors"
                      >
                        Tampilkan Semua
                      </button>
                      <button
                        type="button"
                        disabled={exportingVideo}
                        onClick={() => void handleDownloadVideo()}
                        className="min-h-[40px] px-3.5 bg-[#c2410c] hover:bg-[#9a3412] disabled:opacity-60 text-white text-xs font-medium font-mono-num transition-colors"
                      >
                        {exportingVideo
                          ? `Merender MP4 ${videoProgress}%`
                          : "Unduh Video MP4"}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="step-slider" className="sr-only">
                      Geser urutan penataan muatan
                    </label>
                    <input
                      id="step-slider"
                      type="range"
                      min={0}
                      max={placements.length}
                      value={visibleStep}
                      onChange={(e) => {
                        setPlaying(false);
                        setFocusOrder(null);
                        setVisibleStep(Number(e.target.value));
                      }}
                      className="w-full accent-[#c2410c]"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#525252]">
                  Arahkan kursor atau klik kotak setelah optimasi selesai untuk melihat
                  koordinat (X, Y, Z) dan instruksi penataan operator.
                </p>
              )}
              </div>
            </section>
          </div>
        </div>
      )}
      {resultPopup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="optimize-done-title"
          className="fixed inset-0 z-50 bg-[#161616]/65 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#161616] w-full max-w-md overflow-hidden">
            <div className="bg-[#161616] text-white px-5 py-4 border-b-2 border-[#c2410c] flex items-center justify-between gap-3">
              <div>
                <h2 id="optimize-done-title" className="text-lg font-semibold text-white">
                  Perencanaan Selesai
                </h2>
                <p className="text-xs text-[#c6c6c6] mt-0.5">
                  {resultPopup.modeLabel} selesai dalam{" "}
                  <span className="font-mono-num text-white">{resultPopup.calculationMs} ms</span>
                </p>
              </div>
              <span
                className={`px-2.5 py-1 text-xs font-semibold border ${
                  resultPopup.unitsUnplaced > 0
                    ? "bg-[#fff7ed] text-[#9a3412] border-[#c2410c]"
                    : "bg-[#defbe6] text-[#0e6027] border-[#0e6027]"
                }`}
              >
                {resultPopup.unitsUnplaced > 0 ? "SEBAGIAN" : "SELESAI"}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#f4f4f4] border border-[#e0e0e0] p-3">
                  <div className="text-xs text-[#525252]">Utilisasi Volume</div>
                  <div className="text-2xl font-semibold font-mono-num text-[#161616] mt-1">
                    {resultPopup.volumePct.toFixed(2)}%
                  </div>
                </div>
                <div className="bg-[#f4f4f4] border border-[#e0e0e0] p-3">
                  <div className="text-xs text-[#525252]">Utilisasi Berat</div>
                  <div className="text-2xl font-semibold font-mono-num text-[#161616] mt-1">
                    {resultPopup.weightPct.toFixed(2)}%
                  </div>
                </div>
                <div className="bg-[#defbe6] border border-[#0e6027] p-3">
                  <div className="text-xs text-[#0e6027] font-medium">Unit Termuat</div>
                  <div className="text-2xl font-semibold font-mono-num text-[#0e6027] mt-1">
                    {resultPopup.unitsLoaded}
                  </div>
                </div>
                <div
                  className={`border p-3 ${
                    resultPopup.unitsUnplaced > 0
                      ? "bg-[#fff1f1] border-[#a2191f]"
                      : "bg-[#f4f4f4] border-[#e0e0e0]"
                  }`}
                >
                  <div
                    className={`text-xs font-medium ${
                      resultPopup.unitsUnplaced > 0 ? "text-[#a2191f]" : "text-[#525252]"
                    }`}
                  >
                    Tidak Muat
                  </div>
                  <div
                    className={`text-2xl font-semibold font-mono-num mt-1 ${
                      resultPopup.unitsUnplaced > 0 ? "text-[#a2191f]" : "text-[#161616]"
                    }`}
                  >
                    {resultPopup.unitsUnplaced}
                  </div>
                </div>
              </div>

              {resultPopup.unitsUnplaced > 0 && (
                <p className="text-xs text-[#9a3412] bg-[#fff7ed] border border-[#c2410c] p-3">
                  Sebagian barang belum masuk. Periksa detail alasan di halaman Laporan atau
                  coba jalankan ulang dengan Mode Maksimal.
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#e0e0e0]">
                <Link
                  href={`/report?plan=${resultPopup.planId}`}
                  onClick={() => setResultPopup(null)}
                  className="min-h-[44px] px-4 border border-[#161616] bg-white hover:bg-[#f4f4f4] text-[#161616] text-sm font-medium inline-flex items-center transition-colors"
                >
                  Buka Laporan
                </Link>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setResultPopup(null)}
                  className="min-h-[44px] px-5 bg-[#c2410c] hover:bg-[#9a3412] text-white text-sm font-medium transition-colors"
                >
                  Lihat Visualisasi 3D
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlanningPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[#525252]">Memuat halaman perencanaan...</div>
      }
    >
      <PlanningContent />
    </Suspense>
  );
}

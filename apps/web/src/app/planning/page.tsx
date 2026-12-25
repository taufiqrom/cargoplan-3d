"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ChangeEvent } from "react";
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
      <div className="h-[380px] sm:h-[460px] rounded-md border border-[#6b7785] bg-[#eceff2] flex items-center justify-center text-sm text-[#4b5560]">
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
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isAdmin = user?.role === "ADMIN";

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
    setActivePlan(null);
    setSelectedPlanId("");
  }

  async function handleImportPlan(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/plans/import", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal membaca file Excel rencana.");
        return;
      }
      setLines(data.lines ?? []);
      setActivePlan(null);
      setSelectedPlanId("");
      setFeedback(
        `Berhasil memuat ${(data.lines ?? []).length} SKU dari Excel.${
          (data.errors ?? []).length > 0 ? ` ${data.errors.length} baris dilewati.` : ""
        }`
      );
    } catch {
      setError("Upload Excel rencana gagal.");
    } finally {
      setImporting(false);
    }
  }

  async function handleOptimize() {
    if (lines.length === 0) {
      setError("Tambahkan minimal 1 barang ke daftar muatan terlebih dahulu.");
      return;
    }
    setOptimizing(true);
    setError(null);
    setFeedback(null);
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
          setError(createData.error || "Gagal menyimpan rencana muatan.");
          return;
        }
        planId = createData.plan.id;
      }

      const optRes = await fetch("/api/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rencana_id: planId, mode: solverMode }),
      });
      const optData = await optRes.json().catch(() => ({}));
      if (!optRes.ok) {
        setError(optData.error || "Optimasi gagal dijalankan.");
        return;
      }

      const pListRes = await fetch("/api/plans", { cache: "no-store" });
      const pListData = await pListRes.json().catch(() => ({}));
      setPlans(pListData.plans ?? []);

      await loadPlanDetail(planId);
      setFeedback(
        `Optimasi selesai dalam ${optData.result.calculation_time_ms} ms. Utilisasi volume ${optData.result.volume_utilization_pct}% (${optData.result.total_units_loaded} termuat, ${optData.result.total_units_unplaced} tidak muat).`
      );
    } catch {
      setError("Koneksi gagal saat menghubungi solver optimasi.");
    } finally {
      setOptimizing(false);
    }
  }

  const totalDraftUnits = lines.reduce((sum, l) => sum + l.qty_rencana, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 bg-white border border-[#bdd6c5] rounded-[10px] p-5">
        <div>
          <h1 className="text-2xl font-bold text-[#14532d] tracking-tight">
            Perencanaan & Visualisasi 3D
          </h1>
          <p className="text-sm text-[#475569] mt-1">
            Pilih kontainer, susun daftar muatan, jalankan solver Rust BRKGA + EMS, lalu
            periksa posisi setiap kotak secara interaktif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="select-saved-plan" className="text-xs font-medium text-[#475569]">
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
              className="min-h-[44px] px-3 rounded-md border border-[#64748b] bg-white text-sm text-[#0f172a]"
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
              className="min-h-[44px] px-4 rounded-md border border-[#14532d] bg-white hover:bg-[#14532d] hover:text-white text-[#14532d] text-sm font-medium flex items-center transition-colors"
            >
              Buka Laporan
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm font-medium">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="p-3.5 rounded-lg border border-[#065f46] bg-[#ecfdf5] text-[#065f46] text-sm font-medium">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="p-8 surface-panel text-sm text-[#475569]">
          Memuat data kontainer dan katalog barang...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Container + Cargo List + Run Solver */}
          <div className="lg:col-span-5 space-y-4">
            <section className="surface-panel p-5 space-y-3.5">
              <div className="flex items-center gap-2.5 border-b border-[#d5e7db] pb-2.5">
                <span className="px-2 py-0.5 rounded bg-[#14532d] text-white text-[11px] font-mono-num font-semibold">
                  01
                </span>
                <h2 className="text-base font-semibold text-[#0f172a]">Kontainer</h2>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`min-h-[44px] px-3 rounded-md border text-sm font-medium flex items-center justify-center gap-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                    containerMode === "preset"
                      ? "bg-[#14532d] border-[#14532d] text-white"
                      : "bg-white border-[#64748b] text-[#0f172a] hover:bg-[#f2f8f4]"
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
                  className={`min-h-[44px] px-3 rounded-md border text-sm font-medium flex items-center justify-center gap-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                    containerMode === "custom"
                      ? "bg-[#14532d] border-[#14532d] text-white"
                      : "bg-white border-[#64748b] text-[#0f172a] hover:bg-[#f2f8f4]"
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
                  <label htmlFor="preset-container" className="block text-xs font-medium text-[#4b5560] mb-1">
                    Tipe Kontainer
                  </label>
                  <select
                    id="preset-container"
                    value={selectedContainerId}
                    onChange={(e) => {
                      setSelectedContainerId(e.target.value);
                      setSelectedPlanId("");
                    }}
                    className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] bg-white text-sm"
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
                    <label htmlFor="c-name" className="block text-xs font-medium text-[#4b5560] mb-1">
                      Nama Kontainer
                    </label>
                    <input
                      id="c-name"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label htmlFor="c-l" className="block text-xs text-[#4b5560] mb-1">P (cm)</label>
                      <input id="c-l" type="number" min="1" value={customL} onChange={(e) => setCustomL(e.target.value)} className="w-full min-h-[44px] px-2 rounded border border-[#6b7785] text-sm font-mono-num" />
                    </div>
                    <div>
                      <label htmlFor="c-w" className="block text-xs text-[#4b5560] mb-1">L (cm)</label>
                      <input id="c-w" type="number" min="1" value={customW} onChange={(e) => setCustomW(e.target.value)} className="w-full min-h-[44px] px-2 rounded border border-[#6b7785] text-sm font-mono-num" />
                    </div>
                    <div>
                      <label htmlFor="c-h" className="block text-xs text-[#4b5560] mb-1">T (cm)</label>
                      <input id="c-h" type="number" min="1" value={customH} onChange={(e) => setCustomH(e.target.value)} className="w-full min-h-[44px] px-2 rounded border border-[#6b7785] text-sm font-mono-num" />
                    </div>
                    <div>
                      <label htmlFor="c-kg" className="block text-xs text-[#4b5560] mb-1">Maks kg</label>
                      <input id="c-kg" type="number" min="1" value={customMaxKg} onChange={(e) => setCustomMaxKg(e.target.value)} className="w-full min-h-[44px] px-2 rounded border border-[#6b7785] text-sm font-mono-num" />
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="surface-panel p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d5e7db] pb-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-[#14532d] text-white text-[11px] font-mono-num font-semibold">
                    02
                  </span>
                  <h2 className="text-base font-semibold text-[#0f172a]">
                    Daftar Muatan ({totalDraftUnits} unit)
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="/api/plans/template"
                    download="Template_Perencanaan_Muatan.xlsx"
                    className="min-h-[38px] px-3 rounded-md border border-[#64748b] text-xs font-medium text-[#0f172a] hover:bg-[#f2f8f4] flex items-center transition-colors"
                  >
                    Template Excel
                  </a>
                  {isAdmin && (
                    <label
                      htmlFor="upload-plan-excel"
                      className={`min-h-[38px] px-3 rounded-md border border-[#14532d] text-xs font-medium text-[#14532d] hover:bg-[#14532d] hover:text-white flex items-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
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

              {isAdmin && catalog.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-6">
                    <label htmlFor="pick-item" className="block text-xs text-[#4b5560] mb-1">
                      Pilih Barang
                    </label>
                    <select
                      id="pick-item"
                      value={pickItemId}
                      onChange={(e) => setPickItemId(e.target.value)}
                      className="w-full min-h-[44px] px-2 rounded border border-[#6b7785] bg-white text-sm"
                    >
                      {catalog.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.sku} - {i.nama_barang}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="pick-qty" className="block text-xs text-[#4b5560] mb-1">
                      Qty
                    </label>
                    <input
                      id="pick-qty"
                      type="number"
                      min="1"
                      max="1500"
                      value={pickQty}
                      onChange={(e) => setPickQty(e.target.value)}
                      className="w-full min-h-[44px] px-2 rounded border border-[#6b7785] text-sm font-mono-num"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="pick-prio" className="block text-xs text-[#4b5560] mb-1">
                      Prio
                    </label>
                    <input
                      id="pick-prio"
                      type="number"
                      min="1"
                      max="99"
                      value={pickPriority}
                      onChange={(e) => setPickPriority(e.target.value)}
                      className="w-full min-h-[44px] px-2 rounded border border-[#6b7785] text-sm font-mono-num"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={addLine}
                      className="w-full min-h-[44px] rounded bg-[#14532d] hover:bg-[#0f3d22] text-white text-xs font-medium"
                    >
                      Tambah
                    </button>
                  </div>
                </div>
              )}

              {lines.length === 0 ? (
                <div className="p-3 rounded bg-[#f2f8f4] text-xs text-[#4b5560]">
                  Daftar muatan kosong. Tambahkan barang atau upload Template_Perencanaan_Muatan.xlsx.
                </div>
              ) : (
                <div className="overflow-x-auto border-t border-[#cfd5dc]">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="text-[#4b5560] border-b border-[#cfd5dc]">
                        <th className="py-2 pr-2 font-semibold">SKU</th>
                        <th className="py-2 pr-2 font-semibold text-right">Qty</th>
                        <th className="py-2 pr-2 font-semibold text-right">Prio</th>
                        {isAdmin && <th className="py-2 font-semibold text-right">Hapus</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => (
                        <tr key={l.barang_id} className="border-b border-[#d5e7db] last:border-b-0">
                          <td className="py-2 pr-2 text-[#14191d]">
                            <span className="inline-flex items-center gap-1.5 font-mono-num font-medium">
                              <span
                                aria-hidden="true"
                                style={{ backgroundColor: l.warna_hex }}
                                className="w-2.5 h-2.5 rounded-sm border border-[#14191d]"
                              />
                              {l.sku}
                            </span>
                            <div className="text-[#4b5560]">{l.nama_barang}</div>
                          </td>
                          <td className="py-2 pr-2 font-mono-num text-right text-[#14191d]">
                            {l.qty_rencana}
                          </td>
                          <td className="py-2 pr-2 font-mono-num text-right text-[#4b5560]">
                            {l.prioritas_tujuan}
                          </td>
                          {isAdmin && (
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                onClick={() => removeLine(l.barang_id)}
                                className="min-h-[32px] px-2 rounded border border-[#991b1b] text-[#991b1b] text-xs"
                              >
                                Hapus
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <label htmlFor="plan-note" className="block text-xs text-[#4b5560] mb-1">
                  Catatan Rencana (opsional)
                </label>
                <input
                  id="plan-note"
                  value={planNote}
                  onChange={(e) => setPlanNote(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="Contoh: Pengiriman cabang Surabaya"
                  className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm disabled:bg-[#f2f8f4]"
                />
              </div>

              <div className="pt-3 border-t border-[#d5e7db] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <label
                    className={`min-h-[44px] px-3 rounded-md border font-medium flex items-center justify-center gap-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                      solverMode === "fast"
                        ? "bg-[#fff7ed] border-[#c2410c] text-[#9a3412]"
                        : "bg-white border-[#bdd6c5] text-[#334155] hover:bg-[#f2f8f4]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="solverMode"
                      checked={solverMode === "fast"}
                      onChange={() => setSolverMode("fast")}
                      className="sr-only"
                    />
                    Mode Cepat (2 detik)
                  </label>
                  <label
                    className={`min-h-[44px] px-3 rounded-md border font-medium flex items-center justify-center gap-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                      solverMode === "max"
                        ? "bg-[#fff7ed] border-[#c2410c] text-[#9a3412]"
                        : "bg-white border-[#bdd6c5] text-[#334155] hover:bg-[#f2f8f4]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="solverMode"
                      checked={solverMode === "max"}
                      onChange={() => setSolverMode("max")}
                      className="sr-only"
                    />
                    Mode Maksimal (18 detik)
                  </label>
                </div>

                {isAdmin ? (
                  <button
                    type="button"
                    disabled={optimizing || lines.length === 0}
                    onClick={() => void handleOptimize()}
                    className="w-full min-h-[46px] rounded-md bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    {optimizing
                      ? "Menghitung penataan 3D..."
                      : "Hitung & Optimasi Muatan"}
                  </button>
                ) : (
                  <p className="text-xs text-[#475569]">
                    Masuk sebagai Admin untuk menyimpan rencana dan menjalankan optimasi solver.
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Right Panel: 3D Viewer & Step Playback */}
          <div className="lg:col-span-7 space-y-4">
            <section className="surface-elevated overflow-hidden">
              <div className="container-hero-surface text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Visualisasi Kontainer 3D
                  </h2>
                  <p className="text-xs text-[#dcfce7]">{activeContainerDims.label}</p>
                </div>
                {activePlan && (
                  <div className="flex flex-wrap gap-3 text-xs font-mono-num">
                    <span className="px-2.5 py-1 rounded bg-[#0b2e1a]/70 border border-[#3f8f5e] text-white">
                      Vol: <strong className="text-[#fde68a]">{Number(activePlan.utilisasi_volume_pct).toFixed(2)}%</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded bg-[#0b2e1a]/70 border border-[#3f8f5e] text-white">
                      Berat: <strong>{Number(activePlan.utilisasi_berat_pct).toFixed(2)}%</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded bg-[#0b2e1a]/70 border border-[#3f8f5e] text-white">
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
                <div className="space-y-3 pt-3 border-t border-[#bdd6c5]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[#14532d] font-mono-num">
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
                        className="min-h-[40px] px-3 rounded-md border border-[#64748b] bg-white hover:bg-[#f2f8f4] text-xs font-medium text-[#0f172a] transition-colors"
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
                        className="min-h-[40px] px-4 rounded-md bg-[#14532d] hover:bg-[#0f3d22] text-white text-xs font-semibold transition-colors"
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
                        className="min-h-[40px] px-3 rounded-md border border-[#64748b] bg-white hover:bg-[#f2f8f4] text-xs font-medium text-[#0f172a] transition-colors"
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
                        className="min-h-[40px] px-3 rounded-md border border-[#64748b] bg-white hover:bg-[#f2f8f4] text-xs font-medium text-[#0f172a] transition-colors"
                      >
                        Tampilkan Semua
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
                <p className="text-xs text-[#475569]">
                  Arahkan kursor atau klik kotak setelah optimasi selesai untuk melihat
                  koordinat (X, Y, Z) dan instruksi penataan operator.
                </p>
              )}
              </div>
            </section>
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
        <div className="p-6 text-sm text-[#4b5560]">Memuat halaman perencanaan...</div>
      }
    >
      <PlanningContent />
    </Suspense>
  );
}

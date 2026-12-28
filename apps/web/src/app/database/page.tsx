"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { pickDistinctColor } from "@/lib/colors";
import type { MasterBarang, SessionUser } from "@/lib/types";

interface ItemFormState {
  sku: string;
  nama_barang: string;
  panjang_cm: string;
  lebar_cm: string;
  tinggi_cm: string;
  berat_kg: string;
  warna_hex: string;
  boleh_ditumpuk: boolean;
  boleh_rotasi: boolean;
  is_fragile: boolean;
  maks_beban_tumpuk_kg: string;
}

const EMPTY_FORM: ItemFormState = {
  sku: "",
  nama_barang: "",
  panjang_cm: "",
  lebar_cm: "",
  tinggi_cm: "",
  berat_kg: "",
  warna_hex: "#0F2D46",
  boleh_ditumpuk: true,
  boleh_rotasi: true,
  is_fragile: false,
  maks_beban_tumpuk_kg: "0",
};

export default function DatabasePage() {
  const [items, setItems] = useState<MasterBarang[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ItemFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importSkippedTotal, setImportSkippedTotal] = useState(0);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const isAdmin = user?.role === "ADMIN";

  const loadItems = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const url = q.trim()
        ? `/api/items?q=${encodeURIComponent(q.trim())}`
        : "/api/items";
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal memuat data barang.");
        setItems([]);
        return;
      }
      const nextItems = (data.items ?? []) as MasterBarang[];
      setItems(nextItems);
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const valid = new Set(nextItems.map((i) => i.id));
        const kept = new Set<string>();
        prev.forEach((id) => {
          if (valid.has(id)) kept.add(id);
        });
        return kept.size === prev.size ? prev : kept;
      });
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setUser(d.user ?? null))
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadItems(search);
    }, 180);
    return () => clearTimeout(timer);
  }, [search, loadItems]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  function openCreate() {
    setEditingId(null);
    const usedColors = new Set(items.map((x) => x.warna_hex.toUpperCase()));
    setForm({ ...EMPTY_FORM, warna_hex: pickDistinctColor(usedColors) });
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(item: MasterBarang) {
    setEditingId(item.id);
    setForm({
      sku: item.sku,
      nama_barang: item.nama_barang,
      panjang_cm: String(item.panjang_cm),
      lebar_cm: String(item.lebar_cm),
      tinggi_cm: String(item.tinggi_cm),
      berat_kg: String(item.berat_kg),
      warna_hex: item.warna_hex,
      boleh_ditumpuk: item.boleh_ditumpuk,
      boleh_rotasi: item.boleh_rotasi,
      is_fragile: item.is_fragile,
      maks_beban_tumpuk_kg: String(item.maks_beban_tumpuk_kg),
    });
    setFeedback(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = {
        ...form,
        panjang_cm: Number(form.panjang_cm),
        lebar_cm: Number(form.lebar_cm),
        tinggi_cm: Number(form.tinggi_cm),
        berat_kg: Number(form.berat_kg),
        maks_beban_tumpuk_kg: Number(form.maks_beban_tumpuk_kg || 0),
      };
      const endpoint = editingId ? `/api/items/${editingId}` : "/api/items";
      const res = await fetch(endpoint, {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan barang.");
        return;
      }
      setModalOpen(false);
      setFeedback(editingId ? `Barang ${form.sku} diperbarui.` : `Barang ${form.sku} ditambahkan.`);
      await loadItems(search);
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: MasterBarang) {
    if (!window.confirm(`Hapus barang ${item.sku} (${item.nama_barang})?`)) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal menghapus barang.");
        return;
      }
      setFeedback(`Barang ${item.sku} dihapus.`);
      await loadItems(search);
    } catch {
      setError("Koneksi ke server gagal.");
    }
  }

  const allSelected = items.length > 0 && items.every((i) => selectedIds.has(i.id));
  const someSelected = items.some((i) => selectedIds.has(i.id));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [someSelected, allSelected]);

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete(deleteAll: boolean) {
    const count = selectedIds.size;
    if (!deleteAll && count === 0) return;

    const confirmMsg = deleteAll
      ? "Hapus SEMUA barang di Master Database? (Barang yang masih dipakai dalam rencana muatan akan otomatis dilewati.)"
      : `Hapus ${count} barang terpilih dari Master Database? (Barang yang masih dipakai dalam rencana muatan akan otomatis dilewati.)`;
    if (!window.confirm(confirmMsg)) return;

    setBulkDeleting(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = deleteAll ? { all: true } : { ids: Array.from(selectedIds) };
      const res = await fetch("/api/items", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal menghapus barang.");
        return;
      }

      setSelectedIds(new Set());
      const skipped = Number(data.skipped) || 0;
      const skippedList = Array.isArray(data.skipped_skus) ? (data.skipped_skus as string[]) : [];
      const skipNote =
        skipped > 0
          ? ` ${skipped} barang dilewati karena masih dipakai dalam rencana muatan (${skippedList.slice(0, 5).join(", ")}${skippedList.length > 5 ? ", ..." : ""}).`
          : "";
      setFeedback(`Berhasil menghapus ${data.deleted} barang.${skipNote}`);
      await loadItems(search);
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleUploadExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    setFeedback(null);
    setImportErrors([]);
    setImportSkippedTotal(0);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/items/import", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      const rowErrors = Array.isArray(data.errors) ? (data.errors as string[]) : [];
      if (!res.ok) {
        setError(data.error || "Import Excel gagal.");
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
      setFeedback(
        `Berhasil mengimpor ${data.imported} barang${
          skippedCount > 0 ? ` (${skippedCount} baris dilewati, lihat detail di bawah)` : ""
        }.`
      );
      await loadItems(search);
    } catch {
      setError("Upload gagal. Periksa ukuran file maks 5 MB.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 bg-white border border-[#e0e0e0] p-5">
        <div>
          <h1 className="text-2xl font-normal text-[#161616] tracking-tight">
            Master Database Barang
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Kelola dimensi fisik, berat, warna 3D, serta aturan tumpuk dan rotasi setiap SKU.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/api/items/template"
            download="Template_Master_Barang.xlsx"
            className="min-h-[44px] px-4 border border-[#8d8d8d] bg-white hover:bg-[#f4f4f4] text-[#161616] text-sm font-medium flex items-center transition-colors"
          >
            Download Template Excel
          </a>

          {items.length > 0 && (
            <a
              href="/api/items/export"
              download
              className="min-h-[44px] px-4 border border-[#161616] bg-white hover:bg-[#161616] hover:text-white text-[#161616] text-sm font-medium flex items-center transition-colors"
            >
              Backup Excel
            </a>
          )}

          {isAdmin && (
            <>
              <label
                htmlFor="import-master-excel"
                className={`min-h-[44px] px-4 border border-[#161616] bg-white hover:bg-[#161616] hover:text-white text-[#161616] text-sm font-medium flex items-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#c2410c] focus-within:outline-offset-2 ${
                  uploading ? "opacity-60 pointer-events-none" : ""
                }`}
              >
                {uploading ? "Mengimpor..." : "Upload Excel Master"}
                <input
                  id="import-master-excel"
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleUploadExcel}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={openCreate}
                className="min-h-[44px] px-5 bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] text-white text-sm font-medium transition-colors"
              >
                Tambah Barang
              </button>
            </>
          )}
        </div>
      </div>

      {!isAdmin && (
        <div className="p-3.5 border border-[#8d8d8d] bg-[#f4f4f4] text-sm text-[#161616]">
          Mode baca saja. Masuk sebagai Admin untuk menambah, mengubah, atau mengimpor data
          master barang.
        </div>
      )}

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

      <div className="surface-panel overflow-hidden">
        <div className="p-4 border-b border-[#e0e0e0] bg-[#f4f4f4] flex flex-wrap items-center justify-between gap-3">
          <div className="w-full sm:w-80">
            <label htmlFor="search-sku" className="sr-only">
              Cari SKU atau nama barang
            </label>
            <input
              id="search-sku"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari SKU atau nama barang"
              className="w-full min-h-[44px] px-3.5 border-0 border-b border-[#8d8d8d] text-sm text-[#161616] bg-white focus:border-[#c2410c]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && selectedIds.size > 0 && (
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={() => void handleBulkDelete(false)}
                className="min-h-[40px] px-3.5 border border-[#a2191f] bg-[#fff1f1] hover:bg-[#a2191f] hover:text-white disabled:opacity-60 text-[#a2191f] text-xs font-semibold transition-colors"
              >
                {bulkDeleting ? "Menghapus..." : `Hapus Terpilih (${selectedIds.size})`}
              </button>
            )}
            {isAdmin && items.length > 0 && (
              <button
                type="button"
                disabled={bulkDeleting || loading}
                onClick={() => void handleBulkDelete(true)}
                className="min-h-[40px] px-3.5 border border-[#a2191f] bg-white hover:bg-[#fff1f1] disabled:opacity-60 text-[#a2191f] text-xs font-medium transition-colors"
              >
                Hapus Semua
              </button>
            )}
            <div className="text-xs font-medium text-[#161616] font-mono-num px-3 py-1.5 bg-white border border-[#e0e0e0]">
              {loading ? "Memuat..." : `${items.length} SKU ditampilkan`}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-sm text-[#525252]">Memuat katalog master barang...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-sm text-[#525252]">
            {search.trim()
              ? `Tidak ada barang yang cocok dengan pencarian "${search.trim()}".`
              : "Belum ada data master barang. Tambahkan manual atau upload Template_Master_Barang.xlsx."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#f4f4f4] text-[#525252] text-xs border-b border-[#161616]">
                  {isAdmin && (
                    <th className="py-1 px-2 w-12">
                      <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px]">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                          disabled={bulkDeleting || items.length === 0}
                          aria-label="Pilih semua barang yang ditampilkan"
                          className="w-4 h-4 accent-[#c2410c]"
                        />
                      </label>
                    </th>
                  )}
                  <th className="py-3 px-4 font-semibold">SKU</th>
                  <th className="py-3 px-4 font-semibold">Nama Barang</th>
                  <th className="py-3 px-4 font-semibold">Dimensi P x L x T (cm)</th>
                  <th className="py-3 px-4 font-semibold text-right">Volume (m3)</th>
                  <th className="py-3 px-4 font-semibold text-right">Berat (kg)</th>
                  <th className="py-3 px-4 font-semibold">Aturan Fisik</th>
                  {isAdmin && <th className="py-3 px-4 font-semibold text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const isSelected = selectedIds.has(item.id);
                  return (
                  <tr
                    key={item.id}
                    className={`border-b border-[#e0e0e0] last:border-b-0 transition-colors ${
                      isSelected ? "bg-[#fff7ed]" : "hover:bg-[#f4f4f4]"
                    }`}
                  >
                    {isAdmin && (
                      <td className="py-1 px-2">
                        <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px]">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={bulkDeleting}
                            onChange={() => toggleSelectOne(item.id)}
                            aria-label={`Pilih barang ${item.sku}`}
                            className="w-4 h-4 accent-[#c2410c]"
                          />
                        </label>
                      </td>
                    )}
                    <td className="py-3.5 px-4 font-mono-num font-semibold text-[#161616] whitespace-nowrap">
                      <span className="inline-flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: item.warna_hex }}
                          className="w-3.5 h-3.5 rounded-[2px] border border-[#161616]/60 shrink-0"
                        />
                        {item.sku}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#161616] font-medium">{item.nama_barang}</td>
                    <td className="py-3.5 px-4 font-mono-num text-[#525252] whitespace-nowrap">
                      {item.panjang_cm} x {item.lebar_cm} x {item.tinggi_cm}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-right text-[#525252]">
                      {Number(item.volume_m3).toFixed(4)}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-right font-medium text-[#161616]">
                      {Number(item.berat_kg).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`px-2 py-0.5 border font-medium ${
                            item.boleh_ditumpuk
                              ? "bg-[#defbe6] text-[#0e6027] border-[#0e6027]"
                              : "bg-[#fff7ed] text-[#9a3412] border-[#9a3412]"
                          }`}
                        >
                          {item.boleh_ditumpuk ? "Boleh tumpuk" : "Jangan tumpuk"}
                        </span>
                        <span className="px-2 py-0.5 border border-[#e0e0e0] bg-[#f4f4f4] text-[#161616] font-medium">
                          {item.boleh_rotasi ? "Rotasi 3D" : "Tetap"}
                        </span>
                        {item.is_fragile && (
                          <span className="px-2 py-0.5 border border-[#a2191f] bg-[#fff1f1] text-[#a2191f] font-semibold">
                            Rapuh
                          </span>
                        )}
                        {item.maks_beban_tumpuk_kg > 0 && (
                          <span className="px-2 py-0.5 border border-[#e0e0e0] bg-white text-[#525252] font-mono-num">
                            Maks {item.maks_beban_tumpuk_kg} kg
                          </span>
                        )}
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="min-h-[40px] px-3 border border-[#161616] bg-white text-[#161616] hover:bg-[#f4f4f4] text-xs font-medium transition-colors"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            className="min-h-[40px] px-3 border border-[#a2191f] bg-white text-[#a2191f] hover:bg-[#fff1f1] text-xs font-medium transition-colors"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="item-modal-title"
          className="fixed inset-0 z-50 bg-[#161616]/65 flex items-center justify-center p-4"
        >
          <div className="surface-elevated w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#e0e0e0]">
              <h2 id="item-modal-title" className="text-lg font-semibold text-[#161616]">
                {editingId ? "Ubah Barang" : "Tambah Barang Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] px-3.5 border border-[#8d8d8d] text-sm font-medium text-[#161616] hover:bg-[#f4f4f4] transition-colors"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="f-sku" className="block text-xs font-medium text-[#161616] mb-1">
                    SKU
                  </label>
                  <input
                    id="f-sku"
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="Contoh: BOX-01"
                    className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-color" className="block text-xs font-medium text-[#161616] mb-1">
                    Warna 3D (Hex)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="f-color"
                      type="color"
                      value={form.warna_hex}
                      onChange={(e) => setForm({ ...form, warna_hex: e.target.value })}
                      className="w-12 h-[44px] p-1 border border-[#8d8d8d] bg-white"
                    />
                    <input
                      type="text"
                      aria-label="Kode hex warna"
                      value={form.warna_hex}
                      onChange={(e) => setForm({ ...form, warna_hex: e.target.value })}
                      pattern="^#[0-9A-Fa-f]{6}$"
                      className="flex-1 min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="f-name" className="block text-xs font-medium text-[#161616] mb-1">
                  Nama Barang
                </label>
                <input
                  id="f-name"
                  required
                  value={form.nama_barang}
                  onChange={(e) => setForm({ ...form, nama_barang: e.target.value })}
                  placeholder="Nama deskriptif barang"
                  className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="f-l" className="block text-xs font-medium text-[#161616] mb-1">
                    Panjang (cm)
                  </label>
                  <input
                    id="f-l"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.panjang_cm}
                    onChange={(e) => setForm({ ...form, panjang_cm: e.target.value })}
                    className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-w" className="block text-xs font-medium text-[#161616] mb-1">
                    Lebar (cm)
                  </label>
                  <input
                    id="f-w"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.lebar_cm}
                    onChange={(e) => setForm({ ...form, lebar_cm: e.target.value })}
                    className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-h" className="block text-xs font-medium text-[#161616] mb-1">
                    Tinggi (cm)
                  </label>
                  <input
                    id="f-h"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.tinggi_cm}
                    onChange={(e) => setForm({ ...form, tinggi_cm: e.target.value })}
                    className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="f-weight" className="block text-xs font-medium text-[#161616] mb-1">
                    Berat Satuan (kg)
                  </label>
                  <input
                    id="f-weight"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.berat_kg}
                    onChange={(e) => setForm({ ...form, berat_kg: e.target.value })}
                    className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-maxload" className="block text-xs font-medium text-[#161616] mb-1">
                    Maks Beban Tumpuk (kg)
                  </label>
                  <input
                    id="f-maxload"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.maks_beban_tumpuk_kg}
                    onChange={(e) => setForm({ ...form, maks_beban_tumpuk_kg: e.target.value })}
                    className="w-full min-h-[44px] px-3 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-[#161616] min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={form.boleh_ditumpuk}
                    onChange={(e) => setForm({ ...form, boleh_ditumpuk: e.target.checked })}
                    className="w-4 h-4 accent-[#c2410c]"
                  />
                  Boleh Ditumpuk
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-[#161616] min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={form.boleh_rotasi}
                    onChange={(e) => setForm({ ...form, boleh_rotasi: e.target.checked })}
                    className="w-4 h-4 accent-[#c2410c]"
                  />
                  Boleh Rotasi 3D
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-[#161616] min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={form.is_fragile}
                    onChange={(e) => setForm({ ...form, is_fragile: e.target.checked })}
                    className="w-4 h-4 accent-[#c2410c]"
                  />
                  Rapuh (Fragile)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#e0e0e0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 border border-[#8d8d8d] text-sm font-medium text-[#161616] hover:bg-[#f4f4f4]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 bg-[#c2410c] hover:bg-[#9a3412] disabled:opacity-60 text-white text-sm font-medium"
                >
                  {saving ? "Menyimpan..." : "Simpan Barang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

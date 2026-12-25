"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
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
      setItems(data.items ?? []);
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

  async function handleUploadExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/items/import", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Import Excel gagal.");
        return;
      }
      setFeedback(
        `Berhasil mengimpor ${data.imported} barang${
          data.skipped > 0 ? ` (${data.skipped} baris dilewati)` : ""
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#cfd5dc] pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#14191d] tracking-tight">
            Master Database Barang
          </h1>
          <p className="text-sm text-[#4b5560] mt-1">
            Kelola dimensi fisik, berat, warna 3D, serta aturan tumpuk dan rotasi setiap SKU.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/items/template"
            download="Template_Master_Barang.xlsx"
            className="min-h-[44px] px-4 rounded border border-[#6b7785] bg-white hover:bg-[#f4f5f2] text-[#14191d] text-sm font-medium flex items-center"
          >
            Download Template Excel
          </a>

          {isAdmin && (
            <>
              <label
                htmlFor="import-master-excel"
                className={`min-h-[44px] px-4 rounded border border-[#0f2d46] bg-white hover:bg-[#f4f5f2] text-[#0f2d46] text-sm font-medium flex items-center ${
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
                className="min-h-[44px] px-4 rounded bg-[#c2410c] hover:bg-[#9a3412] text-white text-sm font-medium"
              >
                Tambah Barang
              </button>
            </>
          )}
        </div>
      </div>

      {!isAdmin && (
        <div className="p-3 rounded border border-[#6b7785] bg-white text-sm text-[#4b5560]">
          Mode baca saja. Masuk sebagai Admin untuk menambah, mengubah, atau mengimpor data
          master barang.
        </div>
      )}

      {error && (
        <div role="alert" className="p-3 rounded border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="p-3 rounded border border-[#166534] bg-[#ecfdf5] text-[#166534] text-sm">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-[#cfd5dc] rounded-md">
        <div className="p-4 border-b border-[#cfd5dc] flex flex-wrap items-center justify-between gap-3">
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
              className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm text-[#14191d] bg-white"
            />
          </div>
          <div className="text-xs text-[#4b5560] font-mono-num">
            {loading ? "Memuat..." : `${items.length} SKU ditampilkan`}
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-[#4b5560]">Memuat katalog master barang...</div>
        ) : items.length === 0 ? (
          <div className="p-6 text-sm text-[#4b5560]">
            {search.trim()
              ? `Tidak ada barang yang cocok dengan pencarian "${search.trim()}".`
              : "Belum ada data master barang. Tambahkan manual atau upload Template_Master_Barang.xlsx."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#f4f5f2] text-[#4b5560] text-xs border-b border-[#cfd5dc]">
                  <th className="py-2.5 px-4 font-semibold">SKU</th>
                  <th className="py-2.5 px-4 font-semibold">Nama Barang</th>
                  <th className="py-2.5 px-4 font-semibold">Dimensi P x L x T (cm)</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Volume (m3)</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Berat (kg)</th>
                  <th className="py-2.5 px-4 font-semibold">Aturan Fisik</th>
                  {isAdmin && <th className="py-2.5 px-4 font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-[#e5e9ee] last:border-b-0">
                    <td className="py-3 px-4 font-mono-num font-medium text-[#14191d] whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: item.warna_hex }}
                          className="w-3 h-3 rounded-sm border border-[#14191d] shrink-0"
                        />
                        {item.sku}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#14191d]">{item.nama_barang}</td>
                    <td className="py-3 px-4 font-mono-num text-[#14191d] whitespace-nowrap">
                      {item.panjang_cm} x {item.lebar_cm} x {item.tinggi_cm}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right text-[#4b5560]">
                      {Number(item.volume_m3).toFixed(4)}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right text-[#14191d]">
                      {Number(item.berat_kg).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4b5560]">
                      <div className="flex flex-wrap gap-1.5">
                        <span>{item.boleh_ditumpuk ? "Boleh tumpuk" : "Jangan tumpuk"}</span>
                        <span>| {item.boleh_rotasi ? "Rotasi 3D" : "Tetap"}</span>
                        {item.is_fragile && (
                          <span className="text-[#991b1b] font-semibold">| Rapuh</span>
                        )}
                        {item.maks_beban_tumpuk_kg > 0 && (
                          <span className="font-mono-num">
                            | Maks {item.maks_beban_tumpuk_kg} kg
                          </span>
                        )}
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="min-h-[36px] px-2.5 rounded border border-[#6b7785] text-[#14191d] hover:bg-[#f4f5f2] text-xs font-medium"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            className="min-h-[36px] px-2.5 rounded border border-[#991b1b] text-[#991b1b] hover:bg-[#fef2f2] text-xs font-medium"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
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
          className="fixed inset-0 z-50 bg-[#14191d]/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#6b7785] rounded-md w-full max-w-lg max-h-[90vh] overflow-y-auto p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#cfd5dc]">
              <h2 id="item-modal-title" className="text-lg font-semibold text-[#14191d]">
                {editingId ? "Ubah Barang" : "Tambah Barang Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] px-3 rounded border border-[#6b7785] text-sm text-[#14191d]"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="f-sku" className="block text-xs font-medium text-[#14191d] mb-1">
                    SKU
                  </label>
                  <input
                    id="f-sku"
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="Contoh: BOX-01"
                    className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-color" className="block text-xs font-medium text-[#14191d] mb-1">
                    Warna 3D (Hex)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="f-color"
                      type="color"
                      value={form.warna_hex}
                      onChange={(e) => setForm({ ...form, warna_hex: e.target.value })}
                      className="w-12 h-[44px] p-1 rounded border border-[#6b7785] bg-white"
                    />
                    <input
                      type="text"
                      aria-label="Kode hex warna"
                      value={form.warna_hex}
                      onChange={(e) => setForm({ ...form, warna_hex: e.target.value })}
                      pattern="^#[0-9A-Fa-f]{6}$"
                      className="flex-1 min-h-[44px] px-3 rounded border border-[#6b7785] text-sm font-mono-num"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="f-name" className="block text-xs font-medium text-[#14191d] mb-1">
                  Nama Barang
                </label>
                <input
                  id="f-name"
                  required
                  value={form.nama_barang}
                  onChange={(e) => setForm({ ...form, nama_barang: e.target.value })}
                  placeholder="Nama deskriptif barang"
                  className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="f-l" className="block text-xs font-medium text-[#14191d] mb-1">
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
                    className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-w" className="block text-xs font-medium text-[#14191d] mb-1">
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
                    className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-h" className="block text-xs font-medium text-[#14191d] mb-1">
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
                    className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="f-weight" className="block text-xs font-medium text-[#14191d] mb-1">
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
                    className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="f-maxload" className="block text-xs font-medium text-[#14191d] mb-1">
                    Maks Beban Tumpuk (kg)
                  </label>
                  <input
                    id="f-maxload"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.maks_beban_tumpuk_kg}
                    onChange={(e) => setForm({ ...form, maks_beban_tumpuk_kg: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-[#14191d] min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={form.boleh_ditumpuk}
                    onChange={(e) => setForm({ ...form, boleh_ditumpuk: e.target.checked })}
                    className="w-4 h-4"
                  />
                  Boleh Ditumpuk
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-[#14191d] min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={form.boleh_rotasi}
                    onChange={(e) => setForm({ ...form, boleh_rotasi: e.target.checked })}
                    className="w-4 h-4"
                  />
                  Boleh Rotasi 3D
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-[#14191d] min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={form.is_fragile}
                    onChange={(e) => setForm({ ...form, is_fragile: e.target.checked })}
                    className="w-4 h-4"
                  />
                  Rapuh (Fragile)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#cfd5dc]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded border border-[#6b7785] text-sm font-medium text-[#14191d]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-4 rounded bg-[#c2410c] hover:bg-[#9a3412] disabled:opacity-60 text-white text-sm font-medium"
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

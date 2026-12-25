"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeletePlanButton({
  id,
  nomorRencana,
}: {
  id: string;
  nomorRencana: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleDelete() {
    if (
      !window.confirm(
        `Hapus rencana ${nomorRencana}? Seluruh detail barang dan hasil penataan 3D pada rencana ini akan terhapus.`
      )
    ) {
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        window.alert(data.error || "Gagal menghapus rencana.");
        return;
      }
      router.refresh();
    } catch {
      window.alert("Koneksi ke server gagal saat menghapus rencana.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleDelete()}
      aria-label={`Hapus rencana ${nomorRencana}`}
      className="min-h-[36px] px-2.5 rounded-md border border-[#991b1b] bg-white text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-60 text-xs font-medium inline-flex items-center transition-colors"
    >
      {busy ? "..." : "Hapus"}
    </button>
  );
}

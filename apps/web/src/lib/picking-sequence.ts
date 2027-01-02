import type { PlacementRow } from "./types";

export const DEFAULT_ITEMS_PER_PALLET = 10;

export interface PalletPickItem {
  sku: string;
  namaBarang: string;
  warnaHex: string;
  qty: number;
  totalBeratKg: number;
  firstOrder: number;
  orderNumbers: number[];
  hasFragile: boolean;
  hasRotated: boolean;
  rotasiLabel: string;
  catatanLabel: string;
  zonaList: string[];
  sisiLabel: string;
  checkedCount: number;
}

export interface PalletPickGroup {
  palletNumber: number;
  startOrder: number;
  endOrder: number;
  orderRangeLabel: string;
  totalQty: number;
  totalBeratKg: number;
  zonaSummary: string;
  sisiLabel: string;
  checkedCount: number;
  items: PalletPickItem[];
  placements: PlacementRow[];
}

const SIDE_ORDER: Record<string, number> = {
  Kiri: 0,
  Tengah: 1,
  Kanan: 2,
};

function sortSides(items: PlacementRow[]): string {
  const uniqueSides = Array.from(
    new Set(items.map((i) => i.sisi_posisi?.trim()).filter((s): s is string => Boolean(s)))
  ).sort((a, b) => (SIDE_ORDER[a] ?? 99) - (SIDE_ORDER[b] ?? 99));
  return uniqueSides.length > 0 ? uniqueSides.join(", ") : "-";
}

function formatDim(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function summarizeOrientations(rows: PlacementRow[]): {
  hasRotated: boolean;
  rotasiLabel: string;
} {
  const groups = new Map<string, { rotated: boolean; l: number; w: number; h: number; count: number }>();
  for (const r of rows) {
    const l = Number(r.dimensi_l_cm) || 0;
    const w = Number(r.dimensi_w_cm) || 0;
    const h = Number(r.dimensi_h_cm) || 0;
    const key = `${r.is_diputar ? "1" : "0"}|${l}x${w}x${h}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      groups.set(key, { rotated: Boolean(r.is_diputar), l, w, h, count: 1 });
    }
  }

  const list = Array.from(groups.values());
  const hasRotated = list.some((g) => g.rotated);
  if (list.length === 1) {
    const g = list[0];
    const dims = `P${formatDim(g.l)} x L${formatDim(g.w)} x T${formatDim(g.h)} cm`;
    return {
      hasRotated,
      rotasiLabel: g.rotated ? `Diputar: ${dims}` : `Standar: ${dims}`,
    };
  }

  const parts = list.map((g) => {
    const tag = g.rotated ? "Diputar" : "Standar";
    return `${tag} ${formatDim(g.l)}x${formatDim(g.w)}x${formatDim(g.h)} cm (${g.count}x)`;
  });
  return {
    hasRotated,
    rotasiLabel: parts.join("; "),
  };
}

function uniqueZones(items: PlacementRow[]): string[] {
  return Array.from(
    new Set(items.map((i) => i.zona_kedalaman?.trim() || "Umum"))
  );
}

/**
 * Splits placements into fixed-size pallets (default 10 units per pallet) following
 * exact loading order (`urutan_muat` ascending: inner wall toward rear door).
 * Within each pallet, identical SKUs are aggregated into summary picking lines.
 */
export function buildPalletPickingGuide(
  placements: PlacementRow[],
  itemsPerPallet: number = DEFAULT_ITEMS_PER_PALLET
): PalletPickGroup[] {
  if (placements.length === 0) return [];

  const capacity = Math.max(1, Math.floor(itemsPerPallet));
  const sorted = [...placements].sort((a, b) => a.urutan_muat - b.urutan_muat);
  const pallets: PalletPickGroup[] = [];

  for (let i = 0; i < sorted.length; i += capacity) {
    const chunk = sorted.slice(i, i + capacity);
    const first = chunk[0];
    const last = chunk[chunk.length - 1];

    const itemMap = new Map<string, PlacementRow[]>();
    for (const p of chunk) {
      const list = itemMap.get(p.sku) ?? [];
      list.push(p);
      itemMap.set(p.sku, list);
    }

    const items: PalletPickItem[] = Array.from(itemMap.values()).map((rows) => {
      const head = rows[0];
      const totalBeratKg =
        Math.round(rows.reduce((sum, r) => sum + (Number(r.berat_kg) || 0), 0) * 100) / 100;
      const hasFragile = rows.some((r) => r.is_fragile);
      const { hasRotated, rotasiLabel } = summarizeOrientations(rows);
      const catatanLabel = hasFragile ? `RAPUH | ${rotasiLabel}` : rotasiLabel;
      return {
        sku: head.sku,
        namaBarang: head.nama_barang,
        warnaHex: head.warna_hex,
        qty: rows.length,
        totalBeratKg,
        firstOrder: head.urutan_muat,
        orderNumbers: rows.map((r) => r.urutan_muat),
        hasFragile,
        hasRotated,
        rotasiLabel,
        catatanLabel,
        zonaList: uniqueZones(rows),
        sisiLabel: sortSides(rows),
        checkedCount: rows.filter((r) => r.sudah_dimuat_lapangan).length,
      };
    });

    const totalBeratKg =
      Math.round(chunk.reduce((sum, r) => sum + (Number(r.berat_kg) || 0), 0) * 100) / 100;

    pallets.push({
      palletNumber: pallets.length + 1,
      startOrder: first.urutan_muat,
      endOrder: last.urutan_muat,
      orderRangeLabel:
        first.urutan_muat === last.urutan_muat
          ? `#${first.urutan_muat}`
          : `#${first.urutan_muat}-#${last.urutan_muat}`,
      totalQty: chunk.length,
      totalBeratKg,
      zonaSummary: uniqueZones(chunk).join(" -> "),
      sisiLabel: sortSides(chunk),
      checkedCount: chunk.filter((r) => r.sudah_dimuat_lapangan).length,
      items,
      placements: chunk,
    });
  }

  return pallets;
}

import type { PlacementRow } from "./types";

export interface PickingBatch {
  pickOrder: number;
  sku: string;
  namaBarang: string;
  warnaHex: string;
  zonaKedalaman: string;
  sisiLabel: string;
  startOrder: number;
  endOrder: number;
  orderRangeLabel: string;
  qty: number;
  totalBeratKg: number;
  hasFragile: boolean;
  hasRotated: boolean;
  xRangeLabel: string;
  zRangeLabel: string;
  checkedCount: number;
  placements: PlacementRow[];
}

const SIDE_ORDER: Record<string, number> = {
  Kiri: 0,
  Tengah: 1,
  Kanan: 2,
};

function formatRange(minVal: number, maxVal: number, unit: string): string {
  const a = Math.round(minVal);
  const b = Math.round(maxVal);
  return a === b ? `${a} ${unit}` : `${a}-${b} ${unit}`;
}

/**
 * Groups placements into sequential picking batches following exact loading order
 * (inner wall X=0 toward rear doors X=L, bottom Z=0 to top).
 * A new batch starts whenever SKU or depth zone changes so warehouse staff pick
 * and stage cargo in the order it enters the container.
 */
export function buildPickingSequence(placements: PlacementRow[]): PickingBatch[] {
  if (placements.length === 0) return [];

  const sorted = [...placements].sort((a, b) => a.urutan_muat - b.urutan_muat);
  const runs: PlacementRow[][] = [];

  for (const p of sorted) {
    const zone = p.zona_kedalaman?.trim() || "Umum";
    const prevRun = runs[runs.length - 1];
    const prevItem = prevRun?.[prevRun.length - 1];
    const prevZone = prevItem?.zona_kedalaman?.trim() || "Umum";

    if (prevRun && prevItem && prevItem.sku === p.sku && prevZone === zone) {
      prevRun.push(p);
    } else {
      runs.push([p]);
    }
  }

  return runs.map((items, idx) => {
    const first = items[0];
    const last = items[items.length - 1];
    const zone = first.zona_kedalaman?.trim() || "Umum";

    const uniqueSides = Array.from(
      new Set(items.map((i) => i.sisi_posisi?.trim()).filter((s): s is string => Boolean(s)))
    ).sort((a, b) => (SIDE_ORDER[a] ?? 99) - (SIDE_ORDER[b] ?? 99));

    const minX = Math.min(...items.map((i) => Number(i.posisi_x_cm) || 0));
    const maxX = Math.max(...items.map((i) => (Number(i.posisi_x_cm) || 0) + (Number(i.dimensi_l_cm) || 0)));
    const minZ = Math.min(...items.map((i) => Number(i.posisi_z_cm) || 0));
    const maxZ = Math.max(...items.map((i) => Number(i.posisi_z_cm) || 0));

    const totalBeratKg =
      Math.round(items.reduce((sum, i) => sum + (Number(i.berat_kg) || 0), 0) * 100) / 100;

    return {
      pickOrder: idx + 1,
      sku: first.sku,
      namaBarang: first.nama_barang,
      warnaHex: first.warna_hex,
      zonaKedalaman: zone,
      sisiLabel: uniqueSides.length > 0 ? uniqueSides.join(", ") : "-",
      startOrder: first.urutan_muat,
      endOrder: last.urutan_muat,
      orderRangeLabel:
        first.urutan_muat === last.urutan_muat
          ? `#${first.urutan_muat}`
          : `#${first.urutan_muat}-#${last.urutan_muat}`,
      qty: items.length,
      totalBeratKg,
      hasFragile: items.some((i) => i.is_fragile),
      hasRotated: items.some((i) => i.is_diputar),
      xRangeLabel: `X ${formatRange(minX, maxX, "cm")}`,
      zRangeLabel: `Z ${formatRange(minZ, maxZ, "cm")}`,
      checkedCount: items.filter((i) => i.sudah_dimuat_lapangan).length,
      placements: items,
    };
  });
}

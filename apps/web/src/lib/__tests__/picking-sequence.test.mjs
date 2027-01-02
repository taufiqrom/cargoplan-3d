import assert from "node:assert/strict";
import test from "node:test";
import { buildPickingSequence } from "../picking-sequence.ts";

function makePlacement(overrides) {
  return {
    id: `p-${overrides.urutan_muat}`,
    rencana_id: "r-1",
    barang_id: `b-${overrides.sku}`,
    urutan_muat: 1,
    sku: "SKU-A",
    nama_barang: "Barang A",
    warna_hex: "#C2410C",
    is_fragile: false,
    berat_kg: 10,
    posisi_x_cm: 0,
    posisi_y_cm: 0,
    posisi_z_cm: 0,
    dimensi_l_cm: 50,
    dimensi_w_cm: 40,
    dimensi_h_cm: 30,
    is_diputar: false,
    zona_kedalaman: "Depan (Dinding Dalam)",
    sisi_posisi: "Kiri",
    instruksi_operator: "Taruh",
    sudah_dimuat_lapangan: false,
    ...overrides,
  };
}

test("empty placements returns empty array", () => {
  assert.deepEqual(buildPickingSequence([]), []);
});

test("groups consecutive same SKU and zone, splits on SKU or zone change, sorts by urutan_muat", () => {
  const input = [
    makePlacement({ urutan_muat: 5, sku: "SKU-A", zona_kedalaman: "Belakang (Dekat Pintu)", sisi_posisi: "Kanan", posisi_x_cm: 400, berat_kg: 10 }),
    makePlacement({ urutan_muat: 2, sku: "SKU-A", zona_kedalaman: "Depan (Dinding Dalam)", sisi_posisi: "Kanan", posisi_x_cm: 50, berat_kg: 10, sudah_dimuat_lapangan: true }),
    makePlacement({ urutan_muat: 1, sku: "SKU-A", zona_kedalaman: "Depan (Dinding Dalam)", sisi_posisi: "Kiri", posisi_x_cm: 0, berat_kg: 10, sudah_dimuat_lapangan: true }),
    makePlacement({ urutan_muat: 3, sku: "SKU-B", nama_barang: "Barang B", zona_kedalaman: "Depan (Dinding Dalam)", sisi_posisi: "Tengah", posisi_x_cm: 100, posisi_z_cm: 30, berat_kg: 5.25, is_fragile: true, is_diputar: true }),
    makePlacement({ urutan_muat: 4, sku: "SKU-A", zona_kedalaman: "Tengah", sisi_posisi: "Kiri", posisi_x_cm: 220, berat_kg: 10 }),
  ];

  const batches = buildPickingSequence(input);
  assert.equal(batches.length, 4);

  assert.equal(batches[0].pickOrder, 1);
  assert.equal(batches[0].sku, "SKU-A");
  assert.equal(batches[0].qty, 2);
  assert.equal(batches[0].orderRangeLabel, "#1-#2");
  assert.equal(batches[0].sisiLabel, "Kiri, Kanan");
  assert.equal(batches[0].xRangeLabel, "X 0-100 cm");
  assert.equal(batches[0].totalBeratKg, 20);
  assert.equal(batches[0].checkedCount, 2);

  assert.equal(batches[1].pickOrder, 2);
  assert.equal(batches[1].sku, "SKU-B");
  assert.equal(batches[1].qty, 1);
  assert.equal(batches[1].orderRangeLabel, "#3");
  assert.equal(batches[1].hasFragile, true);
  assert.equal(batches[1].hasRotated, true);
  assert.equal(batches[1].zRangeLabel, "Z 30 cm");

  assert.equal(batches[2].pickOrder, 3);
  assert.equal(batches[2].sku, "SKU-A");
  assert.equal(batches[2].zonaKedalaman, "Tengah");

  assert.equal(batches[3].pickOrder, 4);
  assert.equal(batches[3].sku, "SKU-A");
  assert.equal(batches[3].zonaKedalaman, "Belakang (Dekat Pintu)");
});

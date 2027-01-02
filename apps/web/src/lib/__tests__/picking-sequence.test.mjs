import assert from "node:assert/strict";
import test from "node:test";
import { buildPalletPickingGuide } from "../picking-sequence.ts";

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

test("empty placements returns empty pallet guide", () => {
  assert.deepEqual(buildPalletPickingGuide([]), []);
});

test("packs 10 items per pallet in exact urutan_muat order and aggregates SKU qty per pallet", () => {
  const input = [];
  // Palet 1: 3 x AS UNV SKT + 7 x AS FIT KMB (inserted intentionally out of order)
  for (let i = 1; i <= 3; i++) {
    input.push(
      makePlacement({
        urutan_muat: i,
        sku: "AS UNV SKT",
        nama_barang: "AS UNV SKT",
        berat_kg: 2,
        sudah_dimuat_lapangan: true,
      })
    );
  }
  for (let i = 4; i <= 10; i++) {
    input.push(
      makePlacement({
        urutan_muat: i,
        sku: "AS FIT KMB",
        nama_barang: "AS FIT KMB",
        berat_kg: 3,
        sisi_posisi: i % 2 === 0 ? "Kanan" : "Kiri",
        is_diputar: i >= 8,
        dimensi_l_cm: i >= 8 ? 40 : 50,
        dimensi_w_cm: i >= 8 ? 50 : 40,
        dimensi_h_cm: 30,
      })
    );
  }
  // Palet 2: 10 x AS JR 420
  for (let i = 11; i <= 20; i++) {
    input.push(
      makePlacement({
        urutan_muat: i,
        sku: "AS JR 420",
        nama_barang: "AS JR 420",
        berat_kg: 4,
        zona_kedalaman: "Tengah",
        is_fragile: true,
      })
    );
  }
  // Palet 3 (partial): 2 x AS JR 420
  for (let i = 21; i <= 22; i++) {
    input.push(
      makePlacement({
        urutan_muat: i,
        sku: "AS JR 420",
        nama_barang: "AS JR 420",
        berat_kg: 4,
        zona_kedalaman: "Belakang (Dekat Pintu)",
      })
    );
  }

  // Shuffle order to verify sorting by urutan_muat
  input.reverse();

  const pallets = buildPalletPickingGuide(input, 10);
  assert.equal(pallets.length, 3);

  assert.equal(pallets[0].palletNumber, 1);
  assert.equal(pallets[0].orderRangeLabel, "#1-#10");
  assert.equal(pallets[0].totalQty, 10);
  assert.equal(pallets[0].totalBeratKg, 27); // 3*2 + 7*3
  assert.equal(pallets[0].checkedCount, 3);
  assert.equal(pallets[0].items.length, 2);
  assert.equal(pallets[0].items[0].sku, "AS UNV SKT");
  assert.equal(pallets[0].items[0].qty, 3);
  assert.equal(pallets[0].items[0].hasRotated, false);
  assert.equal(pallets[0].items[0].catatanLabel, "Standar: P50 x L40 x T30 cm");
  assert.equal(pallets[0].items[1].sku, "AS FIT KMB");
  assert.equal(pallets[0].items[1].qty, 7);
  assert.equal(pallets[0].items[1].hasRotated, true);
  assert.equal(
    pallets[0].items[1].catatanLabel,
    "Standar 50x40x30 cm (4x); Diputar 40x50x30 cm (3x)"
  );
  assert.equal(pallets[0].items[1].sisiLabel, "Kiri, Kanan");

  assert.equal(pallets[1].palletNumber, 2);
  assert.equal(pallets[1].orderRangeLabel, "#11-#20");
  assert.equal(pallets[1].totalQty, 10);
  assert.equal(pallets[1].items.length, 1);
  assert.equal(pallets[1].items[0].sku, "AS JR 420");
  assert.equal(pallets[1].items[0].qty, 10);
  assert.equal(pallets[1].items[0].hasFragile, true);
  assert.equal(pallets[1].items[0].catatanLabel, "RAPUH | Standar: P50 x L40 x T30 cm");

  assert.equal(pallets[2].palletNumber, 3);
  assert.equal(pallets[2].orderRangeLabel, "#21-#22");
  assert.equal(pallets[2].totalQty, 2);
  assert.equal(pallets[2].items[0].qty, 2);
});

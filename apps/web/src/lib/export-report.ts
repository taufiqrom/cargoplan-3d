import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  buildPalletPickingGuide,
  DEFAULT_ITEMS_PER_PALLET,
} from "./picking-sequence";
import { renderContainerSnapshots } from "./render-container-snapshot";
import type { DetailRencanaMuatan, PlacementRow, RencanaMuatan } from "./types";

function safeCell(value: unknown): string | number | boolean {
  if (typeof value === "number" || typeof value === "boolean") return value;
  const raw = value == null ? "" : String(value);
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}

function normalizeHex(hex: string | null | undefined): string {
  return hex && /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.toUpperCase() : "#0F2D46";
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function contrastTextHex(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.55 ? "FF14191D" : "FFFFFFFF";
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F2D46" },
  };
  row.alignment = { vertical: "middle" };
}

function paintColorCell(cell: ExcelJS.Cell, rawHex: string) {
  const hex = normalizeHex(rawHex);
  const argb = `FF${hex.slice(1)}`;
  cell.value = hex;
  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb },
  };
  cell.font = {
    bold: true,
    color: { argb: contrastTextHex(hex) },
  };
  cell.alignment = { horizontal: "center", vertical: "middle" };
}

function triggerBlobDownload(buffer: ArrayBuffer, fileName: string, mimeType: string) {
  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportPlanToExcel(
  plan: RencanaMuatan,
  details: DetailRencanaMuatan[],
  placements: PlacementRow[]
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "CargoPlan 3D";
  wb.created = new Date();

  // 1. Ringkasan
  const wsSummary = wb.addWorksheet("Ringkasan");
  wsSummary.columns = [
    { header: "Parameter", key: "param", width: 28 },
    { header: "Nilai", key: "val", width: 32 },
  ];
  styleHeaderRow(wsSummary.getRow(1));
  const summaryData: Array<[string, string | number]> = [
    ["Nomor Rencana", plan.nomor_rencana],
    ["Tanggal Rencana", plan.tanggal_rencana],
    ["Tujuan / Catatan", plan.catatan?.trim() || "-"],
    ["Kontainer", plan.nama_kontainer],
    [
      "Dimensi Kontainer (cm)",
      `${plan.kontainer_panjang_cm} x ${plan.kontainer_lebar_cm} x ${plan.kontainer_tinggi_cm}`,
    ],
    ["Maks Berat (kg)", Number(plan.kontainer_maks_berat_kg)],
    ["Status", plan.status],
    ["Utilisasi Volume (%)", Number(plan.utilisasi_volume_pct)],
    ["Utilisasi Berat (%)", Number(plan.utilisasi_berat_pct)],
    ["Volume Termuat (m3)", Number(plan.total_volume_termuat_m3)],
    ["Berat Termuat (kg)", Number(plan.total_berat_termuat_kg)],
    ["Unit Termuat", plan.total_unit_termuat],
    ["Unit Tidak Muat", plan.total_unit_tidak_muat],
    ["Waktu Kalkulasi (ms)", plan.waktu_kalkulasi_ms],
  ];
  for (const [param, val] of summaryData) {
    wsSummary.addRow({ param: safeCell(param), val: safeCell(val) });
  }

  // 2. Rekap_Masuk
  const wsLoaded = wb.addWorksheet("Rekap_Masuk");
  wsLoaded.columns = [
    { header: "Warna", key: "warna", width: 14 },
    { header: "SKU", key: "sku", width: 22 },
    { header: "Nama_Barang", key: "nama", width: 30 },
    { header: "Qty_Rencana", key: "qty_rencana", width: 13 },
    { header: "Qty_Termuat", key: "qty_termuat", width: 13 },
    { header: "Berat_Satuan_kg", key: "berat", width: 16 },
    { header: "Total_Berat_Termuat_kg", key: "total_berat", width: 22 },
  ];
  styleHeaderRow(wsLoaded.getRow(1));
  const loadedItems = details.filter((d) => d.qty_termuat > 0);
  if (loadedItems.length === 0) {
    wsLoaded.addRow({ nama: "Tidak ada barang termuat" });
  } else {
    for (const d of loadedItems) {
      const row = wsLoaded.addRow({
        warna: normalizeHex(d.warna_hex),
        sku: safeCell(d.sku),
        nama: safeCell(d.nama_barang),
        qty_rencana: d.qty_rencana,
        qty_termuat: d.qty_termuat,
        berat: d.berat_kg,
        total_berat: Number((d.berat_kg * d.qty_termuat).toFixed(2)),
      });
      paintColorCell(row.getCell("warna"), d.warna_hex);
    }
  }

  // 3. Barang_Tidak_Muat
  const wsUnplaced = wb.addWorksheet("Barang_Tidak_Muat");
  wsUnplaced.columns = [
    { header: "SKU", key: "sku", width: 22 },
    { header: "Nama_Barang", key: "nama", width: 30 },
    { header: "Qty_Tidak_Muat", key: "qty", width: 16 },
    { header: "Alasan", key: "alasan", width: 48 },
  ];
  styleHeaderRow(wsUnplaced.getRow(1));
  const unplacedItems = details.filter((d) => d.qty_tidak_muat > 0);
  if (unplacedItems.length === 0) {
    wsUnplaced.addRow({ nama: "Semua barang termuat" });
  } else {
    for (const d of unplacedItems) {
      wsUnplaced.addRow({
        sku: safeCell(d.sku),
        nama: safeCell(d.nama_barang),
        qty: d.qty_tidak_muat,
        alasan: safeCell(d.catatan || "Ruang atau aturan tumpuk tidak mencukupi"),
      });
    }
  }

  // 4. Panduan_Picking (resume picking per palet, asumsi 1 palet = 10 barang)
  const pallets = buildPalletPickingGuide(placements, DEFAULT_ITEMS_PER_PALLET);
  const wsPicking = wb.addWorksheet("Panduan_Picking");
  wsPicking.columns = [
    { header: "Palet", key: "palet", width: 12 },
    { header: "Urutan_Muat", key: "urutan", width: 14 },
    { header: "Warna_Produk", key: "warna", width: 15 },
    { header: "SKU", key: "sku", width: 20 },
    { header: "Nama_Barang", key: "nama", width: 30 },
    { header: "QTY", key: "qty", width: 10 },
    { header: "Berat_kg", key: "berat", width: 12 },
    { header: "Zona_Tujuan", key: "zona", width: 26 },
    { header: "Sisi", key: "sisi", width: 18 },
    { header: "Catatan_Rotasi", key: "ket", width: 42 },
  ];
  styleHeaderRow(wsPicking.getRow(1));
  if (pallets.length === 0) {
    wsPicking.addRow({ nama: "Belum ada hasil penataan" });
  } else {
    for (const pallet of pallets) {
      pallet.items.forEach((item, idx) => {
        const row = wsPicking.addRow({
          palet: idx === 0 ? `Palet ${pallet.palletNumber}` : "",
          urutan: idx === 0 ? safeCell(pallet.orderRangeLabel) : "",
          warna: normalizeHex(item.warnaHex),
          sku: safeCell(item.sku),
          nama: safeCell(item.namaBarang),
          qty: item.qty,
          berat: item.totalBeratKg,
          zona: safeCell(item.zonaList.join(" -> ")),
          sisi: safeCell(item.sisiLabel),
          ket: safeCell(item.catatanLabel),
        });
        paintColorCell(row.getCell("warna"), item.warnaHex);
      });
    }
  }

  // 5. Panduan_Penataan (kolom Status diganti Warna_Produk dengan cell fill asli)
  const wsGuide = wb.addWorksheet("Panduan_Penataan");
  wsGuide.columns = [
    { header: "Langkah", key: "langkah", width: 10 },
    { header: "Warna_Produk", key: "warna", width: 15 },
    { header: "SKU", key: "sku", width: 20 },
    { header: "Nama_Barang", key: "nama", width: 28 },
    { header: "X_cm", key: "x", width: 9 },
    { header: "Y_cm", key: "y", width: 9 },
    { header: "Z_cm", key: "z", width: 9 },
    { header: "P_cm", key: "l", width: 9 },
    { header: "L_cm", key: "w", width: 9 },
    { header: "T_cm", key: "h", width: 9 },
    { header: "Rotasi_3D", key: "rotasi", width: 11 },
    { header: "Zona_Kedalaman", key: "zona", width: 24 },
    { header: "Sisi", key: "sisi", width: 11 },
    { header: "Instruksi_Operator", key: "instruksi", width: 52 },
  ];
  styleHeaderRow(wsGuide.getRow(1));

  if (placements.length === 0) {
    wsGuide.addRow({ nama: "Belum ada hasil penataan" });
  } else {
    for (const p of placements) {
      const row = wsGuide.addRow({
        langkah: p.urutan_muat,
        warna: normalizeHex(p.warna_hex),
        sku: safeCell(p.sku),
        nama: safeCell(p.nama_barang),
        x: p.posisi_x_cm,
        y: p.posisi_y_cm,
        z: p.posisi_z_cm,
        l: p.dimensi_l_cm,
        w: p.dimensi_w_cm,
        h: p.dimensi_h_cm,
        rotasi: p.is_diputar ? "YA" : "TIDAK",
        zona: safeCell(p.zona_kedalaman ?? ""),
        sisi: safeCell(p.sisi_posisi ?? ""),
        instruksi: safeCell(p.instruksi_operator ?? ""),
      });
      paintColorCell(row.getCell("warna"), p.warna_hex);
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const fileSafe = plan.nomor_rencana.replace(/[^A-Za-z0-9_-]/g, "_");
  triggerBlobDownload(
    buffer,
    `Laporan_${fileSafe}.xlsx`,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}

export interface PdfIncludeOptions {
  picking: boolean;
  step: boolean;
  group: boolean;
}

const DEFAULT_PDF_SECTIONS: PdfIncludeOptions = {
  picking: true,
  step: false,
  group: false,
};

function drawSwatchCell(
  doc: jsPDF,
  data: {
    section: string;
    column: { index: number };
    row: { index: number };
    cell: { x: number; y: number; width: number; height: number };
  },
  colIndex: number,
  swatches: Array<string | null>
) {
  if (data.section !== "body" || data.column.index !== colIndex) return;
  const hex = swatches[data.row.index];
  if (!hex) return;
  const [r, g, b] = hexToRgb(hex);
  const padX = 2.2;
  const padY = 1.6;
  const sw = Math.max(data.cell.width - padX * 2, 4);
  const sh = Math.max(data.cell.height - padY * 2, 3);
  doc.setFillColor(r, g, b);
  doc.setDrawColor(20, 25, 29);
  doc.rect(data.cell.x + padX, data.cell.y + padY, sw, sh, "FD");
}

export function exportPlanToPdf(
  plan: RencanaMuatan,
  details: DetailRencanaMuatan[],
  placements: PlacementRow[],
  sections: PdfIncludeOptions = DEFAULT_PDF_SECTIONS
): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth(); // 297 mm

  doc.setFontSize(14);
  doc.setTextColor(15, 45, 70);
  doc.text(`CargoPlan 3D: Laporan & Panduan Penataan (${plan.nomor_rencana})`, 14, 14);

  doc.setFontSize(9);
  doc.setTextColor(75, 85, 96);
  doc.text(
    `Kontainer: ${plan.nama_kontainer} (${plan.kontainer_panjang_cm} x ${plan.kontainer_lebar_cm} x ${plan.kontainer_tinggi_cm} cm) | Tanggal: ${plan.tanggal_rencana} | Status: ${plan.status}`,
    14,
    20
  );

  const planNote = plan.catatan?.trim();
  let summaryStartY = 24;
  if (planNote) {
    doc.setFontSize(9);
    doc.setTextColor(22, 22, 22);
    doc.text(`Tujuan / Catatan: ${planNote.slice(0, 140)}`, 14, 25);
    summaryStartY = 29;
  }

  autoTable(doc, {
    startY: summaryStartY,
    head: [
      [
        "Utilisasi Vol",
        "Utilisasi Berat",
        "Volume Termuat",
        "Berat Termuat",
        "Termuat",
        "Tidak Muat",
        "Waktu Solver",
      ],
    ],
    body: [
      [
        `${Number(plan.utilisasi_volume_pct).toFixed(2)}%`,
        `${Number(plan.utilisasi_berat_pct).toFixed(2)}%`,
        `${Number(plan.total_volume_termuat_m3).toFixed(3)} m3`,
        `${Number(plan.total_berat_termuat_kg).toFixed(1)} kg`,
        `${plan.total_unit_termuat} unit`,
        `${plan.total_unit_tidak_muat} unit`,
        `${plan.waktu_kalkulasi_ms} ms`,
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [15, 45, 70] },
    styles: { fontSize: 8.5 },
  });

  let nextY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 42;

  // Render 3D Container snapshots + product color legend on page 1
  if (placements.length > 0) {
    const snapshots = renderContainerSnapshots(plan, placements);
    if (snapshots) {
      doc.setFontSize(10);
      doc.setTextColor(15, 45, 70);
      doc.text("Visualisasi Kontainer & Isi (Garis oranye = pintu belakang)", 14, nextY + 8);

      const imgTopY = nextY + 11;
      const leftImgW = 160;
      const leftImgH = 77;
      const rightX = 14 + leftImgW + 7;
      const rightImgW = pageW - rightX - 14; // ~102 mm
      const rightImgH = 34;

      doc.setDrawColor(107, 119, 133);
      doc.addImage(snapshots.isoDataUrl, "PNG", 14, imgTopY, leftImgW, leftImgH);
      doc.rect(14, imgTopY, leftImgW, leftImgH);
      doc.setFontSize(8);
      doc.setTextColor(75, 85, 96);
      doc.text("Tampak Isometrik 3D", 14, imgTopY + leftImgH + 4);

      doc.addImage(snapshots.topDataUrl, "PNG", rightX, imgTopY, rightImgW, rightImgH);
      doc.rect(rightX, imgTopY, rightImgW, rightImgH);
      doc.text("Tampak Atas (Denah Lantai)", rightX, imgTopY + rightImgH + 4);

      // Compact color legend under top-down view
      const legendItems = details.filter((d) => d.qty_termuat > 0);
      let legY = imgTopY + rightImgH + 11;
      doc.setFontSize(8.5);
      doc.setTextColor(15, 45, 70);
      doc.text("Legenda Warna Produk:", rightX, legY);
      legY += 3;
      const maxLegendRows = Math.min(legendItems.length, 8);
      for (let i = 0; i < maxLegendRows; i++) {
        const item = legendItems[i];
        const [r, g, b] = hexToRgb(item.warna_hex);
        doc.setFillColor(r, g, b);
        doc.setDrawColor(20, 25, 29);
        doc.rect(rightX, legY, 5, 3.6, "FD");
        doc.setFontSize(7.5);
        doc.setTextColor(20, 25, 29);
        doc.text(
          `${item.nama_barang.slice(0, 32)} (${item.qty_termuat} unit)`,
          rightX + 7,
          legY + 2.8
        );
        legY += 5;
      }

      nextY = imgTopY + leftImgH + 10;
    }
  }

  const unplaced = details.filter((d) => d.qty_tidak_muat > 0);
  if (unplaced.length > 0) {
    if (nextY > 155) {
      doc.addPage();
      nextY = 14;
    }
    doc.setFontSize(10);
    doc.setTextColor(153, 27, 27);
    doc.text("Barang Tidak Muat", 14, nextY + 6);
    autoTable(doc, {
      startY: nextY + 9,
      head: [["SKU", "Nama Barang", "Qty Tidak Muat", "Alasan"]],
      body: unplaced.map((u) => [
        u.sku,
        u.nama_barang,
        String(u.qty_tidak_muat),
        u.catatan || "Ruang atau aturan tumpuk tidak mencukupi",
      ]),
      theme: "grid",
      headStyles: { fillColor: [153, 27, 27] },
      styles: { fontSize: 8 },
    });
    nextY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
      nextY + 24;
  }

  const ensureSectionSpace = (minRemainingHeight: number) => {
    if (nextY > 210 - minRemainingHeight) {
      doc.addPage();
      nextY = 10;
    }
  };

  // 1. Panduan Picking (Per Palet, 10 barang/palet)
  if (sections.picking) {
    ensureSectionSpace(80);
    const pallets = buildPalletPickingGuide(placements, DEFAULT_ITEMS_PER_PALLET);
    doc.setFontSize(10);
    doc.setTextColor(15, 45, 70);
    doc.text(
      `1. Panduan Picking (1 Palet = ${DEFAULT_ITEMS_PER_PALLET} Barang, sesuai urutan muat)`,
      14,
      nextY + 6
    );

    const rowSwatches: Array<string | null> = [];
    const pdfRows: string[][] = [];
    for (const pallet of pallets) {
      pallet.items.forEach((item, idx) => {
        rowSwatches.push(normalizeHex(item.warnaHex));
        pdfRows.push([
          idx === 0 ? `Palet ${pallet.palletNumber}` : "",
          idx === 0 ? `${pallet.orderRangeLabel} (${pallet.totalQty} unit)` : "",
          "",
          item.sku,
          item.namaBarang,
          `QTY ${item.qty}`,
          item.totalBeratKg.toFixed(1),
          `${item.zonaList.join(" -> ")} / ${item.sisiLabel}`,
          item.catatanLabel,
        ]);
      });
    }

    autoTable(doc, {
      startY: nextY + 9,
      head: [
        [
          "Palet",
          "Urutan Muat",
          "Warna",
          "SKU",
          "Nama Barang",
          "Qty",
          "Berat (kg)",
          "Zona / Sisi Tujuan",
          "Catatan (Rotasi P/L/T)",
        ],
      ],
      body:
        pdfRows.length > 0
          ? pdfRows
          : [["-", "-", "", "-", "Belum ada hasil penataan", "-", "-", "-", "-"]],
      theme: "grid",
      headStyles: { fillColor: [194, 65, 12] },
      styles: { fontSize: 7.5, cellPadding: 2, valign: "middle" },
      columnStyles: {
        0: { cellWidth: 17, fontStyle: "bold" },
        1: { cellWidth: 25 },
        2: { cellWidth: 13, halign: "center" },
        3: { cellWidth: 24 },
        5: { cellWidth: 16, halign: "right", fontStyle: "bold" },
        6: { cellWidth: 17, halign: "right" },
        7: { cellWidth: 42 },
        8: { cellWidth: 52 },
      },
      didDrawCell: (data) => drawSwatchCell(doc, data, 2, rowSwatches),
    });
    nextY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
      nextY + 24;
  }

  // 2. Per Langkah (Detail Urutan Muat & Koordinat)
  if (sections.step) {
    ensureSectionSpace(80);
    doc.setFontSize(10);
    doc.setTextColor(15, 45, 70);
    doc.text("2. Per Langkah (Detail Urutan Muat & Koordinat)", 14, nextY + 6);

    const stepSwatches: Array<string | null> = placements.map((p) => normalizeHex(p.warna_hex));
    autoTable(doc, {
      startY: nextY + 9,
      head: [
        [
          "No",
          "Warna",
          "SKU / Barang",
          "Zona / Sisi",
          "Posisi X,Y,Z (cm)",
          "Ukuran P,L,T (cm)",
          "Rotasi",
          "Instruksi Operator",
        ],
      ],
      body:
        placements.length > 0
          ? placements.map((p) => [
              String(p.urutan_muat),
              "",
              `${p.sku}\n${p.nama_barang}`,
              `${p.zona_kedalaman ?? "-"} / ${p.sisi_posisi ?? "-"}`,
              `${p.posisi_x_cm}, ${p.posisi_y_cm}, ${p.posisi_z_cm}`,
              `${p.dimensi_l_cm} x ${p.dimensi_w_cm} x ${p.dimensi_h_cm}`,
              p.is_diputar ? "Ya" : "Tidak",
              p.instruksi_operator ?? "",
            ])
          : [["-", "", "Belum ada hasil penataan", "-", "-", "-", "-", "-"]],
      theme: "grid",
      headStyles: { fillColor: [15, 45, 70] },
      styles: { fontSize: 7, cellPadding: 1.8, valign: "middle" },
      columnStyles: {
        0: { cellWidth: 10, halign: "center" },
        1: { cellWidth: 14, halign: "center" },
        2: { cellWidth: 42 },
        6: { cellWidth: 14, halign: "center" },
        7: { cellWidth: 82 },
      },
      didDrawCell: (data) => drawSwatchCell(doc, data, 1, stepSwatches),
    });
    nextY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
      nextY + 24;
  }

  // 3. Per Grup Zona
  if (sections.group) {
    ensureSectionSpace(80);
    doc.setFontSize(10);
    doc.setTextColor(15, 45, 70);
    doc.text("3. Per Grup Zona & Sisi Kontainer", 14, nextY + 6);

    const groups = new Map<string, PlacementRow[]>();
    for (const p of placements) {
      const key = `${p.zona_kedalaman ?? "Umum"} | Sisi ${p.sisi_posisi ?? "Tengah"}`;
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }

    const groupSwatches: Array<string | null> = [];
    const groupRows: string[][] = [];
    for (const [label, rows] of groups.entries()) {
      const totalKg = rows.reduce((s, r) => s + (Number(r.berat_kg) || 0), 0);
      groupSwatches.push(null);
      groupRows.push([
        label,
        `${rows.length} unit`,
        "",
        `Total ${totalKg.toFixed(1)} kg`,
        "-",
        "-",
        "-",
      ]);
      for (const r of rows) {
        groupSwatches.push(normalizeHex(r.warna_hex));
        groupRows.push([
          "",
          `#${r.urutan_muat}`,
          "",
          `${r.sku} - ${r.nama_barang}`,
          `${r.posisi_x_cm}, ${r.posisi_y_cm}, ${r.posisi_z_cm}`,
          `${r.dimensi_l_cm} x ${r.dimensi_w_cm} x ${r.dimensi_h_cm}`,
          r.is_diputar ? "Diputar" : "Standar",
        ]);
      }
    }

    autoTable(doc, {
      startY: nextY + 9,
      head: [
        [
          "Zona & Sisi",
          "Langkah",
          "Warna",
          "SKU / Barang",
          "Posisi X,Y,Z (cm)",
          "Ukuran P,L,T (cm)",
          "Rotasi",
        ],
      ],
      body:
        groupRows.length > 0
          ? groupRows
          : [["-", "-", "", "Belum ada hasil penataan", "-", "-", "-"]],
      theme: "grid",
      headStyles: { fillColor: [22, 22, 22] },
      styles: { fontSize: 7.5, cellPadding: 2, valign: "middle" },
      columnStyles: {
        0: { cellWidth: 52, fontStyle: "bold" },
        1: { cellWidth: 18, halign: "center" },
        2: { cellWidth: 14, halign: "center" },
        4: { cellWidth: 32 },
        5: { cellWidth: 32 },
        6: { cellWidth: 20, halign: "center" },
      },
      didParseCell: (data) => {
        if (data.section === "body" && groupSwatches[data.row.index] === null && groupRows.length > 0) {
          data.cell.styles.fillColor = [244, 244, 244];
          data.cell.styles.fontStyle = "bold";
        }
      },
      didDrawCell: (data) => drawSwatchCell(doc, data, 2, groupSwatches),
    });
  }

  const fileSafe = plan.nomor_rencana.replace(/[^A-Za-z0-9_-]/g, "_");
  doc.save(`Panduan_Penataan_${fileSafe}.pdf`);
}

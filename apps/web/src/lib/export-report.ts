import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { buildPickingSequence } from "./picking-sequence";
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

  // 4. Runtutan_Picking (urutan pengambilan barang mengikuti posisi peletakan)
  const pickingBatches = buildPickingSequence(placements);
  const wsPicking = wb.addWorksheet("Runtutan_Picking");
  wsPicking.columns = [
    { header: "No_Pick", key: "pick", width: 10 },
    { header: "Urutan_Muat", key: "urutan", width: 14 },
    { header: "Warna_Produk", key: "warna", width: 15 },
    { header: "SKU", key: "sku", width: 20 },
    { header: "Nama_Barang", key: "nama", width: 28 },
    { header: "Qty_Pick", key: "qty", width: 10 },
    { header: "Berat_Total_kg", key: "berat", width: 15 },
    { header: "Zona_Kedalaman", key: "zona", width: 24 },
    { header: "Sisi", key: "sisi", width: 18 },
    { header: "Rentang_Posisi", key: "posisi", width: 22 },
    { header: "Keterangan", key: "ket", width: 24 },
  ];
  styleHeaderRow(wsPicking.getRow(1));
  if (pickingBatches.length === 0) {
    wsPicking.addRow({ nama: "Belum ada hasil penataan" });
  } else {
    for (const b of pickingBatches) {
      const notes: string[] = [];
      if (b.hasFragile) notes.push("RAPUH");
      if (b.hasRotated) notes.push("Ada rotasi 3D");
      const row = wsPicking.addRow({
        pick: b.pickOrder,
        urutan: safeCell(b.orderRangeLabel),
        warna: normalizeHex(b.warnaHex),
        sku: safeCell(b.sku),
        nama: safeCell(b.namaBarang),
        qty: b.qty,
        berat: b.totalBeratKg,
        zona: safeCell(b.zonaKedalaman),
        sisi: safeCell(b.sisiLabel),
        posisi: safeCell(`${b.xRangeLabel}, ${b.zRangeLabel}`),
        ket: safeCell(notes.join(", ") || "Standar"),
      });
      paintColorCell(row.getCell("warna"), b.warnaHex);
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

export function exportPlanToPdf(
  plan: RencanaMuatan,
  details: DetailRencanaMuatan[],
  placements: PlacementRow[]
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

  // Put field guide table on a clean page if page 1 already contains the 3D render
  if (nextY > 130) {
    doc.addPage();
    nextY = 10;
  }

  const pickingBatches = buildPickingSequence(placements);
  if (pickingBatches.length > 0) {
    doc.setFontSize(10);
    doc.setTextColor(15, 45, 70);
    doc.text("Runtutan Picking Barang (Sesuai Posisi Peletakan)", 14, nextY + 6);

    const pickColors = pickingBatches.map((b) => normalizeHex(b.warnaHex));
    autoTable(doc, {
      startY: nextY + 9,
      head: [
        [
          "Pick",
          "Urutan Muat",
          "Warna",
          "SKU / Barang",
          "Qty",
          "Berat (kg)",
          "Zona & Sisi Tujuan",
          "Rentang Posisi",
          "Catatan",
        ],
      ],
      body: pickingBatches.map((b) => {
        const flags: string[] = [];
        if (b.hasFragile) flags.push("RAPUH");
        if (b.hasRotated) flags.push("Rotasi 3D");
        return [
          `P${b.pickOrder}`,
          b.orderRangeLabel,
          "",
          `${b.sku} - ${b.namaBarang}`,
          `${b.qty}`,
          b.totalBeratKg.toFixed(1),
          `${b.zonaKedalaman} / ${b.sisiLabel}`,
          `${b.xRangeLabel}, ${b.zRangeLabel}`,
          flags.join(", ") || "Standar",
        ];
      }),
      theme: "grid",
      headStyles: { fillColor: [194, 65, 12] },
      styles: { fontSize: 7.5, cellPadding: 2, valign: "middle" },
      columnStyles: {
        0: { cellWidth: 13, halign: "center" },
        1: { cellWidth: 22, halign: "center" },
        2: { cellWidth: 15, halign: "center" },
        4: { cellWidth: 13, halign: "right" },
        5: { cellWidth: 19, halign: "right" },
      },
      didDrawCell: (data) => {
        if (data.section === "body" && data.column.index === 2) {
          const hex = pickColors[data.row.index] ?? "#0F2D46";
          const [r, g, b] = hexToRgb(hex);
          const padX = 2.2;
          const padY = 1.6;
          const sw = Math.max(data.cell.width - padX * 2, 4);
          const sh = Math.max(data.cell.height - padY * 2, 3);
          doc.setFillColor(r, g, b);
          doc.setDrawColor(20, 25, 29);
          doc.rect(data.cell.x + padX, data.cell.y + padY, sw, sh, "FD");
        }
      },
    });
    nextY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
      nextY + 24;

    if (nextY > 140) {
      doc.addPage();
      nextY = 10;
    }
  }

  doc.setFontSize(10);
  doc.setTextColor(15, 45, 70);
  doc.text("Panduan Penataan Lapangan (Urutan Muat)", 14, nextY + 6);

  const placementColors = placements.map((p) => normalizeHex(p.warna_hex));

  autoTable(doc, {
    startY: nextY + 9,
    head: [
      [
        "No",
        "Warna",
        "Nama Barang",
        "Zona / Sisi",
        "Posisi X,Y,Z (cm)",
        "Ukuran P,L,T (cm)",
        "Rotasi",
        "Instruksi Operator",
      ],
    ],
    body: placements.map((p) => [
      String(p.urutan_muat),
      "", // painted as solid swatch in didDrawCell
      p.nama_barang,
      `${p.zona_kedalaman ?? "-"} / ${p.sisi_posisi ?? "-"}`,
      `${p.posisi_x_cm}, ${p.posisi_y_cm}, ${p.posisi_z_cm}`,
      `${p.dimensi_l_cm} x ${p.dimensi_w_cm} x ${p.dimensi_h_cm}`,
      p.is_diputar ? "Ya" : "Tidak",
      p.instruksi_operator ?? "",
    ]),
    theme: "grid",
    headStyles: { fillColor: [15, 45, 70] },
    styles: { fontSize: 7.5, cellPadding: 2, valign: "middle" },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 18, halign: "center" },
      7: { cellWidth: 88 },
    },
    didDrawCell: (data) => {
      if (data.section === "body" && data.column.index === 1) {
        const hex = placementColors[data.row.index] ?? "#0F2D46";
        const [r, g, b] = hexToRgb(hex);
        const padX = 2.5;
        const padY = 1.6;
        const sw = Math.max(data.cell.width - padX * 2, 4);
        const sh = Math.max(data.cell.height - padY * 2, 3);
        doc.setFillColor(r, g, b);
        doc.setDrawColor(20, 25, 29);
        doc.rect(data.cell.x + padX, data.cell.y + padY, sw, sh, "FD");
      }
    },
  });

  const fileSafe = plan.nomor_rencana.replace(/[^A-Za-z0-9_-]/g, "_");
  doc.save(`Panduan_Penataan_${fileSafe}.pdf`);
}

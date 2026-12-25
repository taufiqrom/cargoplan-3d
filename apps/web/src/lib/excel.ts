import * as XLSX from "xlsx";

export const MAX_EXCEL_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_EXTENSIONS = [".xlsx", ".xls"];
const ALLOWED_MIME_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "application/octet-stream",
  "",
]);

/**
 * Prevents CSV/Excel formula injection on both import and export.
 * Prefixes leading =, +, -, @, tab, or CR with a single quote when exporting,
 * and strips leading formula triggers when importing text labels.
 */
export function sanitizeExportCell(value: unknown): string | number | boolean {
  if (typeof value === "number" || typeof value === "boolean") return value;
  const raw = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

export function sanitizeImportText(value: unknown): string {
  const raw = value == null ? "" : String(value).trim();
  return raw.replace(/^[=+\-@\t\r']+/, "").trim();
}

export function parseBoolCell(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  const s = sanitizeImportText(value).toLowerCase();
  if (!s) return fallback;
  if (["ya", "yes", "true", "1", "y", "boleh"].includes(s)) return true;
  if (["tidak", "no", "false", "0", "n", "jangan"].includes(s)) return false;
  return fallback;
}

export function validateExcelFile(file: File): string | null {
  if (file.size === 0) return "File Excel kosong.";
  if (file.size > MAX_EXCEL_BYTES) return "Ukuran file melebihi batas maksimum 5 MB.";
  const lower = file.name.toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasValidExt) return "Format file harus .xlsx atau .xls.";
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return `MIME type tidak didukung (${file.type}).`;
  }
  return null;
}

export function validateZipMagicBytes(buffer: Buffer, fileName: string): boolean {
  if (fileName.toLowerCase().endsWith(".xlsx")) {
    // ZIP magic bytes: PK\x03\x04
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04
    );
  }
  // Legacy .xls OLE2 compound header: D0 CF 11 E0
  return (
    buffer.length >= 4 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  );
}

export function readSheetRows(
  buffer: Buffer,
  preferredSheetName: string
): Record<string, unknown>[] {
  const wb = XLSX.read(buffer, {
    type: "buffer",
    cellFormula: false,
    cellHTML: false,
    cellNF: false,
  });
  const sheetName = wb.SheetNames.includes(preferredSheetName)
    ? preferredSheetName
    : wb.SheetNames[0];
  if (!sheetName) return [];
  const ws = wb.Sheets[sheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: "",
    raw: true,
  });
}

export function buildWorkbookBuffer(
  sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>
): Buffer {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const safeRows = sheet.rows.map((row) => {
      const clean: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(row)) {
        clean[k] = sanitizeExportCell(v);
      }
      return clean;
    });
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

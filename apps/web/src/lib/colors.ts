const PRODUCT_PALETTE = [
  "#1D4ED8",
  "#D97706",
  "#059669",
  "#DC2626",
  "#7C3AED",
  "#0891B2",
  "#BE185D",
  "#65A30D",
  "#EA580C",
  "#4338CA",
  "#0F766E",
  "#B91C1C",
  "#2563EB",
  "#CA8A04",
  "#15803D",
  "#9333EA",
  "#0284C7",
  "#DB2777",
  "#4D7C0F",
  "#C2410C",
  "#4F46E5",
  "#0D9488",
  "#9F1239",
  "#1E40AF",
];

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toByte = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

/**
 * Picks a distinct hex color not yet present in `usedColors` (case-insensitive)
 * and registers the returned color into `usedColors`.
 */
export function pickDistinctColor(usedColors: Set<string>): string {
  const normalized = new Set([...usedColors].map((c) => c.toUpperCase()));
  for (const hex of PRODUCT_PALETTE) {
    if (!normalized.has(hex)) {
      usedColors.add(hex);
      return hex;
    }
  }

  // Fallback for > 24 products: golden-angle hue distribution with high legibility.
  let idx = usedColors.size;
  for (let attempt = 0; attempt < 500; attempt++) {
    const hue = (idx * 137.508) % 360;
    const sat = 62 + ((idx % 3) * 10);
    const light = 38 + ((idx % 4) * 6);
    const candidate = hslToHex(hue, sat, light);
    if (!normalized.has(candidate)) {
      usedColors.add(candidate);
      return candidate;
    }
    idx++;
  }

  const fallback = "#0F2D46";
  usedColors.add(fallback);
  return fallback;
}

/**
 * Builds a deterministic, DB-safe SKU (max 50 chars) from a product name
 * and deduplicates against `usedSkus`.
 */
export function generateSkuFromName(name: string, usedSkus: Set<string>): string {
  const normalizedUsed = new Set([...usedSkus].map((s) => s.toUpperCase()));
  const base =
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 44) || "ITEM";

  if (!normalizedUsed.has(base)) {
    usedSkus.add(base);
    return base;
  }

  for (let n = 2; n < 10_000; n++) {
    const suffix = `-${String(n).padStart(2, "0")}`;
    const candidate = `${base.slice(0, 50 - suffix.length)}${suffix}`;
    if (!normalizedUsed.has(candidate)) {
      usedSkus.add(candidate);
      return candidate;
    }
  }

  const fallback = `${base.slice(0, 40)}-${Date.now().toString().slice(-8)}`;
  usedSkus.add(fallback);
  return fallback;
}

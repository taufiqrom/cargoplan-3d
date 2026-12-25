import { z } from "zod";

export const itemSchema = z.object({
  sku: z.string().trim().min(1, "SKU wajib diisi").max(50),
  nama_barang: z.string().trim().min(1, "Nama barang wajib diisi").max(150),
  panjang_cm: z.coerce.number().positive("Panjang harus > 0").max(2000),
  lebar_cm: z.coerce.number().positive("Lebar harus > 0").max(500),
  tinggi_cm: z.coerce.number().positive("Tinggi harus > 0").max(500),
  berat_kg: z.coerce.number().positive("Berat harus > 0").max(50000),
  warna_hex: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Format warna harus #RRGGBB")
    .default("#0F2D46"),
  boleh_ditumpuk: z.boolean().default(true),
  boleh_rotasi: z.boolean().default(true),
  is_fragile: z.boolean().default(false),
  maks_beban_tumpuk_kg: z.coerce.number().min(0).max(50000).default(0),
});

export const planCreateSchema = z.object({
  nomor_rencana: z.string().trim().min(1).max(50).optional(),
  tanggal_rencana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  kontainer_id: z.string().uuid().nullable().optional(),
  nama_kontainer: z.string().trim().min(1).max(100),
  kontainer_panjang_cm: z.coerce.number().positive().max(3000),
  kontainer_lebar_cm: z.coerce.number().positive().max(1000),
  kontainer_tinggi_cm: z.coerce.number().positive().max(1000),
  kontainer_maks_berat_kg: z.coerce.number().positive().max(100000),
  catatan: z.string().max(1000).nullable().optional(),
  items: z
    .array(
      z.object({
        barang_id: z.string().uuid(),
        qty_rencana: z.coerce.number().int().positive().max(1500),
        prioritas_tujuan: z.coerce.number().int().min(1).max(99).default(1),
        catatan: z.string().max(300).nullable().optional(),
      })
    )
    .min(1, "Minimal 1 barang dalam rencana"),
});

export const optimizeSchema = z.object({
  rencana_id: z.string().uuid(),
  mode: z.enum(["fast", "max"]).default("fast"),
});

export const checklistSchema = z.object({
  placement_id: z.string().uuid(),
  sudah_dimuat_lapangan: z.boolean(),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(200),
});

export const userCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username minimal 3 karakter")
    .max(60, "Username maksimal 60 karakter")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau strip"),
  display_name: z.string().trim().min(1, "Nama tampilan wajib diisi").max(120),
  role: z.enum(["ADMIN", "OPERATOR_GUDANG"]),
  password: z.string().min(6, "Password minimal 6 karakter").max(200),
  is_active: z.boolean().default(true),
});

export const userUpdateSchema = z.object({
  display_name: z.string().trim().min(1, "Nama tampilan wajib diisi").max(120),
  role: z.enum(["ADMIN", "OPERATOR_GUDANG"]),
  is_active: z.boolean(),
  password: z
    .string()
    .max(200)
    .optional()
    .refine((val) => !val || val.length >= 6, {
      message: "Password baru minimal 6 karakter",
    }),
});

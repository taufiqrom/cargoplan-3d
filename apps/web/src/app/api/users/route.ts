import { NextRequest, NextResponse } from "next/server";
import { hashPassword, requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import type { AppUserRecord } from "@/lib/types";
import { userCreateSchema } from "@/lib/validation";

const SELECT_USER_COLS = `id, username, display_name, role, is_active, created_at, updated_at`;

export async function GET() {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const { rows } = await query<AppUserRecord>(
      `SELECT ${SELECT_USER_COLS}
       FROM app_users
       ORDER BY role ASC, username ASC`
    );
    return NextResponse.json({ users: rows });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database atau tabel app_users belum siap." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal memuat daftar user." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = userCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data user tidak valid." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const passwordHash = hashPassword(d.password);
    const { rows } = await query<AppUserRecord>(
      `INSERT INTO app_users (username, display_name, role, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${SELECT_USER_COLS}`,
      [d.username, d.display_name, d.role, passwordHash, d.is_active]
    );
    return NextResponse.json({ user: rows[0] }, { status: 201 });
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code === "23505") {
      return NextResponse.json({ error: "Username sudah terdaftar." }, { status: 409 });
    }
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menambahkan user." }, { status: 500 });
  }
}

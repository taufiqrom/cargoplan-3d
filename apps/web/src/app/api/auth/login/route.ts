import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie, verifyPassword } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import { loginSchema } from "@/lib/validation";

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  role: "ADMIN" | "OPERATOR_GUDANG";
  password_hash: string;
  is_active: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Username dan password wajib diisi." },
        { status: 400 }
      );
    }

    const { rows } = await query<UserRow>(
      `SELECT id, username, display_name, role, password_hash, is_active
       FROM app_users WHERE username = $1 LIMIT 1`,
      [parsed.data.username]
    );
    const user = rows[0];
    if (!user || !user.is_active || !verifyPassword(parsed.data.password, user.password_hash)) {
      return NextResponse.json(
        { error: "Username atau password salah." },
        { status: 401 }
      );
    }

    const sessionUser = {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
    };
    const res = NextResponse.json({ user: sessionUser });
    attachSessionCookie(res, sessionUser);
    return res;
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json(
        {
          error:
            "Database belum terhubung atau tabel app_users belum dibuat. Jalankan db/init/001_schema_postgresql.sql, 002_auth_rbac.sql, dan npm run seed:users.",
        },
        { status: 503 }
      );
    }
    const msg = err instanceof Error ? err.message : "Login gagal.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

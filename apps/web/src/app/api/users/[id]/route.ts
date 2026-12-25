import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachSessionCookie, hashPassword, requireRole } from "@/lib/auth";
import { isPgMissingTableOrConnError, query } from "@/lib/db";
import type { AppUserRecord } from "@/lib/types";
import { userUpdateSchema } from "@/lib/validation";

const uuidSchema = z.string().uuid();
const SELECT_USER_COLS = `id, username, display_name, role, is_active, created_at, updated_at`;

async function countOtherActiveAdmins(excludeId: string): Promise<number> {
  const { rows } = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM app_users
     WHERE role = 'ADMIN' AND is_active = TRUE AND id <> $1`,
    [excludeId]
  );
  return Number(rows[0]?.count ?? 0);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID user tidak valid." }, { status: 400 });
  }

  try {
    const body = await req.json();
    const parsed = userUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data user tidak valid." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const isSelf = id === auth.user.id;
    if (isSelf && (!d.is_active || d.role !== "ADMIN")) {
      return NextResponse.json(
        { error: "Anda tidak dapat menonaktifkan atau menurunkan role akun sendiri." },
        { status: 400 }
      );
    }

    if (!d.is_active || d.role !== "ADMIN") {
      const existing = await query<{ role: string; is_active: boolean }>(
        `SELECT role, is_active FROM app_users WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (existing.rows.length === 0) {
        return NextResponse.json({ error: "User tidak ditemukan." }, { status: 404 });
      }
      if (existing.rows[0].role === "ADMIN" && existing.rows[0].is_active) {
        const others = await countOtherActiveAdmins(id);
        if (others === 0) {
          return NextResponse.json(
            { error: "Minimal harus ada 1 akun Admin aktif." },
            { status: 400 }
          );
        }
      }
    }

    const updateRes = d.password
      ? await query<AppUserRecord>(
          `UPDATE app_users
           SET display_name = $1, role = $2, is_active = $3, password_hash = $4
           WHERE id = $5
           RETURNING ${SELECT_USER_COLS}`,
          [d.display_name, d.role, d.is_active, hashPassword(d.password), id]
        )
      : await query<AppUserRecord>(
          `UPDATE app_users
           SET display_name = $1, role = $2, is_active = $3
           WHERE id = $4
           RETURNING ${SELECT_USER_COLS}`,
          [d.display_name, d.role, d.is_active, id]
        );

    if (updateRes.rows.length === 0) {
      return NextResponse.json({ error: "User tidak ditemukan." }, { status: 404 });
    }

    const updated = updateRes.rows[0];
    const res = NextResponse.json({ user: updated });
    if (isSelf) {
      attachSessionCookie(res, {
        id: updated.id,
        username: updated.username,
        displayName: updated.display_name,
        role: updated.role,
      });
    }
    return res;
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal memperbarui user." }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["ADMIN"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID user tidak valid." }, { status: 400 });
  }

  if (id === auth.user.id) {
    return NextResponse.json(
      { error: "Anda tidak dapat menghapus akun yang sedang digunakan." },
      { status: 400 }
    );
  }

  try {
    const existing = await query<{ role: string; is_active: boolean }>(
      `SELECT role, is_active FROM app_users WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (existing.rows.length === 0) {
      return NextResponse.json({ error: "User tidak ditemukan." }, { status: 404 });
    }
    if (existing.rows[0].role === "ADMIN" && existing.rows[0].is_active) {
      const others = await countOtherActiveAdmins(id);
      if (others === 0) {
        return NextResponse.json(
          { error: "Minimal harus ada 1 akun Admin aktif." },
          { status: 400 }
        );
      }
    }

    await query(`DELETE FROM app_users WHERE id = $1`, [id]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    if (isPgMissingTableOrConnError(err)) {
      return NextResponse.json({ error: "Database belum terhubung." }, { status: 503 });
    }
    return NextResponse.json({ error: "Gagal menghapus user." }, { status: 500 });
  }
}

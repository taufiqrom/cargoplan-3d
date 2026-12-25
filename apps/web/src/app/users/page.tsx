"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { AppUserRecord, SessionUser } from "@/lib/types";

interface UserFormState {
  username: string;
  display_name: string;
  role: "ADMIN" | "OPERATOR_GUDANG";
  is_active: boolean;
  password: string;
}

const EMPTY_FORM: UserFormState = {
  username: "",
  display_name: "",
  role: "OPERATOR_GUDANG",
  is_active: true,
  password: "",
};

export default function UsersPage() {
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [users, setUsers] = useState<AppUserRecord[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUserRecord | null>(null);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isAdmin = sessionUser?.role === "ADMIN";

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/users", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal memuat daftar user.");
        setUsers([]);
        return;
      }
      setUsers(data.users ?? []);
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const u = (d.user ?? null) as SessionUser | null;
        setSessionUser(u);
        setAuthLoaded(true);
        if (u?.role === "ADMIN") {
          void loadUsers();
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setSessionUser(null);
        setAuthLoaded(true);
        setLoading(false);
      });
  }, [loadUsers]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.display_name.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [users, search]);

  function openCreate() {
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setShowPassword(false);
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(target: AppUserRecord) {
    setEditingUser(target);
    setForm({
      username: target.username,
      display_name: target.display_name,
      role: target.role,
      is_active: target.is_active,
      password: "",
    });
    setShowPassword(false);
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    setError(null);
    setFeedback(null);
    try {
      const isEdit = editingUser !== null;
      const endpoint = isEdit ? `/api/users/${editingUser.id}` : "/api/users";
      const payload = isEdit
        ? {
            display_name: form.display_name,
            role: form.role,
            is_active: form.is_active,
            ...(form.password ? { password: form.password } : {}),
          }
        : {
            username: form.username,
            display_name: form.display_name,
            role: form.role,
            is_active: form.is_active,
            password: form.password,
          };

      const res = await fetch(endpoint, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error || "Gagal menyimpan akun user.");
        return;
      }

      setModalOpen(false);
      if (isEdit) {
        const pwdNote = form.password ? " (password diperbarui)" : "";
        setFeedback(`Akun ${editingUser.username} berhasil diperbarui${pwdNote}.`);
        if (editingUser.id === sessionUser?.id) {
          setSessionUser((prev) =>
            prev ? { ...prev, displayName: form.display_name, role: form.role } : prev
          );
          router.refresh();
        }
      } else {
        setFeedback(`Akun ${form.username} berhasil ditambahkan.`);
      }
      await loadUsers();
    } catch {
      setModalError("Koneksi ke server gagal.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(target: AppUserRecord) {
    if (!window.confirm(`Hapus akun "${target.username}" (${target.display_name})?`)) return;
    setDeletingId(target.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/users/${target.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal menghapus user.");
        return;
      }
      setFeedback(`Akun ${target.username} telah dihapus.`);
      await loadUsers();
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setDeletingId(null);
    }
  }

  if (!authLoaded) {
    return (
      <div className="surface-panel p-8 text-sm text-[#475569]">
        Memeriksa hak akses...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="surface-elevated p-6 sm:p-8 space-y-4">
          <h1 className="text-xl font-bold text-[#14532d]">Akses Terbatas</h1>
          <p className="text-sm text-[#475569] leading-relaxed">
            Halaman pengaturan akses, user, dan password hanya dapat dibuka oleh akun
            dengan peran <strong>Admin</strong>.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            {!sessionUser && (
              <Link
                href="/login"
                className="min-h-[44px] px-5 rounded-md bg-[#c2410c] hover:bg-[#9a3412] text-white text-sm font-semibold inline-flex items-center transition-colors"
              >
                Masuk sebagai Admin
              </Link>
            )}
            <Link
              href="/"
              className="min-h-[44px] px-4 rounded-md border border-[#14532d] bg-white hover:bg-[#f2f8f4] text-[#14532d] text-sm font-medium inline-flex items-center transition-colors"
            >
              Kembali ke Ringkasan
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const editingSelf = editingUser?.id === sessionUser?.id;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 bg-white border border-[#bdd6c5] rounded-[10px] p-5">
        <div>
          <h1 className="text-2xl font-bold text-[#14532d] tracking-tight">
            Manajemen Akses & User
          </h1>
          <p className="text-sm text-[#475569] mt-1">
            Tambah akun baru, atur peran Admin atau Operator Gudang, aktif/nonaktifkan
            user, serta reset password login.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="min-h-[44px] px-5 rounded-md bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] text-white text-sm font-semibold transition-colors"
        >
          Tambah User
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm font-medium"
        >
          {error}
        </div>
      )}
      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded-lg border border-[#065f46] bg-[#ecfdf5] text-[#065f46] text-sm font-medium"
        >
          {feedback}
        </div>
      )}

      <div className="surface-panel overflow-hidden">
        <div className="p-4 border-b border-[#bdd6c5] bg-[#f2f8f4] flex flex-wrap items-center justify-between gap-3">
          <div className="w-full sm:w-80">
            <label htmlFor="search-users" className="sr-only">
              Cari username atau nama user
            </label>
            <input
              id="search-users"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari username, nama, atau role"
              className="w-full min-h-[44px] px-3.5 rounded-md border border-[#64748b] text-sm text-[#0f172a] bg-white focus:border-[#14532d]"
            />
          </div>
          <div className="text-xs font-medium text-[#334155] font-mono-num px-3 py-1.5 rounded-md bg-white border border-[#bdd6c5]">
            {loading ? "Memuat..." : `${filteredUsers.length} akun ditampilkan`}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-sm text-[#475569]">Memuat daftar user...</div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8 text-sm text-[#475569]">
            {search.trim()
              ? `Tidak ada user yang cocok dengan "${search.trim()}".`
              : "Belum ada akun user terdaftar."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#f2f8f4] text-[#475569] text-xs border-b border-[#bdd6c5]">
                  <th className="py-3 px-4 font-semibold">Username</th>
                  <th className="py-3 px-4 font-semibold">Nama Tampilan</th>
                  <th className="py-3 px-4 font-semibold">Hak Akses</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isSelf = u.id === sessionUser?.id;
                  return (
                    <tr
                      key={u.id}
                      className="border-b border-[#d5e7db] last:border-b-0 hover:bg-[#e7f2ea] transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono-num font-semibold text-[#14532d] whitespace-nowrap">
                        {u.username}
                        {isSelf && (
                          <span className="ml-2 font-sans text-[11px] font-semibold px-2 py-0.5 rounded bg-[#f2f8f4] border border-[#bdd6c5] text-[#14532d]">
                            Anda
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#0f172a] font-medium">
                        {u.display_name}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded border ${
                            u.role === "ADMIN"
                              ? "bg-[#14532d] text-white border-[#0b2e1a]"
                              : "bg-[#f2f8f4] text-[#14532d] border-[#64748b]"
                          }`}
                        >
                          {u.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded border ${
                            u.is_active
                              ? "bg-[#ecfdf5] text-[#065f46] border-[#065f46]"
                              : "bg-[#fef2f2] text-[#991b1b] border-[#991b1b]"
                          }`}
                        >
                          {u.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            className="min-h-[40px] px-3 rounded-md border border-[#14532d] bg-white text-[#14532d] hover:bg-[#14532d] hover:text-white text-xs font-medium transition-colors"
                          >
                            Ubah & Password
                          </button>
                          <button
                            type="button"
                            disabled={isSelf || deletingId === u.id}
                            onClick={() => void handleDelete(u)}
                            className="min-h-[40px] px-3 rounded-md border border-[#991b1b] bg-white text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-40 text-xs font-medium transition-colors"
                          >
                            {deletingId === u.id ? "Menghapus..." : "Hapus"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Ringkasan hak akses role">
        <div className="surface-panel p-5">
          <div className="text-xs font-mono-num font-semibold text-[#14532d]">ROLE: ADMIN</div>
          <h2 className="text-base font-semibold text-[#0f172a] mt-1">Admin Logistik</h2>
          <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
            Akses penuh: kelola master barang & import Excel, buat rencana muatan, jalankan
            optimasi 3D solver Rust, lihat/export laporan, centang checklist, serta kelola
            akun dan password di halaman ini.
          </p>
        </div>
        <div className="surface-panel p-5">
          <div className="text-xs font-mono-num font-semibold text-[#475569]">ROLE: OPERATOR_GUDANG</div>
          <h2 className="text-base font-semibold text-[#0f172a] mt-1">Operator Gudang</h2>
          <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
            Akses operasional lapangan: baca katalog master barang, lihat rencana & urutan
            muat 3D, export laporan Excel/PDF, serta memperbarui status checklist muatan.
          </p>
        </div>
      </section>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-modal-title"
          className="fixed inset-0 z-50 bg-[#0b2e1a]/65 flex items-center justify-center p-4"
        >
          <div className="surface-elevated w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#bdd6c5]">
              <h2 id="user-modal-title" className="text-lg font-bold text-[#14532d]">
                {editingUser ? `Ubah Akun: ${editingUser.username}` : "Tambah User Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] px-3.5 rounded-md border border-[#64748b] text-sm font-medium text-[#0f172a] hover:bg-[#f2f8f4] transition-colors"
              >
                Tutup
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-md border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm font-medium"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="u-username" className="block text-xs font-medium text-[#0f172a] mb-1">
                  Username
                </label>
                <input
                  id="u-username"
                  required
                  disabled={editingUser !== null}
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="Contoh: operator2"
                  className="w-full min-h-[44px] px-3 rounded-md border border-[#64748b] text-sm font-mono-num disabled:bg-[#f2f8f4] disabled:text-[#475569] focus:border-[#14532d]"
                />
              </div>

              <div>
                <label htmlFor="u-display" className="block text-xs font-medium text-[#0f172a] mb-1">
                  Nama Tampilan
                </label>
                <input
                  id="u-display"
                  required
                  value={form.display_name}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full min-h-[44px] px-3 rounded-md border border-[#64748b] text-sm focus:border-[#14532d]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="u-role" className="block text-xs font-medium text-[#0f172a] mb-1">
                    Hak Akses (Role)
                  </label>
                  <select
                    id="u-role"
                    value={form.role}
                    disabled={editingSelf}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        role: e.target.value as "ADMIN" | "OPERATOR_GUDANG",
                      })
                    }
                    className="w-full min-h-[44px] px-3 rounded-md border border-[#64748b] bg-white text-sm disabled:bg-[#f2f8f4]"
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="OPERATOR_GUDANG">Operator Gudang</option>
                  </select>
                </div>

                <div className="flex items-end">
                  <label className="inline-flex items-center gap-2.5 text-sm text-[#0f172a] min-h-[44px] px-3 w-full rounded-md border border-[#bdd6c5] bg-[#f2f8f4]">
                    <input
                      type="checkbox"
                      checked={form.is_active}
                      disabled={editingSelf}
                      onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                      className="w-4 h-4 accent-[#14532d]"
                    />
                    <span>Akun Aktif</span>
                  </label>
                </div>
              </div>

              {editingSelf && (
                <p className="text-xs text-[#475569]">
                  Role dan status aktif akun yang sedang login dikunci agar Anda tidak
                  terkunci keluar.
                </p>
              )}

              <div>
                <label htmlFor="u-password" className="block text-xs font-medium text-[#0f172a] mb-1">
                  {editingUser
                    ? "Password Baru (kosongkan jika tidak diubah)"
                    : "Password (minimal 6 karakter)"}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="u-password"
                    type={showPassword ? "text" : "password"}
                    required={!editingUser}
                    minLength={editingUser ? undefined : 6}
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder={editingUser ? "Isi hanya untuk ganti password" : "Masukkan password"}
                    className="w-full min-h-[44px] pl-3 pr-24 rounded-md border border-[#64748b] text-sm focus:border-[#14532d]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1.5 min-h-[34px] px-2.5 rounded text-xs font-medium text-[#14532d] hover:bg-[#e7f2ea] transition-colors"
                  >
                    {showPassword ? "Sembunyikan" : "Lihat"}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#bdd6c5]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-md border border-[#64748b] text-sm font-medium text-[#0f172a] hover:bg-[#f2f8f4]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-md bg-[#c2410c] hover:bg-[#9a3412] disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {saving ? "Menyimpan..." : "Simpan Akun"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

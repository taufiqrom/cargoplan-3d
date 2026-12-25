"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal masuk. Periksa kembali kredensial Anda.");
        return;
      }
      router.push("/planning");
      router.refresh();
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="bg-white border border-[#cfd5dc] rounded-md p-6">
        <h1 className="text-xl font-semibold text-[#14191d]">Masuk ke CargoPlan 3D</h1>
        <p className="text-sm text-[#4b5560] mt-1">
          Peran Admin dapat mengelola master barang dan menjalankan optimasi. Operator
          Gudang dapat membaca rencana 3D dan memperbarui checklist lapangan.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 p-3 rounded border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-sm font-medium text-[#14191d] mb-1">
              Username
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username"
              className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] bg-white text-[#14191d] text-sm"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-[#14191d] mb-1">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              className="w-full min-h-[44px] px-3 rounded border border-[#6b7785] bg-white text-[#14191d] text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] rounded bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] disabled:opacity-60 text-white font-medium text-sm"
          >
            {loading ? "Memverifikasi..." : "Masuk"}
          </button>
        </form>
      </div>
    </div>
  );
}

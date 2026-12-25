"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="max-w-4xl mx-auto py-4 sm:py-10">
      <div className="surface-elevated overflow-hidden grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-6 container-hero-surface text-white p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Masuk ke CargoPlan 3D
            </h1>
            <p className="text-sm text-[#e0f2fe] mt-2.5 leading-relaxed">
              Perencanaan kapasitas kontainer, optimasi 3D berbasis millimeter integer,
              serta panduan urutan muat untuk tim gudang.
            </p>
          </div>

          <div className="rounded-lg bg-[#084c99]/75 border border-[#60a5fa]/60 p-4">
            <svg
              aria-hidden="true"
              viewBox="0 0 320 160"
              className="w-full h-auto"
              fill="none"
            >
              {/* Isometric shipping container wireframe */}
              <polygon points="30,45 190,15 290,45 130,75" stroke="#93c5fd" strokeWidth="1.2" strokeDasharray="4 3" />
              <polygon points="30,105 190,75 290,105 130,135" fill="#0b63ce" stroke="#e0f2fe" strokeWidth="1.5" />
              <line x1="30" y1="45" x2="30" y2="105" stroke="#e0f2fe" strokeWidth="1.5" />
              <line x1="190" y1="15" x2="190" y2="75" stroke="#93c5fd" strokeWidth="1.2" strokeDasharray="4 3" />
              <line x1="290" y1="45" x2="290" y2="105" stroke="#e0f2fe" strokeWidth="1.5" />
              <line x1="130" y1="75" x2="130" y2="135" stroke="#e0f2fe" strokeWidth="1.5" />
              {/* Stacked cargo box A (accent orange) */}
              <polygon points="62,72 118,62 150,72 94,82" fill="#fb923c" stroke="#7c2d12" strokeWidth="1" />
              <polygon points="62,72 94,82 94,114 62,104" fill="#ea580c" stroke="#7c2d12" strokeWidth="1" />
              <polygon points="94,82 150,72 150,104 94,114" fill="#c2410c" stroke="#7c2d12" strokeWidth="1" />
              {/* Stacked cargo box B (amber-gold) */}
              <polygon points="126,60 176,50 206,60 156,70" fill="#fde047" stroke="#854d0e" strokeWidth="1" />
              <polygon points="126,60 156,70 156,96 126,86" fill="#eab308" stroke="#854d0e" strokeWidth="1" />
              <polygon points="156,70 206,60 206,86 156,96" fill="#ca8a04" stroke="#854d0e" strokeWidth="1" />
              {/* Cargo box C (crisp white) */}
              <polygon points="94,46 138,38 164,46 120,54" fill="#f8fafc" stroke="#334155" strokeWidth="1" />
              <polygon points="94,46 120,54 120,76 94,68" fill="#e2e8f0" stroke="#334155" strokeWidth="1" />
              <polygon points="120,54 164,46 164,68 120,76" fill="#cbd5e1" stroke="#334155" strokeWidth="1" />
              {/* Coordinate marker clear of container wireframe */}
              <text x="160" y="153" textAnchor="middle" fill="#fde68a" fontSize="11" fontFamily="monospace">
                Koordinat X / Y / Z (mm integer)
              </text>
            </svg>
          </div>

          <ul className="space-y-2 text-xs text-[#e0f2fe] border-t border-[#60a5fa]/50 pt-4">
            <li className="flex items-start gap-2">
              <span className="font-mono-num text-[#fde68a] font-semibold">01</span>
              <span>Admin mengelola katalog SKU, mengimpor Excel, dan menjalankan optimasi solver Rust.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono-num text-[#fde68a] font-semibold">02</span>
              <span>Operator Gudang membuka urutan 3D, laporan PDF/Excel, dan mencentang checklist muat.</span>
            </li>
          </ul>
        </div>

        <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-center bg-white">
          <h2 className="text-xl font-semibold text-[#0f172a]">Akses Akun</h2>
          <p className="text-sm text-[#475569] mt-1">
            Masukkan username dan password yang telah terdaftar di database.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-md border border-[#991b1b] bg-[#fef2f2] text-[#991b1b] text-sm font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-sm font-medium text-[#0f172a] mb-1.5">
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
                className="w-full min-h-[44px] px-3.5 rounded-md border border-[#64748b] bg-white text-[#0f172a] text-sm placeholder:text-[#64748b] transition-colors focus:border-[#0b63ce]"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-[#0f172a] mb-1.5">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full min-h-[44px] pl-3.5 pr-24 rounded-md border border-[#64748b] bg-white text-[#0f172a] text-sm placeholder:text-[#64748b] transition-colors focus:border-[#0b63ce]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 min-h-[34px] px-2.5 rounded text-xs font-medium text-[#0b63ce] hover:bg-[#ebf4fc] transition-colors"
                >
                  {showPassword ? "Sembunyikan" : "Lihat"}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] mt-2 rounded-md bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              {loading ? "Memverifikasi..." : "Masuk ke Aplikasi"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

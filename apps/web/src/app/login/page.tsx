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
    <div className="w-full max-w-4xl mx-auto">
      <div className="bg-white border border-[#e0e0e0] grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-6 bg-[#161616] text-white p-6 sm:p-8 flex flex-col justify-between gap-6 border-b-2 md:border-b-0 md:border-r border-[#c2410c]">
          <div>
            <div className="text-xs font-mono-num text-[#fdba74] mb-2">CARGOPLAN 3D / TMS</div>
            <h1 className="text-3xl font-light tracking-tight text-white leading-tight">
              Masuk ke CargoPlan 3D
            </h1>
            <p className="text-sm text-[#c6c6c6] mt-3 leading-relaxed">
              Perencanaan kapasitas kontainer, optimasi 3D berbasis millimeter integer,
              serta panduan urutan muat untuk tim analis dan gudang.
            </p>
          </div>

          <div className="bg-[#262626] border border-[#393939] p-4">
            <svg
              aria-hidden="true"
              viewBox="0 0 320 160"
              className="w-full h-auto"
              fill="none"
            >
              {/* Isometric shipping container wireframe */}
              <polygon points="30,45 190,15 290,45 130,75" stroke="#8d8d8d" strokeWidth="1.2" strokeDasharray="4 3" />
              <polygon points="30,105 190,75 290,105 130,135" fill="#161616" stroke="#c6c6c6" strokeWidth="1.5" />
              <line x1="30" y1="45" x2="30" y2="105" stroke="#c6c6c6" strokeWidth="1.5" />
              <line x1="190" y1="15" x2="190" y2="75" stroke="#8d8d8d" strokeWidth="1.2" strokeDasharray="4 3" />
              <line x1="290" y1="45" x2="290" y2="105" stroke="#c2410c" strokeWidth="1.8" />
              <line x1="130" y1="75" x2="130" y2="135" stroke="#c2410c" strokeWidth="1.8" />
              {/* Stacked cargo box A (accent orange) */}
              <polygon points="62,72 118,62 150,72 94,82" fill="#fb923c" stroke="#7c2d12" strokeWidth="1" />
              <polygon points="62,72 94,82 94,114 62,104" fill="#ea580c" stroke="#7c2d12" strokeWidth="1" />
              <polygon points="94,82 150,72 150,104 94,114" fill="#c2410c" stroke="#7c2d12" strokeWidth="1" />
              {/* Stacked cargo box B (neutral slate) */}
              <polygon points="126,60 176,50 206,60 156,70" fill="#a8a8a8" stroke="#262626" strokeWidth="1" />
              <polygon points="126,60 156,70 156,96 126,86" fill="#8d8d8d" stroke="#262626" strokeWidth="1" />
              <polygon points="156,70 206,60 206,86 156,96" fill="#6f6f6f" stroke="#262626" strokeWidth="1" />
              {/* Cargo box C (crisp white) */}
              <polygon points="94,46 138,38 164,46 120,54" fill="#ffffff" stroke="#525252" strokeWidth="1" />
              <polygon points="94,46 120,54 120,76 94,68" fill="#e0e0e0" stroke="#525252" strokeWidth="1" />
              <polygon points="120,54 164,46 164,68 120,76" fill="#c6c6c6" stroke="#525252" strokeWidth="1" />
              <text x="160" y="153" textAnchor="middle" fill="#c6c6c6" fontSize="11" fontFamily="monospace">
                Koordinat X / Y / Z (mm integer)
              </text>
            </svg>
          </div>

          <ul className="space-y-2 text-xs text-[#c6c6c6] border-t border-[#393939] pt-4">
            <li className="flex items-start gap-2.5">
              <span className="font-mono-num text-[#fdba74] font-semibold">01</span>
              <span>Admin mengelola katalog SKU, mengimpor Excel, dan menjalankan optimasi solver Rust.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-mono-num text-[#fdba74] font-semibold">02</span>
              <span>Operator Gudang membaca master barang, membuat rencana & optimasi 3D, melihat/export laporan, dan mencentang checklist.</span>
            </li>
          </ul>
        </div>

        <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-center bg-white">
          <h2 className="text-xl font-semibold text-[#161616]">Akses Akun</h2>
          <p className="text-sm text-[#525252] mt-1">
            Masukkan username dan password yang telah terdaftar di database.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 p-3 border border-[#a2191f] bg-[#fff1f1] text-[#a2191f] text-sm font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-medium text-[#161616] mb-1.5">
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
                className="w-full min-h-[44px] px-3.5 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-[#161616] text-sm placeholder:text-[#6f6f6f] transition-colors focus:border-[#c2410c]"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#161616] mb-1.5">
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
                  className="w-full min-h-[44px] pl-3.5 pr-24 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] text-[#161616] text-sm placeholder:text-[#6f6f6f] transition-colors focus:border-[#c2410c]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 min-h-[34px] px-2.5 text-xs font-medium text-[#161616] hover:bg-[#e0e0e0] transition-colors"
                >
                  {showPassword ? "Sembunyikan" : "Lihat"}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] mt-2 bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] disabled:opacity-60 text-white font-medium text-sm transition-colors"
            >
              {loading ? "Memverifikasi..." : "Masuk ke Aplikasi"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

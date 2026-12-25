"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SessionUser } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/", label: "Ringkasan" },
  { href: "/database", label: "Master Barang" },
  { href: "/planning", label: "Perencanaan 3D" },
  { href: "/report", label: "Laporan & Checklist" },
];

export function AppHeader({ initialUser }: { initialUser: SessionUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const user = initialUser;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleLogout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setMenuOpen(false);
      router.push("/login");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 container-rib-bar text-white border-b-2 border-[#c2410c]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 lg:gap-8 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-3 font-semibold tracking-tight text-base whitespace-nowrap min-h-[44px] pr-2"
          >
            <span className="w-9 h-9 rounded-md bg-[#094ea3] border border-[#60a5fa] flex items-center justify-center shrink-0">
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
              >
                <rect x="2" y="5" width="20" height="14" rx="1.5" stroke="#FFFFFF" strokeWidth="2" />
                <line x1="7" y1="5" x2="7" y2="19" stroke="#FDE68A" strokeWidth="2.5" />
                <line x1="12" y1="5" x2="12" y2="19" stroke="#E0F2FE" strokeWidth="1.5" />
                <line x1="17" y1="5" x2="17" y2="19" stroke="#E0F2FE" strokeWidth="1.5" />
              </svg>
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-bold tracking-tight text-white">CargoPlan 3D</span>
              <span className="text-[10px] font-mono-num text-[#e0f2fe] mt-0.5 tracking-wide">
                CONTAINER LOAD
              </span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`px-3.5 min-h-[44px] rounded-t-md flex items-center text-sm font-medium border-b-2 transition-colors ${
                    active
                      ? "bg-[#094ea3] border-[#fde68a] text-white"
                      : "border-transparent text-[#e0f2fe] hover:text-white hover:bg-[#094ea3]/65"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-3 text-sm">
          {user ? (
            <>
              <div className="text-right leading-tight pr-2 border-r border-[#60a5fa]">
                <div className="font-semibold text-white">{user.displayName}</div>
                <div className="text-xs text-[#fde68a] font-medium">
                  {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={busy}
                className="min-h-[44px] px-4 rounded-md border border-[#93c5fd] bg-[#094ea3] text-white hover:bg-[#084c99] active:bg-[#073b78] disabled:opacity-60 text-sm font-medium transition-colors"
              >
                Keluar
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="min-h-[44px] px-5 rounded-md bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] text-white flex items-center font-semibold transition-colors"
            >
              Masuk
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          className="md:hidden min-h-[44px] px-3.5 rounded-md border border-[#93c5fd] bg-[#094ea3] text-white text-sm font-medium hover:bg-[#084c99] transition-colors"
        >
          {menuOpen ? "Tutup" : "Menu"}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-nav"
          aria-label="Navigasi seluler"
          className="md:hidden bg-[#094ea3] border-t border-[#60a5fa]/50 px-4 py-3 space-y-1.5"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`block px-3.5 py-2.5 min-h-[44px] rounded-md text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#c2410c] text-white"
                    : "text-[#e0f2fe] hover:bg-[#084c99]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <div className="pt-2.5 mt-2 border-t border-[#60a5fa]/50">
            {user ? (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-sm text-[#e0f2fe]">
                  <div className="font-semibold text-white">{user.displayName}</div>
                  <div className="text-xs text-[#fde68a]">
                    {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={busy}
                  className="min-h-[44px] px-4 rounded-md border border-[#93c5fd] text-white text-sm font-medium hover:bg-[#084c99]"
                >
                  Keluar
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="block text-center min-h-[44px] leading-[44px] rounded-md bg-[#c2410c] hover:bg-[#9a3412] text-white text-sm font-semibold"
              >
                Masuk
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

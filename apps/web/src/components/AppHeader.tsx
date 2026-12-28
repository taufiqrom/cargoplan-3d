"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SessionUser } from "@/lib/types";

const NAV_ITEMS: Array<{ href: string; label: string; adminOnly?: boolean }> = [
  { href: "/", label: "Ringkasan" },
  { href: "/database", label: "Master Barang" },
  { href: "/planning", label: "Perencanaan 3D" },
  { href: "/report", label: "Laporan & Checklist" },
  { href: "/users", label: "Akses & User", adminOnly: true },
];

export function AppHeader({ initialUser }: { initialUser: SessionUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const user = initialUser;
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === "ADMIN");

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
    <header className="sticky top-0 z-40 bg-[#161616] text-white border-b-2 border-[#c2410c]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 lg:gap-8 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-3 font-semibold tracking-tight text-sm whitespace-nowrap min-h-[44px] pr-2"
          >
            <span className="w-8 h-8 bg-[#262626] border border-[#525252] flex items-center justify-center shrink-0">
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
              >
                <rect x="2" y="5" width="20" height="14" stroke="#FFFFFF" strokeWidth="2" />
                <line x1="7" y1="5" x2="7" y2="19" stroke="#C2410C" strokeWidth="2.5" />
                <line x1="12" y1="5" x2="12" y2="19" stroke="#C6C6C6" strokeWidth="1.5" />
                <line x1="17" y1="5" x2="17" y2="19" stroke="#C6C6C6" strokeWidth="1.5" />
              </svg>
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-sm font-semibold tracking-tight text-white">CargoPlan 3D</span>
              <span className="text-[10px] font-mono-num text-[#c6c6c6] mt-0.5 tracking-wide">
                TMS / LOAD PLAN
              </span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center">
            {visibleNavItems.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`px-4 h-14 flex items-center text-sm font-medium border-b-2 transition-colors ${
                    active
                      ? "bg-[#262626] border-[#c2410c] text-white"
                      : "border-transparent text-[#c6c6c6] hover:text-white hover:bg-[#262626]"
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
              <div className="text-right leading-tight pr-3 border-r border-[#393939]">
                <div className="font-medium text-white">{user.displayName}</div>
                <div className="text-xs text-[#c6c6c6]">
                  {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={busy}
                className="min-h-[44px] px-4 border border-[#525252] bg-[#161616] text-white hover:bg-[#262626] active:bg-[#393939] disabled:opacity-60 text-sm font-medium transition-colors"
              >
                Keluar
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="min-h-[44px] px-5 bg-[#c2410c] hover:bg-[#9a3412] active:bg-[#7c2d12] text-white flex items-center font-medium transition-colors"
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
          className="md:hidden min-h-[44px] px-3.5 border border-[#525252] bg-[#262626] text-white text-sm font-medium hover:bg-[#393939] transition-colors"
        >
          {menuOpen ? "Tutup" : "Menu"}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-nav"
          aria-label="Navigasi seluler"
          className="md:hidden bg-[#262626] border-t border-[#393939] px-4 py-3 space-y-1"
        >
          {visibleNavItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`block px-3.5 py-2.5 min-h-[44px] text-sm font-medium border-l-2 transition-colors ${
                  active
                    ? "bg-[#161616] border-[#c2410c] text-white"
                    : "border-transparent text-[#c6c6c6] hover:bg-[#161616] hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <div className="pt-2.5 mt-2 border-t border-[#393939]">
            {user ? (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-sm text-[#c6c6c6]">
                  <div className="font-medium text-white">{user.displayName}</div>
                  <div className="text-xs text-[#c6c6c6]">
                    {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={busy}
                  className="min-h-[44px] px-4 border border-[#525252] text-white text-sm font-medium hover:bg-[#161616]"
                >
                  Keluar
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="block text-center min-h-[44px] leading-[44px] bg-[#c2410c] hover:bg-[#9a3412] text-white text-sm font-medium"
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

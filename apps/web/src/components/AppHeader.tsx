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
    <header className="sticky top-0 z-40 container-rib-bar text-white border-b-2 border-[#c2410c]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 lg:gap-8 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-3 font-semibold tracking-tight text-base whitespace-nowrap min-h-[44px] pr-2"
          >
            <span className="w-9 h-9 rounded-md bg-[#0f3d22] border border-[#3f8f5e] flex items-center justify-center shrink-0">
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
              <span className="text-[10px] font-mono-num text-[#dcfce7] mt-0.5 tracking-wide">
                CONTAINER LOAD
              </span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1.5">
            {visibleNavItems.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`px-3.5 min-h-[44px] rounded-t-md flex items-center text-sm font-medium border-b-2 transition-colors ${
                    active
                      ? "bg-[#0f3d22] border-[#fde68a] text-white"
                      : "border-transparent text-[#dcfce7] hover:text-white hover:bg-[#0f3d22]/65"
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
              <div className="text-right leading-tight pr-2 border-r border-[#3f8f5e]">
                <div className="font-semibold text-white">{user.displayName}</div>
                <div className="text-xs text-[#fde68a] font-medium">
                  {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={busy}
                className="min-h-[44px] px-4 rounded-md border border-[#6eb889] bg-[#0f3d22] text-white hover:bg-[#0b2e1a] active:bg-[#082414] disabled:opacity-60 text-sm font-medium transition-colors"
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
          className="md:hidden min-h-[44px] px-3.5 rounded-md border border-[#6eb889] bg-[#0f3d22] text-white text-sm font-medium hover:bg-[#0b2e1a] transition-colors"
        >
          {menuOpen ? "Tutup" : "Menu"}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-nav"
          aria-label="Navigasi seluler"
          className="md:hidden bg-[#0f3d22] border-t border-[#3f8f5e]/50 px-4 py-3 space-y-1.5"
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
                className={`block px-3.5 py-2.5 min-h-[44px] rounded-md text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#c2410c] text-white"
                    : "text-[#dcfce7] hover:bg-[#0b2e1a]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <div className="pt-2.5 mt-2 border-t border-[#3f8f5e]/50">
            {user ? (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-sm text-[#dcfce7]">
                  <div className="font-semibold text-white">{user.displayName}</div>
                  <div className="text-xs text-[#fde68a]">
                    {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={busy}
                  className="min-h-[44px] px-4 rounded-md border border-[#6eb889] text-white text-sm font-medium hover:bg-[#0b2e1a]"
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

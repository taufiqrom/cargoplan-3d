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
    <header className="sticky top-0 z-40 container-rib-bar text-white border-b border-[#091c2c]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-semibold tracking-tight text-base whitespace-nowrap min-h-[44px]"
          >
            <svg
              aria-hidden="true"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              className="shrink-0"
            >
              <rect x="2" y="6" width="20" height="12" rx="1" stroke="#FFFFFF" strokeWidth="2" />
              <line x1="7" y1="6" x2="7" y2="18" stroke="#C2410C" strokeWidth="2" />
              <line x1="12" y1="6" x2="12" y2="18" stroke="#FFFFFF" strokeWidth="1.5" />
              <line x1="17" y1="6" x2="17" y2="18" stroke="#FFFFFF" strokeWidth="1.5" />
            </svg>
            <span>CargoPlan 3D</span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`px-3 min-h-[44px] flex items-center text-sm font-medium border-b-2 transition-colors ${
                    active
                      ? "border-[#c2410c] text-white"
                      : "border-transparent text-[#d5dee6] hover:text-white hover:border-[#8ba2b5]"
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
              <div className="text-right leading-tight">
                <div className="font-medium text-white">{user.displayName}</div>
                <div className="text-xs text-[#d5dee6]">
                  {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={busy}
                className="min-h-[44px] px-3.5 rounded border border-[#8ba2b5] text-white hover:bg-[#173f61] active:bg-[#0b2236] disabled:opacity-60 text-sm font-medium"
              >
                Keluar
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="min-h-[44px] px-4 rounded bg-[#c2410c] hover:bg-[#9a3412] text-white flex items-center font-medium"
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
          className="md:hidden min-h-[44px] px-3 rounded border border-[#8ba2b5] text-white text-sm font-medium hover:bg-[#173f61]"
        >
          {menuOpen ? "Tutup" : "Menu"}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-nav"
          aria-label="Navigasi seluler"
          className="md:hidden bg-[#0f2d46] border-t border-[#264b6b] px-4 py-3 space-y-1"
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
                className={`block px-3 py-2.5 min-h-[44px] rounded text-sm font-medium ${
                  active
                    ? "bg-[#c2410c] text-white"
                    : "text-[#e2e8f0] hover:bg-[#173f61]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <div className="pt-2 border-t border-[#264b6b]">
            {user ? (
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="text-sm text-[#e2e8f0]">
                  <div className="font-medium text-white">{user.displayName}</div>
                  <div className="text-xs">
                    {user.role === "ADMIN" ? "Admin" : "Operator Gudang"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={busy}
                  className="min-h-[44px] px-4 rounded border border-[#8ba2b5] text-white text-sm font-medium"
                >
                  Keluar
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="block text-center min-h-[44px] leading-[44px] rounded bg-[#c2410c] text-white text-sm font-medium"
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

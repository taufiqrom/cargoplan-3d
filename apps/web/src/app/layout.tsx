import type { Metadata } from "next";
import { IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser } from "@/lib/auth";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CargoPlan 3D | Optimasi Muatan Kontainer",
  description:
    "Aplikasi perencanaan, optimasi 3D bin packing, dan panduan penataan muatan kontainer berbasis PostgreSQL 19 dan Rust.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getSessionUser();

  return (
    <html lang="id" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen antialiased flex flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[#14532d] focus:text-white focus:px-4 focus:py-2 focus:rounded-md"
        >
          Lewati ke konten utama
        </a>
        {user && <AppHeader initialUser={user} />}
        <main
          id="main-content"
          className={
            user
              ? "flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8"
              : "flex-1 w-full flex items-center justify-center px-4 sm:px-6 py-8"
          }
        >
          {children}
        </main>
        {user && (
          <footer className="border-t border-[#bdd6c5] bg-white text-[#475569] text-xs py-4 px-4 sm:px-6 lg:px-8">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#14532d]">CargoPlan 3D</span>
                <span className="text-[#94a3b8]">|</span>
                <span>Konsol perencanaan dan panduan penataan muatan kontainer</span>
              </div>
              <span className="font-mono-num text-[#334155]">
                Solver: Rust BRKGA + EMS (mm integer)
              </span>
            </div>
          </footer>
        )}
      </body>
    </html>
  );
}

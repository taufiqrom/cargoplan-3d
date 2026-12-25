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
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[#0f2d46] focus:text-white focus:px-4 focus:py-2 focus:rounded"
        >
          Lewati ke konten utama
        </a>
        <AppHeader initialUser={user} />
        <main id="main-content" className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
          {children}
        </main>
        <footer className="border-t border-[#cfd5dc] bg-white text-[#4b5560] text-xs py-3 px-4 sm:px-6">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>CargoPlan 3D, konsol perencanaan muatan kontainer.</span>
            <span className="font-mono-num">Solver: Rust BRKGA + EMS (mm integer)</span>
          </div>
        </footer>
      </body>
    </html>
  );
}

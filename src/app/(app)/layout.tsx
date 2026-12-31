import type { Metadata } from "next";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { AppShell } from "@/components/uangku/app-shell";
import { DASHBOARD_ENDPOINT } from "@/lib/site";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** Kerangka bersama: tetap terpasang saat pindah halaman, jadi tidak memuat ulang. */
export default function AppLayout({ children }: { children: ReactNode }) {
  preload(DASHBOARD_ENDPOINT, { as: "fetch", crossOrigin: "anonymous" });
  return <AppShell>{children}</AppShell>;
}

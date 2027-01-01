import type { Metadata, Viewport } from "next";
import { Fredoka, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fredoka",
  display: "swap",
  preload: false,
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#FFD54F",
  width: "device-width",
  initialScale: 1,
};

/** Dasar untuk semua halaman. Halaman publik menambah miliknya lewat `pageMetadata`. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "UangKU",
  title: { default: "UangKU", template: "%s | UangKU" },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "UangKU",
    statusBarStyle: "black-translucent",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      className={`dark ${fredoka.variable} ${plusJakartaSans.variable}`}
      data-theme="dark"
      lang="id"
    >
      <body className="bg-plus-grid text-cream selection:bg-kuning selection:text-ink min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}

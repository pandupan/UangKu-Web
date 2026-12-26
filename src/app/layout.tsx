import type { Metadata } from "next";
import { Fredoka, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fredoka",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UangKU — Catatan Keuangan Pribadi & Pasangan",
  description:
    "Aplikasi pencatatan keuangan pribadi dan pasangan berbahasa Indonesia berbasis catatan suara AI, multi-dompet, hutang-piutang, dan ruang pasangan.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      className={`dark ${fredoka.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
      data-theme="dark"
      lang="id"
    >
      <body className="bg-plus-grid min-h-screen text-[#FAF8F4] antialiased selection:bg-[#FFD54F] selection:text-[#111111]">
        {children}
      </body>
    </html>
  );
}

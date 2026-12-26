import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "UangKU — Catatan Keuangan Pribadi & Pasangan",
  description:
    "Aplikasi pencatatan keuangan pribadi dan pasangan berbahasa Indonesia berbasis catatan suara AI, multi-dompet, hutang-piutang, dan ruang pasangan.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#161618] text-[#FAF8F5] antialiased">
        {children}
      </body>
    </html>
  );
}

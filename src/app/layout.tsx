import type { Metadata, Viewport } from "next";
import { Fredoka, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const DEFAULT_SITE_URL = "https://uangku-web.uangku-pandupan.workers.dev";
const TRAILING_SLASHES_REGEX = /\/+$/u;

function resolveSiteUrl(): string {
  const candidate = (process.env.BETTER_AUTH_URL || DEFAULT_SITE_URL)
    .trim()
    .replace(TRAILING_SLASHES_REGEX, "");
  try {
    return new URL(candidate).origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

const SITE_URL = resolveSiteUrl();

const SITE_DESCRIPTION =
  "Aplikasi pencatatan keuangan pribadi dan pasangan berbahasa Indonesia lewat catatan suara, multi-dompet, hutang piutang, ruang pasangan, teman, dan laporan PDF.";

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

export const viewport: Viewport = {
  themeColor: "#FFD54F",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "UangKU",
  title: {
    default: "UangKU: Catatan Keuangan Pribadi & Pasangan",
    template: "%s | UangKU",
  },
  description: SITE_DESCRIPTION,
  keywords: [
    "aplikasi pencatatan keuangan",
    "keuangan pasangan",
    "catat keuangan pakai suara",
    "hutang piutang",
    "patungan",
    "multi dompet Indonesia",
    "laporan keuangan PDF",
    "pencatat uang harian",
    "UangKU",
  ],
  alternates: {
    canonical: "/",
  },
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: SITE_URL,
    siteName: "UangKU",
    title: "UangKU: Catatan Keuangan Pribadi & Pasangan",
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "UangKU: Catat keuangan semudah ngobrol.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "UangKU: Catatan Keuangan Pribadi & Pasangan",
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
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
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "UangKU",
      description: SITE_DESCRIPTION,
      inLanguage: "id",
      publisher: {
        "@id": `${SITE_URL}/#organization`,
      },
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "UangKU",
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/icon-512.png`,
        width: 512,
        height: 512,
      },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#app`,
      name: "UangKU",
      url: SITE_URL,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      inLanguage: "id",
      description: SITE_DESCRIPTION,
      image: `${SITE_URL}/og-image.png`,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "IDR",
      },
      featureList: [
        "Catatan suara berbahasa Indonesia dengan Kartu Konfirmasi",
        "Multi-dompet tunai, bank, e-wallet, dan sekuritas Indonesia",
        "Pencatatan hutang dan piutang dengan lampiran bukti opsional",
        "Ruang Pasangan dengan Dompet Bersama, Patungan, dan bayar masing-masing",
        "Pertemanan lewat kode unik dan QR Code",
        "Anggaran bulanan per kategori",
        "Ekspor laporan PDF, CSV, dan JSON serta rekap email",
      ],
    },
  ],
};

const JSON_LD_HTML = JSON.stringify(structuredData).replaceAll("<", "\\u003c");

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
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Static JSON-LD structured data with "<" escaped per Next.js docs
          dangerouslySetInnerHTML={{ __html: JSON_LD_HTML }}
          type="application/ld+json"
        />
        {children}
      </body>
    </html>
  );
}

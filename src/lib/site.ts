import type { Metadata } from "next";

/**
 * Alamat resmi situs. Sengaja tetap (bukan dari env) karena halaman publik
 * dirender saat build, dan canonical/sitemap tidak boleh ikut berisi localhost.
 */
export const SITE_URL = "https://uangku.pandupangestu.my.id";

/** Dipakai kerangka aplikasi, dan dimuat lebih awal oleh layout `(app)`. */
export const DASHBOARD_ENDPOINT = "/api/dashboard";

/** Endpoint redirect dinamis ke APK Android terbaru di GitHub Releases. */
export const ANDROID_DOWNLOAD_PATH = "/api/download/android";

/** Halaman rilis terbaru dan daftar semua rilis APK Android. */
export const ANDROID_RELEASES_URL =
  "https://github.com/pandupan/Uangku-App/releases/latest";
export const ANDROID_ALL_RELEASES_URL =
  "https://github.com/pandupan/Uangku-App/releases";

/** Halaman yang butuh akun. Halaman baru tingkat pertama perlu ditambahkan di sini. */
export const APP_PATHS = [
  "/dashboard",
  "/summary",
  "/budgets",
  "/transactions",
  "/recurring",
  "/wallets",
  "/categories",
  "/friends",
  "/couple",
  "/settings",
];

/** Halaman publik yang boleh muncul di mesin pencari. Ubah tanggalnya saat isinya berubah. */
export const PUBLIC_PAGES = [
  { path: "/", updated: "2026-12-31" },
  { path: "/register", updated: "2026-12-31" },
  { path: "/login", updated: "2026-12-31" },
];

function isAppPath(pathname: string): boolean {
  return APP_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

/**
 * Tujuan setelah masuk. Hanya halaman aplikasi yang diterima, supaya tautan masuk
 * tidak bisa dipakai untuk mengirim orang ke situs lain.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (next?.startsWith("/") && URL.canParse(next, SITE_URL)) {
    const url = new URL(next, SITE_URL);
    if (url.origin === SITE_URL && isAppPath(url.pathname)) {
      return url.pathname + url.search;
    }
  }
  return "/dashboard";
}

/** `/login`, dengan `next` bila tujuannya bukan Beranda (misalnya tautan undangan). */
export function withNext(path: string, next: string | null | undefined) {
  const target = safeNextPath(next);
  return target === "/dashboard"
    ? path
    : `${path}?next=${encodeURIComponent(target)}`;
}

/** Judul, deskripsi, canonical, dan kartu pratinjau untuk satu halaman publik. */
export function pageMetadata({
  description,
  index = true,
  path,
  title,
}: {
  description: string;
  index?: boolean;
  path: string;
  title: string;
}): Metadata {
  const images = [
    {
      url: "/og-image.png?v=2",
      width: 1200,
      height: 630,
      alt: "UangKU: catat uang harian, semudah cerita ke teman",
    },
  ];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    robots: { index, follow: true, "max-image-preview": "large" },
    openGraph: {
      type: "website",
      locale: "id_ID",
      siteName: "UangKU",
      url: path,
      title,
      description,
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

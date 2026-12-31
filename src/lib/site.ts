/**
 * Alamat resmi situs. Sengaja tetap (bukan dari env) karena halaman publik
 * dirender saat build, dan canonical/sitemap tidak boleh ikut berisi localhost.
 */
export const SITE_URL = "https://uangku-web.uangku-pandupan.workers.dev";

/** Dipakai kerangka aplikasi, dan dimuat lebih awal oleh layout `(app)`. */
export const DASHBOARD_ENDPOINT = "/api/dashboard";

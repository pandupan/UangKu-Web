import type { MetadataRoute } from "next";
import { APP_PATHS, SITE_URL } from "@/lib/site";

/** Perayap yang tidak menampilkan hasil pencarian biasa, jadi tidak perlu membaca `noindex`. */
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "PerplexityBot",
  "Google-Extended",
];

/**
 * Halaman aplikasi sudah bertanda `noindex`. Google dan Bing harus tetap boleh
 * membukanya: bila dilarang di sini, tandanya tidak terbaca dan alamatnya
 * (misalnya tautan undangan yang dibagikan) malah bisa muncul di pencarian.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: ["Googlebot", "Bingbot"], allow: "/", disallow: "/api/" },
      {
        userAgent: ["*", ...AI_CRAWLERS],
        allow: "/",
        disallow: ["/api/", "/mulai", "/reset-password", ...APP_PATHS],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

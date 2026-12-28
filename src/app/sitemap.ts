import type { MetadataRoute } from "next";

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

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = resolveSiteUrl();
  const lastModified = new Date("2026-12-28T00:00:00.000Z");

  return [
    {
      url: `${siteUrl}/`,
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${siteUrl}/register`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${siteUrl}/login`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${siteUrl}/forgot-password`,
      lastModified,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}

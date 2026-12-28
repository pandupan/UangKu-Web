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

const PUBLIC_ALLOW_PATHS = [
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/llms.txt",
  "/llms-full.txt",
  "/og-image.png",
  "/icon-192.png",
  "/icon-512.png",
];

const PRIVATE_DISALLOW_PATHS = [
  "/dashboard",
  "/wallets",
  "/transactions",
  "/couple",
  "/friends",
  "/settings",
  "/reset-password",
  "/api/",
];

const AI_SEARCH_CRAWLERS = [
  "OAI-SearchBot",
  "GPTBot",
  "PerplexityBot",
  "ClaudeBot",
  "Google-Extended",
];

export default function robots(): MetadataRoute.Robots {
  const siteUrl = resolveSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: PUBLIC_ALLOW_PATHS,
        disallow: PRIVATE_DISALLOW_PATHS,
      },
      ...AI_SEARCH_CRAWLERS.map((userAgent) => ({
        userAgent,
        allow: PUBLIC_ALLOW_PATHS,
        disallow: PRIVATE_DISALLOW_PATHS,
      })),
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}

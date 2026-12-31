import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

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
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}

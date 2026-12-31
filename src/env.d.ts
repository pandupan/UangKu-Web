/**
 * Secret yang disetel lewat `.dev.vars` (lokal) atau `wrangler secret put` (produksi).
 * Binding lain dibuat otomatis oleh `bun run cf-typegen`.
 */
// biome-ignore lint/style/noNamespace: wrangler menggabungkan deklarasi ini lewat namespace Cloudflare
declare namespace Cloudflare {
  interface Env {
    BETTER_AUTH_SECRET: string;
    BETTER_AUTH_URL: string;
    EMAIL_FROM?: string;
    GOOGLE_AI_STUDIO_API_KEY?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    RESEND_API_KEY?: string;
  }
}

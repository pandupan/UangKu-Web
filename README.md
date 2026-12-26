# UangKU

**UangKU** adalah aplikasi web pencatatan keuangan pribadi dan pasangan berbahasa Indonesia (mata uang **IDR / Rupiah** bilangan bulat tanpa desimal, 100% manual & suara tanpa integrasi rekening bank).

- **Catatan Suara AI 2-Tahap**: Cloudflare Workers AI Whisper STT (ephemeral di memori) → Google Gemini 2.5 Flash Structured Output → **Kartu Konfirmasi** (edit inline sebelum simpan, tidak pernah auto-save).
- **Multi-Dompet, Arus Kas & Anggaran**: Tunai, Bank, E-Wallet, dan Dompet Bersama; Transfer antar Dompet tanpa hitung ganda; batas Anggaran bulanan per Kategori.
- **Hutang & Piutang (ADR 0005)**: Piutang mengurangi Dompet saat dicatat dan menambah saat `Lunas`; Hutang tidak mengubah Dompet saat dicatat dan mengurangi saat `Lunas`.
- **Ruang Pasangan Hybrid & Patungan**: Kode undangan 8 karakter, toggle _Bagikan ke Pasangan_ per Dompet pribadi, Patungan 50/50 atau porsi kustom tanpa hitung ganda, **Konfirmasi Pelunasan** dua arah + Lampiran Bukti opsional, serta **Arsip Ruang Pasangan** baca-saja saat Unpair.

## Design & Documentation

- **Stitch Canvas**: [UangKU Design Project](https://stitch.google.com/projects/317733438965334402)
- **Design System**: [DESIGN.md](DESIGN.md) (playful neo-brutalist dark sticker aesthetic + affectUI MIT components)
- **Product Requirements**: [docs/PRD.md](docs/PRD.md)
- **Domain Glossary**: [GLOSSARY.md](GLOSSARY.md)
- **Architecture Decision Records**: [docs/adr/](docs/adr/)

## Tech Stack

| Layer                     | Technology                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| Framework                 | Next.js App Router on **vinext** (`@vinext/cloudflare`, Vite 8)                                          |
| Runtime & Package Manager | **Bun** + Cloudflare Workers (`workerd`, `nodejs_compat`)                                                |
| Database                  | **Cloudflare D1** + **Prisma v7 (`7.10.1`)** (`@prisma/adapter-d1`)                                      |
| Auth                      | **Better Auth** (Email/Password, HTTP-only cookie sessions, per-request D1)                              |
| Voice AI Pipeline         | **Cloudflare Workers AI** (`@cf/openai/whisper-large-v3-turbo`) + **Gemini 2.5 Flash** (`@google/genai`) |
| Attachments               | **Cloudflare R2** (optional) with automatic **D1 `FileAttachment`** fallback                             |
| UI & Styling              | **Tailwind CSS v4**, **affectUI** (MIT), **Lucide Icons**                                                |
| Code Quality & Testing    | **Ultracite (Biome)**, **TypeScript**, **Bun Test**, **Playwright E2E**                                  |

## Local Development

1. **Install dependencies**:

   ```bash
   bun install
   ```

2. **Create `.dev.vars` from `.env.example`** and fill in your secrets (`GOOGLE_AI_STUDIO_API_KEY`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`):

   ```bash
   cp .env.example .dev.vars
   ```

3. **Generate Prisma client & apply local Cloudflare D1 migrations**:

   ```bash
   bun run db:generate
   bun run db:migrate:local
   ```

4. **Start the local development server** (`vinext` + local `workerd` / Miniflare):

   ```bash
   bun run dev
   ```

   _(To run on port `3000`, pass `bun run dev -- --port 3000 --strictPort`.)_

## Testing & Quality Checks

```bash
bun test              # Unit tests (accounting invariants, API schemas/helpers, voice pipeline)
bun run test:e2e      # Full Playwright E2E suite (Journeys 1–6 against live local vinext + D1 + Gemini)
bun run lint          # Ultracite / Biome lint & format check
bun run typecheck     # Strict TypeScript check (tsc --noEmit)
bun run build         # Production RSC + SSR + Client bundle for Cloudflare Workers
```

> First-time Playwright setup: `bunx playwright install chromium`.

## Deploying to Cloudflare Workers

1. **Authenticate with Cloudflare**:

   ```bash
   bunx wrangler login
   ```

2. **Apply D1 migrations to the remote database**:

   ```bash
   bun run db:migrate:remote
   ```

3. **Build and deploy the Worker**:

   ```bash
   bun run build
   bun run deploy
   # or directly with Wrangler using the generated Worker config:
   bunx wrangler deploy --config dist/server/wrangler.json
   ```

4. **Upload production Worker secrets** (never commit `.dev.vars`):

   ```bash
   bunx wrangler secret bulk .dev.vars --config dist/server/wrangler.json
   ```

   _(Make sure `BETTER_AUTH_URL` points to your deployed `https://*.workers.dev` or custom domain.)_

5. **Optional — Enable Cloudflare R2 for image attachments**:
   By default, top-level `r2_buckets` in [`wrangler.jsonc`](wrangler.jsonc) is commented out and [`src/lib/storage.ts`](src/lib/storage.ts) automatically stores optional avatars, receipts, and settlement proofs in D1 (`FileAttachment`, up to 2 MB). Once R2 is enabled on your Cloudflare account:
   - Create the bucket: `bunx wrangler r2 bucket create uangku-storage`
   - Uncomment top-level `r2_buckets` in `wrangler.jsonc`
   - Re-run `bun run cf-typegen && bun run build && bun run deploy`

# UangKU Agent Guide

UangKU is an Indonesian personal and couple finance web app (integer IDR, zero decimals, manual and voice-note entry with no bank integrations) running on Cloudflare Workers.

## Context Pointers

- `GLOSSARY.md`: Read before writing UI copy, labels, schema fields, or domain helpers so canonical Bahasa Indonesia terms (**Dompet**, **Transaksi**, **Patungan**, **Piutang**, **Hutang**, **Konfirmasi Pelunasan**, **Ruang Pasangan**) match the product vocabulary.
- `docs/PRD.md`: Read when checking feature scope, user flows, or acceptance criteria.
- `docs/adr/0001-two-stage-voice-pipeline.md`: Read before touching `/api/voice/*` or audio handling (Workers AI Whisper STT -> Gemini Flash LLM; audio is ephemeral).
- `docs/adr/0002-prisma-v7-with-cloudflare-d1.md`: Read before editing `prisma/schema.prisma`, `migrations/`, or database queries (Prisma v7 owns the schema and Better Auth; API code uses D1 directly, see ADR 0008).
- `docs/adr/0003-better-auth-on-cloudflare-d1.md`: Read before editing auth routes or `src/lib/auth.ts` (per-request instantiation, `transaction: false`).
- `docs/adr/0004-nextjs-runtime-vinext-on-workers.md`: Read before editing build, routing, or Wrangler config (`vinext` on `workerd`).
- `docs/adr/0005-debt-and-split-accounting-model.md`: Read before touching balance math, debt/receivable settlement, `Patungan`, or `EACH_PAYS`.
- `docs/adr/0008-fewer-database-trips-and-short-ai-prompts.md`: Read before writing database queries in API code, or changing the voice and receipt prompts or models.
- `DESIGN.md`: Read before styling or adding screens (what goes first on a screen, color tokens, parts, shared components).
- `docs/email-setup.md`: Read before changing transactional email, Resend config, Cron recaps, or `env.EMAIL` binding.

## Architecture & Invariants

- **Android app**: `pandupan/uangku-app` calls the same `/api/*` routes and old versions stay installed. Add response fields freely, but do not rename or remove them. `e2e/android.spec.ts` guards this.
- **Runtime**: Next.js App Router on `vinext` deployed to Cloudflare Workers (`workerd`, `nodejs_compat`). `worker/index.ts` exports both `fetch` and `scheduled` (Cron Triggers `0 12 * * SUN` weekly, `0 1 1 * *` monthly).
- **Database**: Cloudflare D1 (`uangku-db`) with Prisma v7 (`7.10.1`) and `@prisma/adapter-d1`. Prisma serves the schema, migrations, Better Auth, and the seed script. API code uses raw SQL through `src/lib/d1.ts`: `readAll` for reads in one trip, `writeAll` for writes that succeed or fail together, and `walletDeltaStatements` for every balance change. D1 has no interactive transactions.
- **Auth**: Better Auth is instantiated per request against `env.DB` with `transaction: false` and HTTP-only session cookies.
- **Accounting (ADR 0005)**: Store and compute all IDR amounts as integer Rupiah. `TRANSFER` moves funds without counting as income or expense. `RECEIVABLE` deducts from the lender's wallet on create and credits on `SETTLED`; `DEBT` leaves wallets unchanged on create and deducts on `SETTLED`. `Patungan` creates paired `RECEIVABLE`/`DEBT` records resolved via two-way `Konfirmasi Pelunasan` while counting the shared expense once. `EACH_PAYS` deducts both partners' wallets directly with zero debt.
- **Storage**: Optional receipts, settlement proofs, avatars, and custom wallet icons use Cloudflare R2 (`uangku-storage` via `STORAGE` binding) with D1 fallback. Keep voice audio in memory only.
- **Email Quota Protection**: `isNonDeliverableTestEmail` in `src/lib/email.ts` skips RFC 2606 domains (`.test`, `.example`, `.invalid`, `.localhost`, `example.com`, `example.org`, `example.net`) before calling Resend or Cloudflare Email. Scheduled Cron recaps (`sendScheduledRecaps` in `src/lib/recap.ts`) use `skipIfEmpty: true` so idle users consume zero quota.
- **Secrets**: Keep `.dev.vars` unread, unprinted, and uncommitted. Document variable names only via `.env.example`.

## UI Conventions

- Use the shared components in `src/components/uangku/` listed in `DESIGN.md` (`Sheet`, `AmountField`, `ChipGroup`, `ConfirmSheet`, `PhotoButton`, `WalletIcon`, and so on). Use `StickerSelect` and `StickerDatePicker` instead of native `<select>` and `<input type="date">`.
- Write warm, plain Bahasa Indonesia UI copy and email templates with zero em dashes (`—`) and no internal AI or engineering jargon.
- Add stable `data-testid` attributes to interactive buttons, inputs, banners, and cards to support Playwright E2E tests in `e2e/`.

## Deployment Conventions

- Host future Cloudflare Worker deployments for this account on Custom Domains under `*.pandupangestu.my.id` (for example `uangku.pandupangestu.my.id` and `sumping.pandupangestu.my.id`). Keep Vercel `@`/`www`, Google verification, and Resend DNS records in DNS-only mode.

## Commands

```bash
bun test                  # Unit tests (accounting, API routes, voice pipeline)
bun run lint              # Ultracite / Biome lint & format check
bun run typecheck         # TypeScript check (tsc --noEmit)
bun run build             # Production vinext bundle
bun run test:e2e          # Playwright E2E suite, desktop and phone (E2E_BASE_URL tests a running server)
bun scripts/voice-eval/run.ts   # Voice accuracy, local parser only; add model names to use the Gemini quota
bun run cf-typegen        # Regenerate worker-configuration.d.ts from wrangler.jsonc
bun run db:migrate:local  # Apply D1 migrations locally
```

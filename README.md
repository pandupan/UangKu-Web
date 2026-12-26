# UangKU

**UangKU** adalah aplikasi web pencatatan keuangan pribadi dan pasangan berbahasa Indonesia (mata uang **IDR / Rupiah** bilangan bulat tanpa desimal, 100% manual dan catatan suara tanpa perlu hubungkan rekening bank).

## Fitur Utama (v2)

- **Catatan Suara Tanpa Ribet**: Rekam suara singkat atau ketik kalimat sehari-hari Bahasa Indonesia (mendukung beberapa transaksi sekaligus serta mode _Bayar Masing-Masing_ pasangan), lalu cek dan ubah semua rincian di **Kartu Konfirmasi** sebelum disimpan (tidak pernah auto-save).
- **Multi-Dompet, Ikon Merek & Investasi**: Tunai, Bank (`BCA`, `Mandiri`, `BRI`, `BNI`, `BSI`, `Jago`, `SeaBank`, dll.), E-Wallet (`GoPay`, `OVO`, `DANA`, `ShopeePay`, `LinkAja`), **Sekuritas / Investasi** (`Bibit`, `Stockbit`, `Ajaib`, `Bareksa`, `Pluang`, `IPOT`), Dompet Bersama, hingga unggah foto ikon kustom sendiri.
- **Arus Kas, Kalender & Anggaran**: Transfer antar Dompet tanpa hitung ganda, pemilih tanggal kalender Bahasa Indonesia (_Hari ini_, _Kemarin_, atau tanggal lampau), serta batas Anggaran bulanan per Kategori.
- **Hutang & Piutang (ADR 0005)**: Piutang mengurangi Dompet saat dicatat dan menambah saat `Lunas`; Hutang tidak mengubah Dompet saat dicatat dan mengurangi saat `Lunas`.
- **Ruang Pasangan Hybrid**: Menu `Pasangan` otomatis tersembunyi saat dipakai sendiri (tersedia di bagian bawah Beranda & Pengaturan). Saat berpasangan, dukung **Bayar Masing-Masing (`EACH_PAYS`)** yang langsung memotong dompet kedua pihak tanpa hutang, **Patungan Talangan** 50/50 atau porsi kustom dengan **Konfirmasi Pelunasan** dua arah + foto bukti, serta **Arsip Ruang Pasangan** baca-saja saat Unpair.
- **Ekspor Data & Rekap Email Otomatis**: Unduh riwayat transaksi **Per Bulan**, **Per Periode**, atau **Keseluruhan** dalam format **CSV (UTF-8 BOM untuk Excel / Google Sheets)** maupun **JSON**, plus kirim & jadwalkan **Rekap Mingguan & Bulanan** ke email melalui Resend + Cloudflare Cron Triggers.
- **Autentikasi Google OAuth & Pemulihan Akun**: Daftar/masuk lewat Email atau Google OAuth, hubungkan akun Google dari halaman Pengaturan, verifikasi email, dan lupa kata sandi.

## Design & Documentation

- **Stitch Canvas**: [UangKU Design Project](https://stitch.google.com/projects/317733438965334402)
- **Design System**: [DESIGN.md](DESIGN.md)
- **Product Requirements**: [docs/PRD.md](docs/PRD.md)
- **Domain Glossary**: [GLOSSARY.md](GLOSSARY.md)
- **Architecture Decision Records**: [docs/adr/](docs/adr/)

## Tech Stack

| Layer                      | Technology                                                                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework                  | Next.js App Router on **vinext** (`@vinext/cloudflare`, Vite 8)                                                                                             |
| Runtime & Package Manager  | **Bun** + Cloudflare Workers (`workerd`, `nodejs_compat`, custom `worker/index.ts` for `fetch` + `scheduled`)                                               |
| Database                   | **Cloudflare D1** (`uangku-db`) + **Prisma v7 (`7.10.1`)** (`@prisma/adapter-d1`)                                                                           |
| Object Storage             | **Cloudflare R2** (`uangku-storage` via `STORAGE` binding) with automatic D1 `FileAttachment` fallback                                                      |
| Auth                       | **Better Auth** (Email/Password, Google OAuth + account linking, email verification, password reset)                                                        |
| Voice Pipeline             | **Cloudflare Workers AI** (`@cf/openai/whisper-large-v3-turbo`, ephemeral in-memory) + **Gemini 2.5 Flash** (`@google/genai`)                               |
| Transactional Email & Cron | **Resend** REST API (Cloudflare Email Service ready) + Cloudflare Cron Triggers (`0 12 * * SUN` weekly, `0 1 1 * *` monthly)                                |
| UI & Motion                | **Tailwind CSS v4**, custom Pelesir sticker primitives (`StickerSelect`, `StickerDatePicker`, `FloatingFab`, `WalletIcon`), `transitions-dev` motion tokens |
| Code Quality & Testing     | **Ultracite (Biome)**, **TypeScript**, **Bun Test**, **Playwright E2E**                                                                                     |

## Local Development

1. **Install dependencies**:

   ```bash
   bun install
   ```

2. **Create `.dev.vars` from `.env.example`** and fill in your credentials (`GOOGLE_AI_STUDIO_API_KEY`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`):

   ```bash
   cp .env.example .dev.vars
   ```

3. **Configure Google OAuth Authorized Redirect URIs** in Google Cloud Console:
   - Local dev: `http://localhost:3000/api/auth/callback/google` (or `http://localhost:5173/api/auth/callback/google`)
   - Production: `https://uangku-web.uangku-pandupan.workers.dev/api/auth/callback/google`

4. **Generate Prisma client & apply local Cloudflare D1 migrations**:

   ```bash
   bun run db:generate
   bun run db:migrate:local
   ```

5. **Start the local development server** (`vinext` + local `workerd` / Miniflare):

   ```bash
   bun run dev
   ```

   _(To run on port `3000`, pass `bun run dev -- --port 3000 --strictPort`.)_

## Testing & Quality Checks

```bash
bun test              # Unit tests (accounting invariants, EACH_PAYS, export, email/cron, voice pipeline)
bun run test:e2e      # Comprehensive Playwright E2E suite (Desktop 1440x900 & Mobile 390x844)
bun run lint          # Ultracite / Biome lint & format check
bun run typecheck     # Strict TypeScript check (tsc --noEmit)
bun run build         # Production RSC + SSR + Client + Cron Worker bundle
```

> First-time Playwright setup: `bunx playwright install chromium`.

## Deploying to Cloudflare Workers

1. **Authenticate with Cloudflare**:

   ```bash
   bunx wrangler login
   ```

2. **Ensure Cloudflare R2 bucket `uangku-storage` exists** (referenced by `wrangler.jsonc` `STORAGE` binding):

   ```bash
   bunx wrangler r2 bucket create uangku-storage
   ```

3. **Apply D1 migrations to the remote database** (`0001_init.sql` & `0002_v2_features.sql`):

   ```bash
   bun run db:migrate:remote
   ```

4. **Upload production Worker secrets** (never commit `.dev.vars`; ensure `BETTER_AUTH_URL` points to `https://uangku-web.uangku-pandupan.workers.dev`):

   ```bash
   bunx wrangler secret put GOOGLE_AI_STUDIO_API_KEY
   bunx wrangler secret put BETTER_AUTH_SECRET
   bunx wrangler secret put BETTER_AUTH_URL
   bunx wrangler secret put GOOGLE_CLIENT_ID
   bunx wrangler secret put GOOGLE_CLIENT_SECRET
   bunx wrangler secret put RESEND_API_KEY
   bunx wrangler secret put EMAIL_FROM
   ```

5. **Build and deploy the Worker** (includes R2 `uangku-storage`, D1 `uangku-db`, Workers AI, and Cron Triggers `0 12 * * SUN` & `0 1 1 * *`):

   ```bash
   bun run build
   bunx wrangler deploy
   ```

6. **Verify live deployment health**:

   `GET https://uangku-web.uangku-pandupan.workers.dev/api/health` returns `bindings: { db: true, ai: true, storage: true }`.

## Demo / Test Accounts (Live Deployment)

The live deployment is seeded with 2 realistic **unpaired** accounts so you can test personal finance, couple pairing, _Bayar Masing-Masing_ (`EACH_PAYS`), and Patungan end-to-end:

| Account | Name         | Email              | Seeded Wallets                                                      | Status   |
| ------- | ------------ | ------------------ | ------------------------------------------------------------------- | -------- |
| Akun 1  | Andi Pratama | `andi@uangku.test` | `Tunai`, `BCA` (Bank), `GoPay` (E-Wallet), `Bibit` (Sekuritas)      | Unpaired |
| Akun 2  | Sari Dewi    | `sari@uangku.test` | `Tunai`, `Mandiri` (Bank), `OVO` (E-Wallet), `Stockbit` (Sekuritas) | Unpaired |

_(Demo password for both test accounts is `Uangku123!`.)_

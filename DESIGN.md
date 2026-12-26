---
name: "UangKU — Playful Dark Neo-Brutalist Sticker Design System"
description: "Playful Indonesian dark neo-brutalist sticker aesthetic with thick #111111 outlines, hard offset shadows, geometric night-sky textures, and affectUI human-in-the-loop AI pipeline patterns for UangKU."
---

## Overview

UangKU is a personal and couple finance web application in Bahasa Indonesia (`IDR` / `Rp` integer currency, zero decimals). Its visual language blends a **playful Indonesian dark neo-brutalist sticker aesthetic**—inspired by tactile travel stickers, batik/kawung geometry, and comic night-sky scenes—with **affectUI-inspired AI transparency and human-in-the-loop confirmation patterns**.

The interface feels like arranging crisp, die-cut vinyl stickers on a dark architectural desk mat:
- **Dark Textured Canvases**: Deep charcoal `#161618` with a subtle `+`-grid pattern, dotted plum night sky `#372c44` for atmospheric headers, and topographic navy `#1e1c36` for grounded couple/AI panels.
- **Crisp Neo-Brutalist Sticker Craft**: Every interactive card, pill, and badge uses a `2.5px solid #111111` outline and a hard solid offset shadow (`3px 3px 0 #111111`, zero blurry glow).
- **Floating White Pill Navbar**: A `#FFFFFF` pill bar with `2.5px solid #111111` border, chunky `UangKU` wordmark, 4 navigation links (`Dashboard`, `Transaksi`, `Dompet`, `Ruang Pasangan`), user avatar, and a solid `#111111` black pill primary CTA (`Catat Suara`).
- **Transparent AI Pipeline (affectUI)**: Voice-note processing is never a black box. Users see a 2-stage pipeline trace (`Whisper STT` -> `Gemini LLM` -> `Menunggu Konfirmasi Kamu`), an editable transcript, and an explicit **Kartu Konfirmasi** where balances never change until confirmed.

## Colors

The palette pairs deep nocturnal backgrounds with high-saturation sticker accents and strict `#111111` ink outlines. Every foreground/background pair meets WCAG AA (>= 4.5:1 for text, >= 3:1 for UI shapes).

- **Kuning Batik (`primary`)**: `#FFD54F` — Hero Total Saldo sticker, Piutang badges, 75–99% budget warning, and kawung/batik accent strips. Paired with `#111111` ink.
- **Oranye Bata (`secondary`)**: `#E85D26` — Pengeluaran, over-budget (>=100%) alerts, active voice recording pulse, and diagonal-striped highlight badges. Paired with `#111111` ink.
- **Mint Pastel (`tertiary`)**: `#8AE8A8` — Pemasukan, `Lunas` / `Konfirmasi Terima` actions, healthy (<75%) budget bars, and AI stage completion checks. Paired with `#111111` ink.
- **Plum / Lavender (`accent-plum`)**: `#A78BFA` / `#C4B5FD` — Transfer, Ruang Pasangan couple badges, and AI pipeline accents.
- **Dark Surfaces**: `#161618` (`surface` `+`-grid), `#372c44` (`surface-plum` dotted night sky), `#1e1c36` (`surface-navy` topographic contours), `#222226` (`surface-card`).
- **Sticker Surfaces**: `#FFFFFF` (`surface-sticker` navbar & crisp badges), `#FAF8F4` (`surface-cream` modal & paper cards).

```yaml
colors:
  primary: "#FFD54F"
  on-primary: "#111111"
  secondary: "#E85D26"
  on-secondary: "#111111"
  tertiary: "#8AE8A8"
  on-tertiary: "#111111"
  accent-plum: "#A78BFA"
  on-accent-plum: "#111111"
  accent-plum-soft: "#C4B5FD"
  on-accent-plum-soft: "#111111"
  surface: "#161618"
  on-surface: "#FAF8F4"
  surface-plum: "#372c44"
  on-surface-plum: "#FAF8F4"
  surface-navy: "#1e1c36"
  on-surface-navy: "#FAF8F4"
  surface-card: "#222226"
  on-surface-card: "#FAF8F4"
  surface-sticker: "#FFFFFF"
  on-surface-sticker: "#111111"
  surface-cream: "#FAF8F4"
  on-surface-cream: "#111111"
  ink-black: "#111111"
  on-ink-black: "#FFFFFF"
  outline: "#111111"
  outline-subtle: "#3A3A42"
  muted: "#A8A4B3"
  success: "#8AE8A8"
  on-success: "#111111"
  warning: "#FFD54F"
  on-warning: "#111111"
  error: "#E85D26"
  on-error: "#111111"
```

### CSS Custom Properties (Developer Reference)

```css
:root {
  /* Surfaces */
  --bg-canvas: #161618;
  --bg-plum-sky: #372c44;
  --bg-topo-navy: #1e1c36;
  --bg-card-dark: #222226;
  --bg-sticker-white: #FFFFFF;
  --bg-sticker-cream: #FAF8F4;

  /* Brand & Semantic Accents */
  --color-kuning-batik: #FFD54F;
  --color-oranye-bata: #E85D26;
  --color-mint-pastel: #8AE8A8;
  --color-lavender: #A78BFA;
  --color-lavender-soft: #C4B5FD;

  /* Ink & Borders */
  --ink-black: #111111;
  --ink-cream: #FAF8F4;
  --ink-muted: #A8A4B3;
  --border-sticker: 2.5px solid #111111;
  --shadow-sticker-sm: 2px 2px 0px #111111;
  --shadow-sticker-md: 4px 4px 0px #111111;
  --shadow-sticker-lg: 6px 6px 0px #111111;

  /* Typography */
  --font-display: 'Fredoka', sans-serif;
  --font-body: 'Plus Jakarta Sans', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;
}
```

## Typography

UangKU pairs **Fredoka** (chunky, friendly rounded display) for headings, sticker badges, and hero Rupiah amounts with **Plus Jakarta Sans** for crisp UI labels, transaction lists, and forms, plus **JetBrains Mono** for AI pipeline timings and invitation codes. Every Rupiah figure (`Rp 14.750.000`) and metric uses `tabular-nums` (`font-variant-numeric: tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Fredoka"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 50px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Fredoka"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.25px
  display-md:
    fontFamily: "Fredoka"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.25px
  display-md-mobile:
    fontFamily: "Fredoka"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-lg:
    fontFamily: "Fredoka"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Fredoka"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "Fredoka"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 18px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Designed for a `1440x900` desktop web viewport with a `1320px` max-width centered container, `24px` outer horizontal padding, and a `12px` / `20px` / `24px` bento grid rhythm. The floating white pill navbar sits `20px` from the top edge (`z-50`).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is expressed through **tactile neo-brutalist sticker stacking** rather than soft drop shadows or glassmorphism:
- **Zero Blur**: Never use `backdrop-blur` or soft glowing shadows.
- **Hard Offset Shadows**: Cards use `4px 4px 0 #111111`; buttons and pills use `2px 2px 0 #111111` or `3px 3px 0 #111111`; modals use `6px 6px 0 #111111`.
- **Thick Ink Borders**: Every sticker card, pill, avatar ring, and progress bar track carries a `2px` to `3px` solid `#111111` border.
- **Die-Cut Sticker Icons**: Inline SVG illustrations have a crisp `#FFFFFF` or `#111111` outer stroke so they pop like vinyl stickers against dark `+`-grid or topographic navy backgrounds.

## Shapes

Generous, friendly rounded corners echo rounded display typography while full-pill (`9999px`) capsules define the top navbar, filter chips, and primary CTAs.

```yaml
rounded:
  sm: 8px
  DEFAULT: 14px
  md: 16px
  lg: 20px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel snappy and mechanical, like pressing a physical rubber stamp or sticker onto a board. Hovering a button shifts it `-1px, -1px` and grows the hard shadow; pressing translates it `2px, 2px` into its shadow.

```yaml
motion:
  press-snap:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  card-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  modal-enter:
    duration: 260ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Language**: 100% **Bahasa Indonesia** — warm, clear, direct, and free of corporate jargon.
- **Currency**: Indonesian Rupiah (`Rp`) with dot thousands separator and **no decimals** (e.g., `Rp 14.750.000`, `+Rp 12.500.000`, `-Rp 25.000`).
- **Canonical Terminology (Strict)**:
  - `Dompet` (never Akun, Rekening, Kantong, Wallet)
  - `Kategori` (never Tag, Grup, Pos)
  - `Transaksi` (never Entri, Mutasi, Log)
  - `Transfer` (never Pindah buku)
  - `Anggaran` (never Limit, Kuota, Budget)
  - `Ruang Pasangan` (never Grup couple, Workspace pasangan)
  - `Dompet Bersama` (never Rekening bersama, Kantong couple)
  - `Patungan` (never Split bill, Talangan, Bagi rata)
  - `Piutang` (never Pinjaman keluar, Receivable)
  - `Hutang` (never Pinjaman masuk, Debt, Paylater)
  - `Konfirmasi Pelunasan` (never Settle up, Approve bayar)
  - `Catatan Suara` (never Voice command)
  - `Draft Transaksi AI` (never Auto-entry)
  - `Lampiran Bukti` (never Dokumen)
- **affectUI Human-in-the-Loop Copy**: Always reassure the user before saving AI drafts (`Saldo Dompet tidak berubah sebelum kamu konfirmasi`) and label confirmation buttons with explicit verbs (`Simpan Semua (3)`, `Konfirmasi Terima`, `Tandai Lunas`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Do's and Don'ts

- **Do** use `#161618` `+`-grid, `#372c44` dotted plum, and `#1e1c36` topographic navy textures for depth.
- **Do** use crisp inline SVG sticker illustrations and CSS geometric patterns (diagonal stripes, kawung/batik dots).
- **Do** format every Rupiah amount as an integer with dot separators and `tabular-nums` (`Rp 14.750.000`), never decimals.
- **Don't** use external stock photo URLs, `backdrop-blur`, soft blurred shadows, or neon gradients.
- **Don't** auto-save AI voice transactions without showing the **Kartu Konfirmasi** approval step.
- **Don't** render due dates (`jatuh tempo`) or partial installments on Hutang/Piutang items (explicitly excluded by PRD §3.3 & ADR 0005).

## Surface Patterns & Utility Classes (Extracted from Stitch)

Drop these utility classes directly into `globals.css` (Tailwind v4 `@theme` / `@layer utilities` or Tailwind config) to match the Stitch Canvas screens and Pelesir visual references with zero drift:

```css
/* Primary dark canvas: #161618 with crisp subtle '+' cross-grid (Pelesir ref 1) */
.bg-plus-grid {
  background-color: var(--bg-canvas);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'%3E%3Cpath d='M16 12v8M12 16h8' stroke='rgba(255,255,255,0.08)' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");
  background-size: 32px 32px;
}

/* Dotted plum night-sky surface (Pelesir ref 2 — Couple Space header & Voice modal header) */
.bg-plum-dots {
  background-color: var(--bg-plum-sky);
  background-image: radial-gradient(rgba(255, 255, 255, 0.18) 1.5px, transparent 1.5px);
  background-size: 20px 20px;
}

/* Topographic navy surface (Pelesir ref 2 — Analytics & Shared Wallet panels) */
.bg-topo-navy {
  background-color: var(--bg-topo-navy);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='120' viewBox='0 0 240 120' fill='none'%3E%3Cpath d='M-10 90 C 50 60, 110 115, 175 82 C 210 65, 230 95, 250 78' stroke='rgba(167,139,250,0.16)' stroke-width='1.5'/%3E%3Cpath d='M-10 110 C 55 82, 115 130, 185 98 C 215 84, 232 108, 250 96' stroke='rgba(167,139,250,0.12)' stroke-width='1.5'/%3E%3Cpath d='M130 -8 C 155 24, 195 16, 225 42 C 238 52, 245 45, 252 58' stroke='rgba(167,139,250,0.14)' stroke-width='1.5'/%3E%3C/svg%3E");
  background-size: 240px 120px;
}

/* Diagonal-striped playful highlight badges (Pelesir ref 1) */
.bg-stripe-mint {
  background-color: var(--color-mint-pastel);
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(17, 17, 17, 0.12),
    rgba(17, 17, 17, 0.12) 4px,
    transparent 4px,
    transparent 10px
  );
}

.bg-stripe-orange {
  background-color: var(--color-oranye-bata);
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(255, 255, 255, 0.18),
    rgba(255, 255, 255, 0.18) 4px,
    transparent 4px,
    transparent 10px
  );
}

/* Tactile neo-brutalist sticker borders & hard offset shadows */
.sticker-card {
  border: 2.5px solid var(--ink-black);
  box-shadow: var(--shadow-sticker-md);
}

.sticker-shadow-sm { box-shadow: var(--shadow-sticker-sm); }
.sticker-shadow-md { box-shadow: var(--shadow-sticker-md); }
.sticker-shadow-lg { box-shadow: var(--shadow-sticker-lg); }

.sticker-btn {
  border: 2px solid var(--ink-black);
  box-shadow: var(--shadow-sticker-sm);
  transition: transform 100ms ease-out, box-shadow 100ms ease-out;
}
.sticker-btn:hover {
  transform: translate(-1px, -1px);
  box-shadow: var(--shadow-sticker-md);
}
.sticker-btn:active {
  transform: translate(2px, 2px);
  box-shadow: 0px 0px 0px var(--ink-black);
}

/* Comic sticker text stroke for hero headings on dark textured backgrounds */
.text-sticker-outline {
  -webkit-text-stroke: 2px var(--ink-black);
  paint-order: stroke fill;
  text-shadow: 3px 3px 0px var(--ink-black);
}

@media (prefers-reduced-motion: reduce) {
  .sticker-btn,
  .sticker-btn:hover,
  .sticker-btn:active {
    transition: none;
    transform: none;
  }
}
```

## Domain Component Specifications (UangKU + affectUI)

### 1. Floating White Pill Navbar
- Container: `sticky top-5 z-50`, `bg-white text-[#111111] border-[2.5px] border-[#111111] rounded-full shadow-[4px_4px_0_#111111] px-6 py-2.5`.
- Left: die-cut Kuning Batik circular mascot emblem + `UangKU` (`Fredoka`, `18px`, bold).
- Center links: `Dashboard`, `Transaksi`, `Dompet`, `Ruang Pasangan` — active link uses `bg-[#FFD54F] text-[#111111] border-2 border-[#111111] rounded-full shadow-[2px_2px_0_#111111]`.
- Right: user avatar pill (`bg-[#FAF8F4] border-2 border-[#111111] rounded-full`) + primary **`Catat Suara`** pill button (`bg-[#111111] text-white rounded-full` with `#FFD54F` microphone icon).
- Responsive mobile (`< 768px`): collapse center links into a bottom sticky white pill nav bar while keeping brand + `Catat Suara` CTA pinned in the top pill.

### 2. Semantic Transaction, Debt & Budget Matrix
| Domain State | Fill Token | Text Token | Usage |
|---|---|---|---|
| `INCOME` (Pemasukan) | `#8AE8A8` (`tertiary`) | `#111111` | Badge, amount prefix `+Rp`, healthy budget `< 75%` |
| `EXPENSE` (Pengeluaran) | `#E85D26` (`secondary`) | `#111111` (badge) / `#E85D26` (on dark) | Badge, amount prefix `-Rp`, over-budget `>= 100%` |
| `TRANSFER` (Transfer) | `#C4B5FD` (`accent-plum-soft`) | `#111111` | Neutral transfer pill (excluded from income/expense totals) |
| `RECEIVABLE` (Piutang) | `#FFD54F` (`primary`) | `#111111` | Badge, active receivable KPI, budget warning `75%–99%` |
| `DEBT` (Hutang) | `#A78BFA` (`accent-plum`) | `#111111` | Badge, active debt KPI |
| `UNPAID` (Belum Lunas) | `#E85D26` | `#111111` | Inline status pill with `Tandai Lunas` / `Tandai Sudah Bayar` CTA |
| `PENDING_CONFIRMATION` (Menunggu Konfirmasi) | `#FFD54F` | `#111111` | Two-way couple settlement banner + `Konfirmasi Terima` / `Tolak` CTA |
| `SETTLED` (Lunas) | `#8AE8A8` | `#111111` | Settled status badge |
| `Dompet Bersama` (`SHARED`) | `#FFD54F` badge on `#1e1c36` card | `#111111` / `#FAF8F4` | Couple wallet card with paired avatars |

### 3. affectUI AI Voice Pipeline & Kartu Konfirmasi
- **Header (`#372c44` dotted plum)**: pulsing Oranye Bata `#E85D26` mic toggle (`Rekam` / `Stop` / `Rekam Ulang`) + monospace timer (`00:08`) + animated waveform bars + text-only fallback toggle (`Atau ketik catatan teks`).
- **2-Stage Pipeline Trace (3 cards)**:
  1. `Mentranskrip suara (Whisper)` — `idle` -> `loading` (shimmer/pulse) -> `done` (Mint check + latency in `JetBrains Mono`)
  2. `Mengelompokkan transaksi (Gemini)` — `idle` -> `loading` -> `done` (Mint check + `N Draft`)
  3. `Menunggu Konfirmasi Kamu` — highlighted in Kuning Batik `#FFD54F` with `#111111` border once drafts are ready.
- **Transkrip Suara (Dapat Diedit)**: `#FAF8F4` cream sticker box with editable `<textarea>` and `Analisis Ulang` button.
- **Kartu Konfirmasi (Approval Card)**: stacked dark cards (`#222226`) for each `Draft Transaksi AI` with inline editable Jenis, Deskripsi, Nominal IDR, Dompet, Kategori/Pihak, Patungan split preview (`Porsi A / Piutang ke B`), and delete button.
- **Footer**: explicit trust disclaimer (`Saldo Dompet tidak berubah sebelum kamu konfirmasi`), `Batal` secondary pill, and primary `Simpan Semua (N)` pill button (`#FFD54F` or `#8AE8A8` with `#111111` outline).

### 4. Multi-Dompet Grid & Add Slot
- Each `Dompet` card (`#222226`, or `#1e1c36` for `Dompet Bersama`) features a `12px` top color strip (`#8AE8A8` Tunai, `#A78BFA` Bank, `#E85D26` E-Wallet, `#FFD54F` Dompet Bersama), monospace type badge (`CASH` / `BANK` / `EWALLET`), `Fredoka` tabular balance, and a tactile pill toggle for **`Bagikan ke Pasangan`** (always shared for `Dompet Bersama`).
- Final grid slot uses a dashed border card (`border-2 border-dashed border-[#A8A4B3]`) with a circular white `+` sticker button (`+ Tambah Dompet`), directly referencing the dashed `+` slots in `example-web1.jpeg`.

## Stitch Canvas Reference

- **Stitch Project**: [UangKU on Stitch Canvas](https://stitch.google.com/projects/317733438965334402) (`projectId: 317733438965334402`)
- **Design System Node**: [`node_2505980655136889779`](https://stitch.google.com/projects/317733438965334402?node-id=node_2505980655136889779) — `UangKU — Design System` (`DESIGN.md`)
- **Generated Desktop Screens (`1440x900`, Bahasa Indonesia)**:
  1. [`node_1916694795436402933`](https://stitch.google.com/projects/317733438965334402?node-id=node_1916694795436402933) — **1. Dashboard Pribadi** (`screens/dashboard-pribadi/DashboardPribadi.html`)
  2. [`node_16048814136230709727`](https://stitch.google.com/projects/317733438965334402?node-id=node_16048814136230709727) — **2. Dashboard Ruang Pasangan** (`screens/dashboard-ruang-pasangan/DashboardRuangPasangan.html`)
  3. [`node_7150370991419155350`](https://stitch.google.com/projects/317733438965334402?node-id=node_7150370991419155350) — **3. Modal Catatan Suara AI + Kartu Konfirmasi** (`screens/modal-catatan-suara-ai/ModalCatatanSuaraAI.html`)
  4. [`node_3641487550485564801`](https://stitch.google.com/projects/317733438965334402?node-id=node_3641487550485564801) — **4. Riwayat Transaksi & Hutang/Piutang** (`screens/riwayat-transaksi/RiwayatTransaksi.html`)
  5. [`node_15949589380386297696`](https://stitch.google.com/projects/317733438965334402?node-id=node_15949589380386297696) — **5. Dompet & Anggaran** (`screens/dompet-dan-anggaran/DompetDanAnggaran.html`)

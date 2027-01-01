# UangKU Design System

Dark, playful sticker style: thick ink outlines and hard shadows, used sparingly so the numbers stand out. All UI copy is Bahasa Indonesia; pick words from `GLOSSARY.md`.

Colors live in `src/app/globals.css`, base parts in `src/app/parts.css`, shared components in `src/components/uangku/`. Those files are the source of truth. This page explains how to use them.

## Principles

1. **What people need most comes first.** Home order: money now and per wallet, in and out this month, unpaid debts, budgets, where the money went, recent notes. Nothing is dropped, but details move one tap away (**Ringkasan**, the detail of a note, **Lainnya**).
2. **One main action per screen.** Yellow marks it. Everything else is quiet.
3. **Every number leads somewhere.** Tapping an amount opens the notes behind it.
4. **Amount first.** Recording starts with the number. Wallet, date, and category are already filled in with a sensible guess.
5. **Mistakes are cheap.** Deleting a note offers **Batalkan**. Closing a filled form asks first. Drafts from voice or photo never change a balance before **Simpan**.
6. **Couple features stay out of the way** until **Mode Pasangan** is switched on in Profil.

## Color

Use the Tailwind names (`bg-kuning`, `text-muted`, `border-ink`).

| Token | Hex | Use |
|---|---|---|
| `canvas` / `card` / `raised` | `#161618` / `#222226` / `#2c2c33` | Page, panel, control inside a panel |
| `line` | `#3a3a42` | Dividers and input borders |
| `plum` / `navy` | `#372c44` / `#1e1c36` | Voice, couple space, landing sections |
| `kuning` | `#ffd54f` | Main action, selected item, total balance, receivable |
| `mint` | `#8ae8a8` | Money in, settled, healthy budget |
| `bata` | `#e85d26` | Money out, over budget (fills only) |
| `coral` | `#ff9b71` | The same meaning as `bata`, for text on dark |
| `lavender` / `lavender-soft` | `#a78bfa` / `#c4b5fd` | Transfer, couple |
| `ink` / `ink-soft` | `#111111` / `#4a4656` | Outlines and text on light or colored fills |
| `cream` / `soft` / `muted` | `#faf8f4` / `#d0ccdc` / `#a8a4b3` | Main, secondary, and helper text on dark |

- Text on `kuning`, `mint`, `bata`, `lavender`, or white is always `ink`.
- `bata` text on a dark surface is too dim to read. Use `coral`.
- Color never carries meaning alone. Pair it with a sign (`+`, `-`), a word, or an icon.

## Type

- **Fredoka** (`font-display`): page titles, balances, big numbers.
- **Plus Jakarta Sans**: everything else.
- Amounts are integer Rupiah (`Rp 25.000`), use `tabular-nums`, and never wrap.
- Inputs are at least 16px, otherwise iOS zooms the page while typing.

## Parts

| Class | Use |
|---|---|
| `.panel` | Plain box for content, no outline |
| `.sticker-card`, `-sm`, `-lg` | Outline and hard shadow. Only for the one or two cards that matter most |
| `.btn` with `-primary`, `-mint`, `-white`, `-danger` | Buttons, 48px high. No suffix means a quiet button |
| `.icon-btn`, `.btn-fab` | Icon button (44px), the round **Catat** button on phones |
| `.chip`, `.toggle`, `.field`, `.field-label`, `.text-link` | Choices, switches, inputs, links |
| `.sheet` | Dialog: slides up on phones, centered from 768px |
| `.bg-plus-grid`, `.bg-plum-dots` | Page background, couple and voice background |
| `.focus-dark` | Black focus ring for elements on a light fill |

Use the component when there is one:

| Need | Component |
|---|---|
| Dialog, question before a risky action | `Sheet`, `ConfirmSheet` |
| Amount | `AmountField`, `AmountPad` |
| Pick one | `ChipGroup`, `ChoiceField`, `WalletField`, `CategoryGrid`, `StickerSelect` (not native `<select>`) |
| Date | `StickerDatePicker` (not `<input type="date">`) |
| Photo | `PhotoField`, `PhotoButton` |
| Page with a month switcher | `MonthPage` |
| Rows | `TransactionRow`, `TransactionsByDay`, `DebtList`, `WalletIcon` |
| Loading, nothing yet, message | `Loading`, `EmptyState`, `Notice` |

## Layout

- Phones first. Navigation is a bottom bar with **Catat** in the middle. From 768px it is a white pill bar at the top.
- Pages use one column on phones and two on wider screens (from 768px or 1024px, depending on how much they hold), with the main content on the left.
- Everything must work from 320px wide with no sideways scrolling.

## Motion

Short and only when it explains something: sheets rise in 220ms, buttons shift 2px into their shadow. No entrance animation for page content. Animation is switched off for `prefers-reduced-motion`.

## Accessibility

- Text contrast at least 4.5:1, touch targets at least 44px, a visible focus ring everywhere.
- Dialogs use the native `<dialog>`, so focus stays inside and Escape closes them.
- Icon buttons have an Indonesian `aria-label`. Several equal buttons in a list name their row in `sr-only` text.

## Writing

- Short, warm, everyday Indonesian. Say what happens: **Sudah dibayar**, **Simpan 3 catatan**.
- No em dashes, no technical terms, no model names.
- An error says what went wrong and what to do next.

## History

The first design came from [UangKU on Stitch](https://stitch.google.com/projects/317733438965334402). It put outlines and shadows on every element. The palette, fonts, and sticker idea are still the same.

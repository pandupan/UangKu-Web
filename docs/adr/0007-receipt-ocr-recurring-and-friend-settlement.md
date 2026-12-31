# Ephemeral Receipt OCR, Idempotent Recurring Transactions, and Two-Way Friend Settlement

_Amended by ADR 0008: receipt models, balance updates, and undo._

UangKU v4 extends daily recording with **Pindai Struk** (ephemeral Gemini Vision OCR to **Draft Transaksi AI**), **Transaksi Berulang** (idempotent server-side materialization of scheduled income, expenses, and transfers), and two-way **Konfirmasi Pelunasan** mirrored across accepted **Teman** connections.

## Context

- Users want to record receipts, warung notes, and QRIS or bank transfer screenshots without manually typing line items, while keeping privacy guarantees consistent with **Catatan Suara**.
- Fixed monthly flows such as salary, rent, and utilities should appear automatically on schedule without duplicating transactions or flooding stale histories.
- Previously, two-way **Konfirmasi Pelunasan** only worked inside a **Ruang Pasangan**, leaving standalone **Hutang** and **Piutang** between accepted **Teman** one-sided and prone to balance drift.

## Decision

1. **Ephemeral Receipt OCR (`Pindai Struk`)**:
   - Uploaded images (max 5 MB via `multipart/form-data`) are decoded in memory and passed directly to Gemini Vision (`2.5-flash` with `2.0-flash` fallback) without writing the image bytes to R2 or D1.
   - The prompt targets Indonesian receipts, handwritten notes, and QRIS/transfer proofs, always extracts the grand total paid (never double-counting line items, subtotal, tax, or service charge), and returns empty drafts with clear feedback when an image is unreadable.
   - Output reuses the exact `VoiceCategorizeResult` shape so the existing **Draft Transaksi AI** review UI handles confirmation before any wallet balance changes.
2. **Idempotent Recurring Materialization (`Transaksi Berulang`)**:
   - Add `RecurringTransaction` (`DAILY`, `WEEKLY`, `MONTHLY`) with `nextRunDate` and `lastRunDate` stored as `YYYY-MM-DD` strings in WIB (`Asia/Jakarta`), indexed by `(userId, isActive)` and `(isActive, nextRunDate)`.
   - Monthly scheduling never skips a month and clamps `dayOfMonth` 29-31 to the target month length (for example, Jan 31 becomes Feb 28 or Feb 29, then returns to Mar 31).
   - `materializeDueRecurringTransactions` skips rules where `lastRunDate === nextRunDate`, claims each due rule via conditional `updateMany`, caps catch-up per rule at `maxCatchUp = 3` while fast-forwarding stale `nextRunDate` past `todayYmd`, computes deltas via `calculateCreationDeltas`, applies all wallet balance updates in one atomic `applyWalletDeltasBatchD1` batch, and pauses rules whose wallet is archived or deleted without failing callers.
   - Materialization runs automatically on `GET /api/dashboard` (user-scoped) and in the Cloudflare Worker `scheduled()` handler (global catch-up).
3. **Two-Way Friend Settlement Mirroring**:
   - Recording a standalone **Hutang** or **Piutang** with an accepted **Teman** (`coupleSpaceId: null`) automatically creates a mirrored counterpart (`DEBT` <-> `RECEIVABLE`) linked via `linkedTransactionId`, with zero balance delta on the friend's **Dompet** until settlement is confirmed.
   - **Konfirmasi Pelunasan** (`MARK_PAID`, `CONFIRM`, `REJECT`) operates on any linked counterpart pair, whether inside a **Ruang Pasangan** or between accepted **Teman**. One-way external settlement remains restricted to unlinked records (or obligations detached after leaving a **Ruang Pasangan**).
   - Deleting a linked record removes both sides and returns an `undoSnapshot` so **Urungkan** can restore rows and wallet deltas idempotently.

## Considered Options

- **Persist receipt photos in R2/D1 during OCR**: Rejected because it increases storage cost and weakens privacy for transient scans; users who want permanent receipts can attach them explicitly via **Lampiran Bukti**.
- **Run recurring creation strictly in browser timers**: Rejected because scheduled salary and bills must materialize reliably even when users open the app infrequently or receive email recaps first.
- **Unbounded recurring catch-up**: Rejected because a forgotten daily rule could generate dozens or hundreds of entries on a single page load.
- **Keep friend debts one-sided**: Rejected because accepted **Teman** already share a mutual relationship and expect **Konfirmasi Pelunasan** to update both wallets fairly when settled.

# Expense-Oriented Debt, Receivable, and Split Accounting Model

We model Hutang (liabilities) and Piutang (receivables) inline with regular transactions—without due dates or partial installments—using expense-oriented cash semantics:
- **Piutang** deducts from the lender's **Dompet** immediately upon creation and credits a chosen **Dompet** when marked `Lunas`.
- **Hutang** does not credit a **Dompet** upon creation and deducts from a chosen **Dompet** only when marked `Lunas`.
- **Patungan** (default 50/50 or custom split) deducts the full paid amount from the payer's **Dompet** and automatically creates paired **Piutang** (payer) and **Hutang** (partner) entries for the partner's share. The **Ruang Pasangan** dashboard counts the single shared expense once and reflects combined wallet balances without double-counting.
- Settling partner-to-partner **Hutang**/**Piutang** requires two-way **Konfirmasi Pelunasan** (payer marks paid -> receiver confirms receipt) before mutating both wallets and marking `Lunas`.

## Considered Options

- **Classic cash-inflow borrowing (Hutang credits wallet on creation)**: Rejected because users primarily record pay-later or split-bill obligations where no cash entered their wallet.
- **Separate installment/due-date debt ledger**: Rejected as unnecessary complexity for everyday personal and couple tracking.

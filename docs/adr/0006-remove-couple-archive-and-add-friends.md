# Remove Couple Space Archive and Add Mutual Friends

When a user leaves a **Ruang Pasangan**, we perform a clean atomic unlink in Cloudflare D1 instead of keeping an archived read-only **Ruang Pasangan** record. At the same time, we introduce mutual **Teman** connections discovered via an 8-character **Kode Teman** (text or QR code) so users can quickly track **Hutang** and **Piutang** with friends outside a couple partnership.

## Context

- Read-only archived couple spaces added clutter to the couple screen and dashboard queries without helping users move on after unpairing.
- Users still must never lose wallet balances or open **Hutang** and **Piutang** obligations when leaving a **Ruang Pasangan**.
- Outside a **Ruang Pasangan**, users regularly split costs or lend money to friends and want a simple friend directory showing net owed balances.

## Decision

1. **Clean Unlink on Leave**: Leaving a **Ruang Pasangan** runs one atomic D1 batch that:
   - Converts `SHARED` wallets in the space to private `CASH` wallets (`coupleSpaceId = NULL`, `isSharedWithPartner = 0`) while preserving exact owner balances.
   - Clears `coupleSpaceId` and `isCoupleShared` on transactions belonging to the space.
   - Preserves unsettled **Hutang** and **Piutang** rows by keeping `counterpartyName`, clearing `counterpartyUserId`, and resetting `PENDING_CONFIRMATION` back to `UNPAID` so each user can settle manually.
   - Deletes `CoupleMember` rows and the `CoupleSpace` row itself, leaving no archive behind.
2. **Additive Schema Safety**: Existing `CoupleSpaceStatus` and `archivedAt` columns stay in the database schema for backward-compatible migrations, while application endpoints only surface active spaces.
3. **Mutual Friends via Kode Teman**: Add nullable unique `User.friendCode` (8 uppercase unambiguous characters) and a `Friendship` table (`PENDING` or `ACCEPTED`) with composite indexes for fast inbox and directory queries.

## Considered Options

- **Keep read-only Arsip Ruang Pasangan**: Rejected because users explicitly want a clean slate after unpairing while keeping their personal balances and open obligations intact.
- **Cascade-delete wallets or transactions on leave**: Rejected because it would destroy user financial records and balances.
- **Reuse CoupleSpace for friends**: Rejected because a **Ruang Pasangan** connects strictly two users with shared wallets and Patungan visibility, whereas **Teman** is a lightweight many-to-many connection strictly for **Hutang** and **Piutang** tracking.

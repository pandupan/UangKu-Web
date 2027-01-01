import type { WalletDelta } from "../accounting";
import {
  assertCanMarkPaid,
  assertCanReject,
  calculateOneWaySettlementDeltas,
  calculatePartnerSettlementConfirmDeltas,
} from "../accounting";
import type { SettleTransactionInput } from "../api-types";
import {
  assertUnchanged,
  ConflictError,
  formatD1Timestamp,
  query,
  readAll,
  updateRow,
  walletDeltaStatements,
  writeAll,
} from "../d1";
import { ApiError } from "../http";
import { isOwnedStorageKey } from "../storage-keys";
import type { UsableWallet } from "./context";
import { requireWallet, usableWalletsQuery } from "./context";
import type { StoredTransaction, TransactionItem } from "./rows";
import {
  findCounterpart,
  transactionFamilyQuery,
  transactionsByIdQuery,
} from "./rows";

interface SettlementResult {
  pairedTransaction?: TransactionItem;
  transaction: TransactionItem;
  walletDeltas: WalletDelta[];
}

type Change = [row: StoredTransaction, changes: Partial<StoredTransaction>];

/** Menulis perubahan status kedua catatan dan saldonya sebagai satu kesatuan. */
async function applySettlement(
  db: D1Database,
  changes: Change[],
  walletDeltas: WalletDelta[]
): Promise<SettlementResult> {
  const updatedAt = formatD1Timestamp();
  const settled = transactionsByIdQuery(
    db,
    changes.map(([row]) => row.id)
  );
  try {
    const results = await writeAll(db, [
      assertUnchanged(
        db,
        "Transaction",
        changes.map(([row]) => row)
      ),
      ...changes.map(([row, values]) =>
        updateRow(db, "Transaction", { id: row.id }, { ...values, updatedAt })
      ),
      ...walletDeltaStatements(db, walletDeltas),
      settled.statement,
    ]);
    const [transaction, pairedTransaction] = settled.read(
      results.at(-1)?.results as never[]
    );
    return { transaction, pairedTransaction, walletDeltas };
  } catch (error) {
    if (error instanceof ConflictError) {
      throw new ApiError(
        409,
        "Status pelunasan ini baru saja berubah. Muat ulang lalu coba lagi.",
        "SETTLEMENT_CONFLICT",
        { cause: error }
      );
    }
    throw error;
  }
}

function requireChosenWallet(
  wallets: readonly UsableWallet[],
  walletId: string | undefined
): string {
  if (!walletId) {
    throw new ApiError(400, "Dompet pelunasan wajib dipilih.");
  }
  return requireWallet(wallets, walletId).id;
}

/** Dompet pembayar masih boleh dipakai oleh pihak yang berhutang. */
function payerWalletQuery(db: D1Database, id: string) {
  return query(
    db
      .prepare(
        `SELECT w."id" FROM "Transaction" d
         JOIN "Wallet" w ON w."id" = d."settlementWalletId"
         LEFT JOIN "CoupleMember" m
           ON m."coupleSpaceId" = w."coupleSpaceId" AND m."userId" = d."userId"
         WHERE (d."id" = ?1 OR d."linkedTransactionId" = ?1
             OR d."linkedTransactionId" = (SELECT "linkedTransactionId" FROM "Transaction" WHERE "id" = ?1))
           AND d."type" = 'DEBT'
           AND (w."userId" = d."userId" OR (w."type" = 'SHARED' AND m."id" IS NOT NULL))`
      )
      .bind(id),
    (rows: { id: string }[]) => rows.map((row) => row.id)
  );
}

interface Settlement {
  counterpart: StoredTransaction | null;
  db: D1Database;
  input: SettleTransactionInput;
  payerWallets: readonly string[];
  tx: StoredTransaction;
  userId: string;
  wallets: readonly UsableWallet[];
}

function requireOwner({ tx, userId }: Settlement): void {
  if (tx.userId !== userId) {
    throw new ApiError(
      403,
      "Kamu tidak memiliki izin untuk melunasi transaksi ini."
    );
  }
}

/** Hutang atau piutang di luar aplikasi: langsung lunas. */
function settleOneWay(settlement: Settlement): Promise<SettlementResult> {
  requireOwner(settlement);
  const { counterpart, db, input, tx, wallets } = settlement;
  if (counterpart) {
    throw new ApiError(
      400,
      "Pelunasan transaksi yang terhubung dua arah wajib melalui Konfirmasi Pelunasan (Tandai Sudah Bayar & Konfirmasi Terima)."
    );
  }
  const walletId = requireChosenWallet(wallets, input.walletId);
  const changes = {
    debtStatus: "SETTLED",
    settlementWalletId: walletId,
    settlementProofKey: input.proofKey ?? tx.settlementProofKey,
    settledAt: formatD1Timestamp(),
  } as const;
  return applySettlement(
    db,
    [[tx, changes]],
    calculateOneWaySettlementDeltas(tx, walletId)
  );
}

/** Langkah 1 dua arah: yang berhutang menandai sudah bayar. Saldo belum berubah. */
function markPaid(settlement: Settlement): Promise<SettlementResult> {
  requireOwner(settlement);
  const { counterpart, db, input, tx, wallets } = settlement;
  assertCanMarkPaid(tx);
  if (!counterpart) {
    throw new ApiError(
      404,
      "Transaksi Piutang pasangan yang terhubung tidak ditemukan."
    );
  }
  const walletId = requireChosenWallet(wallets, input.walletId);
  const pending = {
    debtStatus: "PENDING_CONFIRMATION",
    settlementProofKey: input.proofKey ?? null,
  } as const;
  return applySettlement(
    db,
    [
      [tx, { ...pending, settlementWalletId: walletId }],
      [counterpart, pending],
    ],
    []
  );
}

/** Langkah 2 dua arah: penerima mengonfirmasi, barulah kedua dompet berubah, atau menolak. */
function answerPayment(settlement: Settlement): Promise<SettlementResult> {
  const { counterpart, db, input, payerWallets, tx, userId, wallets } =
    settlement;
  if (!counterpart) {
    throw new ApiError(
      404,
      "Pasangan transaksi Hutang/Piutang tidak ditemukan."
    );
  }
  const [debtTx, receivableTx] =
    tx.type === "DEBT" ? [tx, counterpart] : [counterpart, tx];
  if (receivableTx.userId !== userId) {
    throw new ApiError(
      403,
      "Hanya pihak penerima dana (pemilik Piutang) yang dapat mengonfirmasi atau menolak pelunasan."
    );
  }

  if (input.action === "REJECT") {
    assertCanReject(debtTx);
    const unpaid = { debtStatus: "UNPAID", settlementProofKey: null } as const;
    return applySettlement(
      db,
      [
        [receivableTx, unpaid],
        [debtTx, { ...unpaid, settlementWalletId: null }],
      ],
      []
    );
  }

  const walletId = requireChosenWallet(wallets, input.walletId);
  const deltas = calculatePartnerSettlementConfirmDeltas({
    debtTx,
    receivableTx,
    receiverWalletId: walletId,
  });
  if (!payerWallets.includes(deltas[0].walletId)) {
    throw new ApiError(
      409,
      "Dompet pembayar sudah tidak tersedia. Tolak pelunasan ini, lalu minta dia menandai bayar lagi dengan dompet lain."
    );
  }
  const settled = {
    debtStatus: "SETTLED",
    settledAt: formatD1Timestamp(),
  } as const;
  return applySettlement(
    db,
    [
      [receivableTx, { ...settled, settlementWalletId: walletId }],
      [debtTx, settled],
    ],
    deltas
  );
}

const ACTIONS = {
  SETTLE_EXTERNAL: settleOneWay,
  MARK_PAID: markPaid,
  CONFIRM: answerPayment,
  REJECT: answerPayment,
};

/** Melunasi hutang atau piutang, satu arah maupun lewat konfirmasi dua arah (ADR 0005). */
export async function settleTransaction(
  db: D1Database,
  userId: string,
  id: string,
  input: SettleTransactionInput
): Promise<SettlementResult> {
  if (
    input.proofKey &&
    !isOwnedStorageKey(input.proofKey, "settlements", userId)
  ) {
    throw new ApiError(
      403,
      "Bukti pelunasan tidak valid atau bukan milikmu.",
      "INVALID_PROOF_KEY"
    );
  }
  const { family, payerWallets, wallets } = await readAll(db, {
    family: transactionFamilyQuery(db, id),
    payerWallets: payerWalletQuery(db, id),
    wallets: usableWalletsQuery(db, userId),
  });
  const tx = family.find((row) => row.id === id);
  if (!(tx && [tx.userId, tx.counterpartyUserId].includes(userId))) {
    throw new ApiError(404, "Transaksi tidak ditemukan.");
  }
  const counterpart = findCounterpart(tx, family) ?? null;
  return ACTIONS[input.action]({
    counterpart,
    db,
    input,
    payerWallets,
    tx,
    userId,
    wallets,
  });
}

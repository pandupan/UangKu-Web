import { calculateFullReversalDeltas } from "../accounting";
import type {
  CreateTransactionInput,
  UpdateTransactionInput,
} from "../api-types";
import {
  assertUnchanged,
  formatD1Timestamp,
  readAll,
  updateRow,
  walletDeltaStatements,
  writeAll,
} from "../d1";
import { ApiError } from "../http";
import { toWriteContext, writeContextQueries } from "./context";
import { insertTransactions } from "./create";
import type { TransactionPlan } from "./plan";
import { planTransaction } from "./plan";
import type { StoredTransaction, TransactionItem } from "./rows";
import { transactionFamilyQuery, transactionsByIdQuery } from "./rows";

const isPatungan = (mode: string | null | undefined) =>
  mode === "EQUAL" || mode === "CUSTOM";

function requireEditable(
  family: readonly StoredTransaction[],
  id: string,
  userId: string
): StoredTransaction {
  const existing = family.find((row) => row.id === id);
  if (existing?.userId !== userId) {
    throw new ApiError(404, "Transaksi tidak ditemukan.");
  }
  if (existing.debtStatus && existing.debtStatus !== "UNPAID") {
    throw new ApiError(
      400,
      "Transaksi yang sudah lunas atau sedang menunggu konfirmasi tidak dapat diubah."
    );
  }
  if (existing.linkedTransactionId) {
    throw new ApiError(
      400,
      "Hutang/Piutang hasil Patungan atau pasangan tidak dapat diubah nominalnya langsung; ubah atau hapus transaksi induknya."
    );
  }
  return existing;
}

/** Catatan lama ditimpa isian baru, dalam bentuk yang sama dengan catatan baru. */
function mergeChanges(
  existing: StoredTransaction,
  changes: UpdateTransactionInput
): CreateTransactionInput {
  const type = changes.type ?? existing.type;
  let splitMode = changes.splitMode ?? existing.splitMode;
  // Ruang Pasangannya sudah bubar: Patungan lama menjadi pengeluaran biasa.
  if (isPatungan(splitMode) && splitMode === existing.splitMode) {
    splitMode = existing.coupleSpaceId ? splitMode : "NONE";
  }
  // Porsi lama tidak berlaku lagi bila nominal bayar masing-masing berubah.
  const keepShares =
    splitMode !== "EACH_PAYS" ||
    (changes.amount ?? existing.amount) === existing.amount;
  const wasShared =
    existing.splitMode !== null && existing.splitMode !== "NONE";

  return {
    walletId: existing.walletId,
    targetWalletId: existing.targetWalletId,
    partnerWalletId: existing.partnerWalletId,
    categoryId: type === "TRANSFER" ? null : existing.categoryId,
    amount: existing.amount,
    description: existing.description,
    date: existing.date,
    isCoupleShared: Boolean(existing.isCoupleShared),
    counterpartyName: wasShared ? null : existing.counterpartyName,
    payerShareAmount: keepShares ? existing.payerShareAmount : null,
    partnerShareAmount: keepShares ? existing.partnerShareAmount : null,
    ...withoutUndefined(changes),
    type,
    splitMode,
  };
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as T;
}

function updateStatements(
  db: D1Database,
  existing: StoredTransaction,
  children: readonly StoredTransaction[],
  plan: TransactionPlan,
  changes: UpdateTransactionInput
): D1PreparedStatement[] {
  const updatedAt = formatD1Timestamp();
  const [{ id: _id, userId: _userId, ...main }, ...plannedChildren] = plan.rows;
  const isLoan = main.type === "DEBT" || main.type === "RECEIVABLE";
  const statements = [
    updateRow(
      db,
      "Transaction",
      { id: existing.id },
      {
        ...main,
        receiptKey:
          changes.receiptKey === undefined
            ? existing.receiptKey
            : changes.receiptKey,
        ...(isLoan ? { counterpartyUserId: existing.counterpartyUserId } : {}),
        updatedAt,
      }
    ),
  ];
  for (const child of children) {
    const planned = plannedChildren.find(({ type }) => type === child.type);
    statements.push(
      planned
        ? updateRow(
            db,
            "Transaction",
            { id: child.id },
            {
              amount: planned.amount,
              description: planned.description,
              date: planned.date,
              categoryId: planned.categoryId,
              updatedAt,
            }
          )
        : db.prepare(`DELETE FROM "Transaction" WHERE "id" = ?`).bind(child.id)
    );
  }
  if (children.length === 0 && plannedChildren.length > 0) {
    statements.push(
      insertTransactions(
        db,
        plannedChildren.map((child) => ({
          ...child,
          linkedTransactionId: existing.id,
        }))
      )
    );
  }
  return statements;
}

/** Mengubah catatan: disusun ulang seperti catatan baru, lalu selisih saldonya diterapkan. */
export async function updateTransaction(
  db: D1Database,
  user: { id: string; name: string },
  id: string,
  changes: UpdateTransactionInput
): Promise<TransactionItem> {
  const { family, ...contextRows } = await readAll(db, {
    ...writeContextQueries(db, user.id),
    family: transactionFamilyQuery(db, id),
  });
  const existing = requireEditable(family, id, user.id);
  const children = family.filter((row) => row.linkedTransactionId === id);
  const item = mergeChanges(existing, changes);

  if (children.some(({ debtStatus }) => debtStatus !== "UNPAID")) {
    throw new ApiError(
      400,
      "Patungan yang sudah diajukan atau dilunasi tidak dapat diubah."
    );
  }
  if (
    children.length > 0 &&
    !(item.type === "EXPENSE" && isPatungan(item.splitMode))
  ) {
    throw new ApiError(
      400,
      "Tidak dapat mengubah tipe transaksi Patungan. Hapus dan buat ulang transaksi."
    );
  }

  const plan = planTransaction(toWriteContext(user, contextRows), item);
  const updated = transactionsByIdQuery(db, [id]);
  const results = await writeAll(db, [
    assertUnchanged(db, "Transaction", [existing, ...children]),
    ...updateStatements(db, existing, children, plan, changes),
    ...walletDeltaStatements(db, [
      ...calculateFullReversalDeltas(existing),
      ...plan.deltas,
    ]),
    updated.statement,
  ]);
  return updated.read(results.at(-1)?.results as never[])[0];
}

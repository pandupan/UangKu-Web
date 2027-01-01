import { calculateFullReversalDeltas, invertWalletDeltas } from "../accounting";
import {
  assertUnchanged,
  ConflictError,
  insertRows,
  isUniqueViolation,
  readAll,
  toIsoString,
  walletDeltaStatements,
  writeAll,
} from "../d1";
import { ApiError } from "../http";
import type { StoredTransaction } from "./rows";
import { findCounterpart, transactionFamilyQuery } from "./rows";
import { createUndoToken, readUndoToken } from "./undo";

function toUndoSnapshot(row: StoredTransaction) {
  const { createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = row;
  return {
    ...rest,
    isCoupleShared: Boolean(row.isCoupleShared),
    date: toIsoString(row.date),
    settledAt: row.settledAt && toIsoString(row.settledAt),
  };
}

/** Menghapus catatan beserta catatan yang terhubung, dan mengembalikan saldonya. */
export async function deleteTransaction(
  db: D1Database,
  secret: string,
  userId: string,
  id: string
) {
  const { family } = await readAll(db, {
    family: transactionFamilyQuery(db, id),
  });
  const existing = family.find((row) => row.id === id);
  if (existing?.userId !== userId) {
    throw new ApiError(404, "Transaksi tidak ditemukan.");
  }
  const children = family.filter((row) => row.linkedTransactionId === id);
  const counterpart =
    children.length === 0 ? findCounterpart(existing, family) : null;
  const rows = [existing, ...children, ...(counterpart ? [counterpart] : [])];
  const deletedIds = rows.map((row) => row.id);

  await writeAll(db, [
    assertUnchanged(db, "Transaction", rows),
    db
      .prepare(
        `DELETE FROM "Transaction" WHERE "id" IN (SELECT value FROM json_each(?))`
      )
      .bind(JSON.stringify(deletedIds)),
    ...walletDeltaStatements(db, rows.flatMap(calculateFullReversalDeltas)),
  ]);

  const undoToken = await createUndoToken(secret, userId, rows);
  return {
    deleted: true,
    id,
    deletedIds,
    // Klien mengirim balik snapshot ini untuk membatalkan. Yang dipercaya hanya tokennya.
    undoSnapshot: rows.map((row, index) => ({
      ...toUndoSnapshot(row),
      undoToken: index === 0 ? undoToken : undefined,
    })),
  };
}

/** Mengembalikan catatan yang baru dihapus. Aman diulang: yang sudah kembali tidak ditambah lagi. */
export async function restoreTransactions(
  db: D1Database,
  secret: string,
  userId: string,
  undoToken: string | undefined
): Promise<{ restoredCount: number; restoredIds: string[] }> {
  const rows = await readUndoToken(secret, userId, undoToken);
  try {
    await writeAll(db, [
      insertRows(db, "Transaction", rows),
      ...walletDeltaStatements(
        db,
        invertWalletDeltas(rows.flatMap(calculateFullReversalDeltas))
      ),
    ]);
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { restoredCount: 0, restoredIds: [] };
    }
    if (error instanceof ConflictError) {
      throw new ApiError(
        409,
        "Dompet, kategori, atau Ruang Pasangan untuk transaksi ini sudah tidak ada, jadi tidak bisa dikembalikan.",
        "UNDO_CONFLICT",
        { cause: error }
      );
    }
    throw error;
  }
  return {
    restoredCount: rows.length,
    restoredIds: rows.map(({ id }) => id),
  };
}

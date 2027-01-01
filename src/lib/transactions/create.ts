import type { CreateTransactionInput } from "../api-types";
import {
  formatD1Timestamp,
  insertRows,
  readAll,
  walletDeltaStatements,
  writeAll,
} from "../d1";
import { toWriteContext, writeContextQueries } from "./context";
import type { TransactionDraft } from "./plan";
import { planTransaction } from "./plan";
import type { TransactionItem } from "./rows";
import { transactionsByIdQuery } from "./rows";

export function insertTransactions(
  db: D1Database,
  drafts: readonly TransactionDraft[]
): D1PreparedStatement {
  const now = Date.now();
  // Selisih 1 milidetik menjaga urutan catatan yang dibuat bersamaan.
  const rows = drafts.map((draft, index) => {
    const timestamp = formatD1Timestamp(new Date(now + index));
    return { ...draft, createdAt: timestamp, updatedAt: timestamp };
  });
  return insertRows(db, "Transaction", rows);
}

/** Mencatat satu atau banyak transaksi beserta perubahan saldonya sekaligus. */
export async function createTransactions(
  db: D1Database,
  user: { id: string; name: string },
  items: readonly CreateTransactionInput[]
): Promise<TransactionItem[]> {
  const context = toWriteContext(
    user,
    await readAll(db, writeContextQueries(db, user.id))
  );
  const plans = items.map((item) => planTransaction(context, item));
  const drafts = plans.flatMap(({ rows }) => rows);
  const created = transactionsByIdQuery(
    db,
    drafts.map(({ id }) => id)
  );
  const results = await writeAll(db, [
    insertTransactions(db, drafts),
    ...walletDeltaStatements(
      db,
      plans.flatMap(({ deltas }) => deltas)
    ),
    created.statement,
  ]);
  return created.read(results.at(-1)?.results as never[]);
}

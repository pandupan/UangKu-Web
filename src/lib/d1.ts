import type { WalletDelta } from "./accounting";
import { mergeWalletDeltas } from "./accounting";
import { ApiError } from "./http";

/** Satu perintah baca beserta cara mengubah barisnya menjadi hasil. */
export interface Query<T> {
  read: (rows: never[]) => T;
  statement: D1PreparedStatement;
}

export function query<Row, T>(
  statement: D1PreparedStatement,
  read: (rows: Row[]) => T
): Query<T> {
  return { statement, read };
}

/** Untuk perintah yang memilih satu kolom bernama `json`, misalnya dari `jsonObject`. */
export function jsonQuery<T>(statement: D1PreparedStatement): Query<T[]> {
  return query(statement, (rows: { json: string }[]) =>
    rows.map((row) => JSON.parse(row.json))
  );
}

/** Menjalankan beberapa bacaan sekaligus dalam satu perjalanan ke database. */
export async function readAll<Q extends Record<string, Query<unknown>>>(
  db: D1Database,
  queries: Q
): Promise<{ [K in keyof Q]: ReturnType<Q[K]["read"]> }> {
  const names = Object.keys(queries);
  const results = await db.batch<never>(
    names.map((name) => queries[name].statement)
  );
  return Object.fromEntries(
    names.map((name, index) => [
      name,
      queries[name].read(results[index].results),
    ])
  ) as { [K in keyof Q]: ReturnType<Q[K]["read"]> };
}

/** Format waktu yang sama dengan yang ditulis Prisma, supaya urutan teksnya konsisten. */
export function formatD1Timestamp(date: Date = new Date()): string {
  return date.toISOString().replace("Z", "+00:00");
}

export function toIsoString(stored: string): string {
  return new Date(stored).toISOString();
}

/** Potongan SQL yang menghasilkan objek JSON, atau NULL bila baris hasil LEFT JOIN kosong. */
export function jsonObject(
  alias: string,
  columns: readonly string[],
  booleans: readonly string[] = []
): string {
  const pairs = [
    ...columns.map((name) => `'${name}', ${alias}."${name}"`),
    ...booleans.map(
      (name) => `'${name}', json(iif(${alias}."${name}", 'true', 'false'))`
    ),
  ];
  return `iif(${alias}."id" IS NULL, NULL, json_object(${pairs.join(", ")}))`;
}

/** Menyisipkan banyak baris dengan satu perintah. Semua baris harus punya kolom yang sama. */
export function insertRows(
  db: D1Database,
  table: string,
  rows: readonly object[]
): D1PreparedStatement {
  const columns = Object.keys(rows[0]);
  const names = columns.map((name) => `"${name}"`).join(", ");
  const values = columns.map((name) => `value->>'${name}'`).join(", ");
  return db
    .prepare(
      `INSERT INTO "${table}" (${names}) SELECT ${values} FROM json_each(?)`
    )
    .bind(JSON.stringify(rows));
}

/** Mengubah baris yang cocok. Isian `undefined` berarti tidak diubah. */
export function updateRow(
  db: D1Database,
  table: string,
  where: { id: string; userId?: string },
  changes: object
): D1PreparedStatement {
  const entries = Object.entries(changes).filter(
    ([, value]) => value !== undefined
  );
  const assignments = entries.map(([name]) => `"${name}" = ?`).join(", ");
  const conditions = Object.keys(where).map((name) => `"${name}" = ?`);
  return db
    .prepare(
      `UPDATE "${table}" SET ${assignments} WHERE ${conditions.join(" AND ")}`
    )
    .bind(
      ...entries.map(([, value]) =>
        typeof value === "boolean" ? Number(value) : value
      ),
      ...Object.values(where)
    );
}

/** Menghapus baris milik pengguna, atau menolak dengan 404 bila bukan miliknya. */
export async function deleteOwnRow(
  db: D1Database,
  table: string,
  where: { id: string; userId: string },
  notFoundMessage: string
): Promise<void> {
  const { meta } = await db
    .prepare(`DELETE FROM "${table}" WHERE "id" = ? AND "userId" = ?`)
    .bind(where.id, where.userId)
    .run();
  if (meta.changes === 0) {
    throw new ApiError(404, notFoundMessage);
  }
}

/** Perintah yang mengubah saldo semua dompet terkait sekaligus. Kosong bila tidak ada perubahan. */
export function walletDeltaStatements(
  db: D1Database,
  deltas: readonly WalletDelta[]
): D1PreparedStatement[] {
  const merged = mergeWalletDeltas(deltas);
  if (merged.length === 0) {
    return [];
  }
  return [
    db
      .prepare(
        `UPDATE "Wallet" SET "balance" = "balance" + (d.value->>'delta'), "updatedAt" = ?
         FROM json_each(?) d WHERE "Wallet"."id" = d.value->>'walletId'`
      )
      .bind(formatD1Timestamp(), JSON.stringify(merged)),
  ];
}

/**
 * Penjaga di awal batch: gagal bila salah satu baris sudah diubah atau dihapus
 * permintaan lain sejak dibaca. SQLite tidak punya perintah "batalkan bila",
 * jadi JSON yang sengaja rusak dipakai untuk menggagalkan seluruh batch.
 */
export function assertUnchanged(
  db: D1Database,
  table: string,
  rows: readonly { id: string; updatedAt: string }[]
): D1PreparedStatement {
  return db
    .prepare(
      `SELECT iif(COUNT(*) = ?, 1, json('berubah')) FROM json_each(?) j
       JOIN "${table}" t ON t."id" = j.value->>'id' AND t."updatedAt" = j.value->>'updatedAt'`
    )
    .bind(
      rows.length,
      JSON.stringify(rows.map(({ id, updatedAt }) => ({ id, updatedAt })))
    );
}

export class ConflictError extends ApiError {
  constructor(message: string, options: ErrorOptions) {
    super(409, message, "CONFLICT", options);
  }
}

/** Menjalankan semua perintah sebagai satu kesatuan: semuanya berhasil atau tidak sama sekali. */
export async function writeAll(
  db: D1Database,
  statements: D1PreparedStatement[]
): Promise<D1Result[]> {
  try {
    return await db.batch(statements);
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes("malformed JSON") ||
        error.message.includes("FOREIGN KEY constraint failed"))
    ) {
      throw new ConflictError(
        "Data ini baru saja berubah. Muat ulang lalu coba lagi.",
        { cause: error }
      );
    }
    throw error;
  }
}

/** Mengulang sekali bila bertabrakan dengan permintaan lain, dengan data terbaru. */
export async function retryOnConflict<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ConflictError) {
      return await run();
    }
    throw error;
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes("UNIQUE constraint failed")
  );
}

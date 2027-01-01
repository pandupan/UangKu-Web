import type { CategoryItem } from "./columns";
import { categoryJson } from "./columns";
import type { Query } from "./d1";
import {
  formatD1Timestamp,
  insertRows,
  isUniqueViolation,
  jsonQuery,
  updateRow,
  writeAll,
} from "./d1";
import { ApiError } from "./http";

const SELECT_CATEGORY = `SELECT ${categoryJson("c")} AS "json" FROM "Category" c`;

export function categoriesQuery(
  db: D1Database,
  userId: string,
  kind: CategoryItem["kind"] | null = null
): Query<CategoryItem[]> {
  return jsonQuery(
    db
      .prepare(
        `${SELECT_CATEGORY} WHERE c."userId" = ?1 AND (?2 IS NULL OR c."kind" = ?2)
         ORDER BY c."kind", c."name"`
      )
      .bind(userId, kind)
  );
}

/** Menulis kategori lalu membacanya kembali. Nama yang sudah dipakai ditolak database. */
async function writeCategory(
  db: D1Database,
  userId: string,
  id: string,
  name: string | undefined,
  statement: D1PreparedStatement
): Promise<CategoryItem> {
  const saved = jsonQuery<CategoryItem>(
    db
      .prepare(`${SELECT_CATEGORY} WHERE c."id" = ? AND c."userId" = ?`)
      .bind(id, userId)
  );
  try {
    const [, result] = await writeAll(db, [statement, saved.statement]);
    const [category] = saved.read(result.results as never[]);
    if (!category) {
      throw new ApiError(404, "Kategori tidak ditemukan.");
    }
    return category;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ApiError(
        409,
        `Kategori "${name}" sudah ada untuk tipe ini.`,
        undefined,
        { cause: error }
      );
    }
    throw error;
  }
}

export function createCategory(
  db: D1Database,
  userId: string,
  input: Pick<CategoryItem, "kind" | "name"> & { color?: string; icon?: string }
): Promise<CategoryItem> {
  const id = crypto.randomUUID();
  const now = formatD1Timestamp();
  return writeCategory(
    db,
    userId,
    id,
    input.name,
    insertRows(db, "Category", [
      {
        id,
        userId,
        name: input.name,
        kind: input.kind,
        icon: input.icon ?? "tag",
        color: input.color ?? (input.kind === "INCOME" ? "#8AE8A8" : "#FFD54F"),
        createdAt: now,
        updatedAt: now,
      },
    ])
  );
}

export function updateCategory(
  db: D1Database,
  userId: string,
  id: string,
  changes: { color?: string; icon?: string; name?: string }
): Promise<CategoryItem> {
  return writeCategory(
    db,
    userId,
    id,
    changes.name,
    updateRow(
      db,
      "Category",
      { id, userId },
      {
        ...changes,
        updatedAt: formatD1Timestamp(),
      }
    )
  );
}

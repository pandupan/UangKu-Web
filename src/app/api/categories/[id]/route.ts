import { updateCategorySchema } from "@/lib/api-types";
import { updateCategory } from "@/lib/categories";
import { deleteOwnRow } from "@/lib/d1";
import { readJsonBody } from "@/lib/http";
import { userRoute } from "@/lib/user-route";

export const PATCH = userRoute<{ id: string }>(
  async ({ db, params, request, user }) => {
    const changes = updateCategorySchema.parse(await readJsonBody(request));
    return { category: await updateCategory(db, user.id, params.id, changes) };
  }
);

export const DELETE = userRoute<{ id: string }>(
  async ({ db, params: { id }, user }) => {
    await deleteOwnRow(
      db,
      "Category",
      { id, userId: user.id },
      "Kategori tidak ditemukan."
    );
    return { deleted: true, id };
  }
);

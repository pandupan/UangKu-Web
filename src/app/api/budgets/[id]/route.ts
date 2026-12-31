import { deleteOwnRow } from "@/lib/d1";
import { userRoute } from "@/lib/user-route";

export const DELETE = userRoute<{ id: string }>(
  async ({ db, params: { id }, user }) => {
    await deleteOwnRow(
      db,
      "Budget",
      { id, userId: user.id },
      "Anggaran tidak ditemukan."
    );
    return { deleted: true, id };
  }
);

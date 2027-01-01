import { updateRecurringSchema } from "@/lib/api-types";
import { deleteOwnRow } from "@/lib/d1";
import { readJsonBody } from "@/lib/http";
import { updateRecurring } from "@/lib/recurring";
import { userRoute } from "@/lib/user-route";

export const PATCH = userRoute<{ id: string }>(
  async ({ db, params, request, user }) => {
    const changes = updateRecurringSchema.parse(await readJsonBody(request));
    return { item: await updateRecurring(db, user, params.id, changes) };
  }
);

export const DELETE = userRoute<{ id: string }>(
  async ({ db, params: { id }, user }) => {
    await deleteOwnRow(
      db,
      "RecurringTransaction",
      { id, userId: user.id },
      "Transaksi berulang tidak ditemukan."
    );
    return { deleted: true, id };
  }
);

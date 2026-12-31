import { updateWalletSchema } from "@/lib/api-types";
import { readJsonBody } from "@/lib/http";
import { userRoute } from "@/lib/user-route";
import { removeWallet, updateWallet } from "@/lib/wallets";

export const PATCH = userRoute<{ id: string }>(
  async ({ db, params, request, user }) => {
    const changes = updateWalletSchema.parse(await readJsonBody(request));
    return { wallet: await updateWallet(db, user.id, params.id, changes) };
  }
);

export const DELETE = userRoute<{ id: string }>(
  async ({ db, params: { id }, user }) => {
    const archived = await removeWallet(db, user.id, id);
    return archived
      ? { deleted: false, archived: true, wallet: archived }
      : { deleted: true, archived: false, id };
  }
);

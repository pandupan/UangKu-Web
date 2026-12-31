import { createWalletSchema } from "@/lib/api-types";
import { readAll } from "@/lib/d1";
import { json, readJsonBody } from "@/lib/http";
import { userRoute } from "@/lib/user-route";
import {
  createWallet,
  isOwnOrShared,
  visibleWalletsQuery,
} from "@/lib/wallets";

export const GET = userRoute(async ({ db, timing, user }) => {
  const { visible } = await timing.measure("db", () =>
    readAll(db, { visible: visibleWalletsQuery(db, user.id) })
  );
  return {
    wallets: visible.filter(isOwnOrShared),
    partnerSharedWallets: visible.filter((wallet) => !isOwnOrShared(wallet)),
  };
});

export const POST = userRoute(async ({ db, request, user }) => {
  const input = createWalletSchema.parse(await readJsonBody(request));
  return json({ wallet: await createWallet(db, user.id, input) }, 201);
});

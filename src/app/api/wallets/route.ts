import { createWalletSchema } from "@/lib/api-types";
import { readAll } from "@/lib/d1";
import { json, readJsonBody } from "@/lib/http";
import { userRoute } from "@/lib/user-route";
import {
  archivedWalletsQuery,
  createWallet,
  isOwnOrShared,
  visibleWalletsQuery,
} from "@/lib/wallets";

export const GET = userRoute(async ({ db, timing, user }) => {
  const { archived, visible } = await timing.measure("db", () =>
    readAll(db, {
      archived: archivedWalletsQuery(db, user.id),
      visible: visibleWalletsQuery(db, user.id),
    })
  );
  return {
    wallets: visible.filter(isOwnOrShared),
    archivedWallets: archived,
    partnerSharedWallets: visible.filter((wallet) => !isOwnOrShared(wallet)),
  };
});

export const POST = userRoute(async ({ db, request, user }) => {
  const input = createWalletSchema.parse(await readJsonBody(request));
  return json({ wallet: await createWallet(db, user.id, input) }, 201);
});

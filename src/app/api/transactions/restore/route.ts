import { env } from "cloudflare:workers";
import { restoreTransactionSchema } from "@/lib/api-types";
import { readJsonBody } from "@/lib/http";
import { restoreTransactions } from "@/lib/transactions/remove";
import { userRoute } from "@/lib/user-route";

export const POST = userRoute(async ({ db, request, timing, user }) => {
  const { snapshot } = restoreTransactionSchema.parse(
    await readJsonBody(request)
  );
  const [{ undoToken }] = snapshot;
  return timing.measure("db", () =>
    restoreTransactions(db, env.BETTER_AUTH_SECRET, user.id, undoToken)
  );
});

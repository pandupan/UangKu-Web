import { env } from "cloudflare:workers";
import { updateTransactionSchema } from "@/lib/api-types";
import { retryOnConflict } from "@/lib/d1";
import { readJsonBody } from "@/lib/http";
import { getTransaction } from "@/lib/transactions/list";
import { deleteTransaction } from "@/lib/transactions/remove";
import { updateTransaction } from "@/lib/transactions/update";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute<{ id: string }>(
  async ({ db, params, timing, user }) => ({
    transaction: await timing.measure("db", () =>
      getTransaction(db, user.id, params.id)
    ),
  })
);

export const PATCH = userRoute<{ id: string }>(
  async ({ db, params, request, timing, user }) => {
    const changes = updateTransactionSchema.parse(await readJsonBody(request));
    return {
      transaction: await timing.measure("db", () =>
        retryOnConflict(() => updateTransaction(db, user, params.id, changes))
      ),
    };
  }
);

export const DELETE = userRoute<{ id: string }>(
  ({ db, params, timing, user }) =>
    timing.measure("db", () =>
      retryOnConflict(() =>
        deleteTransaction(db, env.BETTER_AUTH_SECRET, user.id, params.id)
      )
    )
);

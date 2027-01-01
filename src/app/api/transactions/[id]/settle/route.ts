import { settleTransactionSchema } from "@/lib/api-types";
import { readJsonBody } from "@/lib/http";
import { settleTransaction } from "@/lib/transactions/settle";
import { userRoute } from "@/lib/user-route";

export const POST = userRoute<{ id: string }>(
  async ({ db, params, request, timing, user }) => {
    const input = settleTransactionSchema.parse(await readJsonBody(request));
    return timing.measure("db", () =>
      settleTransaction(db, user.id, params.id, input)
    );
  }
);

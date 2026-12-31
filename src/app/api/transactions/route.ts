import { parseCreateTransactions } from "@/lib/api-types";
import { json, readJsonBody } from "@/lib/http";
import { createTransactions } from "@/lib/transactions/create";
import { listTransactions } from "@/lib/transactions/list";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(({ db, searchParams, timing, user }) =>
  timing.measure("db", () => listTransactions(db, user.id, searchParams))
);

export const POST = userRoute(async ({ db, request, timing, user }) => {
  const items = parseCreateTransactions(await readJsonBody(request));
  const transactions = await timing.measure("db", () =>
    createTransactions(db, user, items)
  );
  return json({ transactions, createdCount: transactions.length }, 201);
});

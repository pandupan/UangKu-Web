import { upsertBudgetSchema } from "@/lib/api-types";
import { budgetsQuery, saveBudget } from "@/lib/budgets";
import { readAll } from "@/lib/d1";
import { json, readJsonBody } from "@/lib/http";
import { monthRange } from "@/lib/period";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(async ({ db, searchParams, timing, user }) => {
  const { month } = monthRange(searchParams.get("month"));
  const { budgets } = await timing.measure("db", () =>
    readAll(db, { budgets: budgetsQuery(db, user.id, month) })
  );
  return { month, budgets };
});

export const POST = userRoute(async ({ db, request, timing, user }) => {
  const input = upsertBudgetSchema.parse(await readJsonBody(request));
  const budget = await timing.measure("db", () =>
    saveBudget(db, user.id, input)
  );
  return json({ budget }, 201);
});

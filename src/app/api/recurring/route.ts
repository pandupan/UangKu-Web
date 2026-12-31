import { createRecurringSchema } from "@/lib/api-types";
import { readAll } from "@/lib/d1";
import { json, readJsonBody } from "@/lib/http";
import { createRecurring, recurringQuery } from "@/lib/recurring";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(({ db, timing, user }) =>
  timing.measure("db", () =>
    readAll(db, { items: recurringQuery(db, user.id) })
  )
);

export const POST = userRoute(async ({ db, request, user }) => {
  const input = createRecurringSchema.parse(await readJsonBody(request));
  return json({ item: await createRecurring(db, user, input) }, 201);
});

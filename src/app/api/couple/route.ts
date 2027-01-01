import { createCoupleSpaceSchema } from "@/lib/api-types";
import { createCoupleSpace, getCouplePage } from "@/lib/couple";
import { json, readJsonBody } from "@/lib/http";
import { monthRange } from "@/lib/period";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(async ({ db, searchParams, timing, user }) => {
  const monthInput = searchParams.get("month");
  const range = monthInput ? monthRange(monthInput) : null;
  const activeSpace = await timing.measure("db", () =>
    getCouplePage(db, user.id, range)
  );
  // Aplikasi Android versi lama membaca `archivedSpaces.length`.
  return { month: range?.month ?? null, activeSpace, archivedSpaces: [] };
});

export const POST = userRoute(async ({ db, request, user }) => {
  const { name } = createCoupleSpaceSchema.parse(await readJsonBody(request));
  return json(await createCoupleSpace(db, user.id, name), 201);
});

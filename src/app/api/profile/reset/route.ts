import { resetAccountSchema, resetUserAccount } from "@/lib/account-reset";
import { readJsonBody } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";

export const POST = userRoute(async ({ db, request, timing, user }) => {
  limitPerMinute("reset", user.id, 5);
  resetAccountSchema.parse(await readJsonBody(request));
  return timing.measure("db", () => resetUserAccount(db, user.id));
});

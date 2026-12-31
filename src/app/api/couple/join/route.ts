import { joinCoupleSpaceSchema } from "@/lib/api-types";
import { joinCoupleSpace } from "@/lib/couple";
import { readJsonBody } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";

export const POST = userRoute(async ({ db, request, user }) => {
  limitPerMinute("couple-join", user.id, 10);
  const { inviteCode } = joinCoupleSpaceSchema.parse(
    await readJsonBody(request)
  );
  return {
    space: await joinCoupleSpace(db, user.id, inviteCode.toUpperCase()),
  };
});

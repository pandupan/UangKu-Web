import { leaveCoupleSpace } from "@/lib/couple";
import { userRoute } from "@/lib/user-route";

export const POST = userRoute(async ({ db, user }) => ({
  ok: true,
  unlinkedSpaceName: await leaveCoupleSpace(db, user.id),
}));

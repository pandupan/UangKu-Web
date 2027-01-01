import { getFriendsPage, lookupFriend } from "@/lib/friends";
import { ApiError } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(async ({ db, searchParams, timing, user }) => {
  const code = searchParams.get("lookup");
  if (code === null) {
    return timing.measure("db", () => getFriendsPage(db, user.id));
  }
  limitPerMinute("friends-lookup", user.id, 20);
  if (!code.trim()) {
    throw new ApiError(400, "Kode teman wajib diisi.");
  }
  const { candidate, relation } = await lookupFriend(db, user.id, code);
  return { candidate, relation };
});

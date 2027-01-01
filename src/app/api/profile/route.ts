import { updateProfileSchema } from "@/lib/api-types";
import { readJsonBody } from "@/lib/http";
import { getProfile, updateProfile } from "@/lib/profile";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(({ db, timing, user }) =>
  timing.measure("db", () => getProfile(db, user.id))
);

export const PATCH = userRoute(async ({ db, request, user }) => {
  const changes = updateProfileSchema.parse(await readJsonBody(request));
  return updateProfile(db, user.id, changes);
});

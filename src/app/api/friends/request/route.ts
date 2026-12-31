import { friendRequestSchema } from "@/lib/api-types";
import { requestFriend } from "@/lib/friends";
import { json, readJsonBody } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";

export const POST = userRoute(async ({ db, request, user }) => {
  limitPerMinute(
    "friends-request",
    user.id,
    15,
    "Terlalu banyak permintaan pertemanan dalam satu menit. Tunggu sebentar ya."
  );
  const { friendCode } = friendRequestSchema.parse(await readJsonBody(request));
  const { autoAccepted, friendship } = await requestFriend(
    db,
    user.id,
    friendCode
  );
  return autoAccepted
    ? { status: "ACCEPTED", autoAccepted, friendship }
    : json({ status: "PENDING", friendship }, 201);
});

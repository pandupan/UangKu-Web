import { friendActionSchema } from "@/lib/api-types";
import { answerFriendRequest, removeFriendship } from "@/lib/friends";
import { readJsonBody } from "@/lib/http";
import { userRoute } from "@/lib/user-route";

export const PATCH = userRoute<{ id: string }>(
  async ({ db, params: { id }, request, user }) => {
    const { action } = friendActionSchema.parse(await readJsonBody(request));
    const friendship = await answerFriendRequest(db, user.id, id, action);
    return friendship
      ? { ok: true, status: "ACCEPTED", friendship }
      : { ok: true, status: "REJECTED", id };
  }
);

export const DELETE = userRoute<{ id: string }>(
  async ({ db, params: { id }, user }) => {
    await removeFriendship(db, user.id, id);
    return { ok: true, deleted: true, id };
  }
);

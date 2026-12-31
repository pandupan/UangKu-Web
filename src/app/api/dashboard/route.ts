import { getDashboard } from "@/lib/dashboard";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(({ db, searchParams, timing, user }) =>
  timing.measure("db", () => getDashboard(db, user, searchParams.get("month")))
);

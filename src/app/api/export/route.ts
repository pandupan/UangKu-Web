import { buildExportFile, parseExportRequest } from "@/lib/export";
import { PRIVATE_NO_STORE } from "@/lib/http";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(async ({ db, searchParams, timing, user }) => {
  const { body, contentType, filename } = await timing.measure("export", () =>
    buildExportFile(db, user, parseExportRequest(searchParams))
  );
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": PRIVATE_NO_STORE,
    },
  });
});

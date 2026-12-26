import { env } from "cloudflare:workers";
import {
  buildExportCsv,
  buildExportJsonPayload,
  getUserAllCoupleSpaces,
  handleApiError,
  parseExportQuery,
  requireSession,
  TRANSACTION_INCLUDE,
} from "@/lib/api-helpers";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const parsed = parseExportQuery(new URL(request.url));

    const prisma = createPrismaClient(env.DB);
    const allSpaces = await getUserAllCoupleSpaces(prisma, user.id);
    const spaceIds = allSpaces.map((space) => space.id);

    const coupleSharedClause =
      spaceIds.length > 0
        ? {
            coupleSpaceId: { in: spaceIds },
            isCoupleShared: true,
            type: {
              in: ["INCOME" as const, "EXPENSE" as const, "TRANSFER" as const],
            },
          }
        : null;

    const scopeWhere = {
      OR: [
        { userId: user.id },
        ...(coupleSharedClause ? [coupleSharedClause] : []),
      ],
    };

    const transactions = await prisma.transaction.findMany({
      where: {
        AND: [
          scopeWhere,
          ...(parsed.start && parsed.end
            ? [
                {
                  date: {
                    gte: parsed.start,
                    lt: parsed.end,
                  },
                },
              ]
            : []),
        ],
      },
      include: TRANSACTION_INCLUDE,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });

    if (parsed.format === "json") {
      const payload = buildExportJsonPayload({
        scope: parsed.scope,
        label: parsed.label,
        month: parsed.month,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        transactions,
        userId: user.id,
      });

      return new Response(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="uangku-ekspor-${parsed.label}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const csv = buildExportCsv(transactions);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="uangku-ekspor-${parsed.label}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

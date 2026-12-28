import { env } from "cloudflare:workers";
import type { Prisma } from "@/generated/prisma/client";
import type { SplitModeValue, WalletDelta } from "@/lib/accounting";
import {
  calculateCreationDeltas,
  calculatePatunganSplit,
} from "@/lib/accounting";
import {
  ApiError,
  applyWalletDeltasInD1,
  assertWalletUsableByUser,
  getUserActiveCoupleSpace,
  handleApiError,
  parseMonthRange,
  parseTransactionDate,
  readJsonBody,
  requireSession,
  resolvePartnerWalletForEachPays,
  serializeTransaction,
  withTimingJson,
} from "@/lib/api-helpers";
import type { CreateTransactionInput } from "@/lib/api-types";
import {
  createTransactionsPayloadSchema,
  debtStatusSchema,
  transactionTypeSchema,
} from "@/lib/api-types";
import {
  applyPrivateNoStore,
  ServerTiming,
  TRANSACTION_LIST_SELECT,
} from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";
import { parseSafeStorageKey } from "@/lib/rate-limit";

interface CreateExecutionContext {
  activeSpace: Awaited<ReturnType<typeof getUserActiveCoupleSpace>>;
  prisma: AppPrismaClient;
  user: { id: string; name: string };
}

type SlimTransaction = Prisma.TransactionGetPayload<{
  select: typeof TRANSACTION_LIST_SELECT;
}>;

interface SingleCreateResult {
  deltas: WalletDelta[];
  transactions: SlimTransaction[];
}

function buildDebtStatusFilter(debtStatusParam: string | null) {
  if (!debtStatusParam) {
    return;
  }
  const normalized = debtStatusParam.trim().toUpperCase();
  if (normalized === "UNSETTLED" || normalized === "UNPAID_ALL") {
    return { in: ["UNPAID" as const, "PENDING_CONFIRMATION" as const] };
  }
  return debtStatusSchema.parse(normalized);
}

function parseTransactionQueryParams(url: URL) {
  const params = url.searchParams;
  const typeParam = params.get("type");
  const rawLimit = Number(params.get("limit") ?? "100");
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(Math.trunc(rawLimit), 500)
      : 100;

  return {
    parsedType: typeParam ? transactionTypeSchema.parse(typeParam) : undefined,
    walletId: params.get("walletId")?.trim() || undefined,
    categoryId: params.get("categoryId")?.trim() || undefined,
    friendId: params.get("friendId")?.trim() || undefined,
    debtStatusFilter: buildDebtStatusFilter(params.get("debtStatus")),
    coupleOnly:
      params.get("coupleOnly") === "true" || params.get("coupleOnly") === "1",
    search: (
      params.get("search")?.trim() ||
      params.get("q")?.trim() ||
      ""
    ).toLowerCase(),
    monthRange: params.get("month")
      ? parseMonthRange(params.get("month"))
      : null,
    limit,
  };
}

function buildTransactionScopeWhere(
  userId: string,
  activeSpaceId: string | null,
  coupleOnly: boolean
) {
  const coupleSharedClause = activeSpaceId
    ? {
        coupleSpaceId: activeSpaceId,
        isCoupleShared: true,
        type: {
          in: ["INCOME" as const, "EXPENSE" as const, "TRANSFER" as const],
        },
      }
    : null;

  const orClauses = [
    { userId },
    ...(coupleSharedClause ? [coupleSharedClause] : []),
  ];

  if (coupleOnly) {
    return {
      coupleSpaceId: activeSpaceId ?? "__none__",
      OR: orClauses,
    };
  }
  return { OR: orClauses };
}

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const query = parseTransactionQueryParams(new URL(request.url));

    const prisma = createPrismaClient(env.DB);
    const activeSpace = await timing.measure("db_space", () =>
      getUserActiveCoupleSpace(prisma, user.id)
    );
    const scopeWhere = buildTransactionScopeWhere(
      user.id,
      activeSpace?.id ?? null,
      query.coupleOnly
    );

    const transactions = await timing.measure("db_list", () =>
      prisma.transaction.findMany({
        where: {
          AND: [
            scopeWhere,
            ...(query.parsedType ? [{ type: query.parsedType }] : []),
            ...(query.walletId
              ? [
                  {
                    OR: [
                      { walletId: query.walletId },
                      { targetWalletId: query.walletId },
                      { partnerWalletId: query.walletId },
                      { settlementWalletId: query.walletId },
                    ],
                  },
                ]
              : []),
            ...(query.categoryId ? [{ categoryId: query.categoryId }] : []),
            ...(query.friendId
              ? [{ userId: user.id, counterpartyUserId: query.friendId }]
              : []),
            ...(query.debtStatusFilter
              ? [{ debtStatus: query.debtStatusFilter }]
              : []),
            ...(query.monthRange
              ? [
                  {
                    date: {
                      gte: query.monthRange.start,
                      lt: query.monthRange.end,
                    },
                  },
                ]
              : []),
          ],
        },
        select: TRANSACTION_LIST_SELECT,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: query.search ? Math.min(query.limit * 3, 500) : query.limit,
      })
    );

    const filtered = query.search
      ? transactions
          .filter((tx) => {
            const haystack = [
              tx.description,
              tx.counterpartyName ?? "",
              tx.counterpartyUser?.name ?? "",
              tx.category?.name ?? "",
              tx.wallet?.name ?? "",
              tx.targetWallet?.name ?? "",
              tx.partnerWallet?.name ?? "",
            ]
              .join(" ")
              .toLowerCase();
            return haystack.includes(query.search);
          })
          .slice(0, query.limit)
      : transactions;

    stopTotal();
    return withTimingJson(
      {
        transactions: filtered.map((tx) => serializeTransaction(tx)),
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}

async function assertCategoryUsable(
  prisma: AppPrismaClient,
  categoryId: string | null | undefined,
  userId: string
): Promise<string | null> {
  if (!categoryId) {
    return null;
  }
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, userId: true },
  });
  if (!category || category.userId !== userId) {
    throw new ApiError(400, "Kategori tidak ditemukan.");
  }
  return category.id;
}

async function resolveFriendCounterparty(
  prisma: AppPrismaClient,
  userId: string,
  counterpartyUserId?: string | null
): Promise<{ id: string; name: string } | null> {
  if (!counterpartyUserId) {
    return null;
  }
  const friendship = await prisma.friendship.findFirst({
    where: {
      status: "ACCEPTED",
      OR: [
        { userId, friendUserId: counterpartyUserId },
        { userId: counterpartyUserId, friendUserId: userId },
      ],
    },
    select: {
      userId: true,
      user: { select: { id: true, name: true } },
      friendUser: { select: { id: true, name: true } },
    },
  });
  if (!friendship) {
    throw new ApiError(403, "Pengguna tujuan bukan teman yang terhubung.");
  }
  const friend =
    friendship.userId === userId ? friendship.friendUser : friendship.user;
  return { id: friend.id, name: friend.name };
}

async function createEachPaysExpense(
  ctx: CreateExecutionContext,
  item: CreateTransactionInput,
  date: Date
): Promise<SingleCreateResult> {
  const { prisma, user, activeSpace } = ctx;

  if (!activeSpace) {
    throw new ApiError(
      400,
      "Kamu harus berada di Ruang Pasangan aktif untuk mencatat pengeluaran bayar masing-masing."
    );
  }
  if (!activeSpace.partner) {
    throw new ApiError(
      400,
      "Pasangan belum bergabung ke Ruang Pasangan. Undang pasangan dulu sebelum mencatat pengeluaran berdua."
    );
  }
  if (!item.walletId) {
    throw new ApiError(
      400,
      "Dompet kamu wajib dipilih untuk pengeluaran bayar masing-masing."
    );
  }

  const { walletId } = item;
  const partnerId = activeSpace.partner.id;
  const [categoryId, , partnerWalletId] = await Promise.all([
    assertCategoryUsable(prisma, item.categoryId, user.id),
    assertWalletUsableByUser(prisma, walletId, user.id, activeSpace.id),
    resolvePartnerWalletForEachPays(
      prisma,
      partnerId,
      activeSpace.id,
      item.partnerWalletId
    ),
  ]);

  const split = calculatePatunganSplit(
    item.amount,
    "EACH_PAYS",
    item.payerShareAmount,
    item.partnerShareAmount
  );

  const deltas = calculateCreationDeltas({
    userId: user.id,
    walletId,
    partnerWalletId,
    type: "EXPENSE",
    amount: item.amount,
    splitMode: "EACH_PAYS",
    payerShareAmount: split.payerShareAmount,
    partnerShareAmount: split.partnerShareAmount,
  });

  const created = await prisma.transaction.create({
    data: {
      userId: user.id,
      walletId,
      partnerWalletId,
      categoryId,
      coupleSpaceId: activeSpace.id,
      type: "EXPENSE",
      amount: item.amount,
      description: item.description,
      date,
      receiptKey: item.receiptKey ?? null,
      isCoupleShared: true,
      splitMode: "EACH_PAYS",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyUserId: partnerId,
      counterpartyName: activeSpace.partner.name,
    },
    select: TRANSACTION_LIST_SELECT,
  });

  return { transactions: [created], deltas };
}

async function createPatunganExpense(
  ctx: CreateExecutionContext,
  item: CreateTransactionInput,
  date: Date
): Promise<SingleCreateResult> {
  const { prisma, user, activeSpace } = ctx;

  if (!activeSpace) {
    throw new ApiError(
      400,
      "Kamu harus berada di Ruang Pasangan aktif untuk mencatat Patungan."
    );
  }
  if (!activeSpace.partner) {
    throw new ApiError(
      400,
      "Pasangan belum bergabung ke Ruang Pasangan. Undang pasangan dulu sebelum mencatat Patungan."
    );
  }
  if (!item.walletId) {
    throw new ApiError(400, "Dompet pembayar wajib dipilih untuk Patungan.");
  }

  const { walletId } = item;
  const [categoryId] = await Promise.all([
    assertCategoryUsable(prisma, item.categoryId, user.id),
    assertWalletUsableByUser(prisma, walletId, user.id, activeSpace.id),
  ]);

  const splitMode: SplitModeValue =
    item.splitMode === "CUSTOM" ? "CUSTOM" : "EQUAL";
  const split = calculatePatunganSplit(
    item.amount,
    splitMode,
    item.payerShareAmount,
    item.partnerShareAmount
  );

  const deltas = calculateCreationDeltas({
    userId: user.id,
    walletId,
    type: "EXPENSE",
    amount: item.amount,
    splitMode,
    payerShareAmount: split.payerShareAmount,
    partnerShareAmount: split.partnerShareAmount,
  });

  const parent = await prisma.transaction.create({
    data: {
      userId: user.id,
      walletId,
      categoryId,
      coupleSpaceId: activeSpace.id,
      type: "EXPENSE",
      amount: item.amount,
      description: item.description,
      date,
      receiptKey: item.receiptKey ?? null,
      isCoupleShared: true,
      splitMode,
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyUserId: activeSpace.partner.id,
      counterpartyName: activeSpace.partner.name,
    },
    select: TRANSACTION_LIST_SELECT,
  });

  const created = [parent];

  if (split.partnerShareAmount > 0) {
    const splitDescription = `Patungan: ${item.description}`;
    const [receivable, debt] = await Promise.all([
      prisma.transaction.create({
        data: {
          userId: user.id,
          categoryId,
          coupleSpaceId: activeSpace.id,
          type: "RECEIVABLE",
          amount: split.partnerShareAmount,
          description: splitDescription,
          date,
          receiptKey: item.receiptKey ?? null,
          isCoupleShared: true,
          counterpartyUserId: activeSpace.partner.id,
          counterpartyName: activeSpace.partner.name,
          debtStatus: "UNPAID",
          linkedTransactionId: parent.id,
        },
        select: TRANSACTION_LIST_SELECT,
      }),
      prisma.transaction.create({
        data: {
          userId: activeSpace.partner.id,
          coupleSpaceId: activeSpace.id,
          type: "DEBT",
          amount: split.partnerShareAmount,
          description: splitDescription,
          date,
          receiptKey: item.receiptKey ?? null,
          isCoupleShared: true,
          counterpartyUserId: user.id,
          counterpartyName: user.name,
          debtStatus: "UNPAID",
          linkedTransactionId: parent.id,
        },
        select: TRANSACTION_LIST_SELECT,
      }),
    ]);

    created.push(receivable, debt);
  }

  return { transactions: created, deltas };
}

async function createDirectPartnerDebtOrReceivable(
  ctx: CreateExecutionContext,
  item: CreateTransactionInput,
  date: Date
): Promise<SingleCreateResult> {
  const { prisma, user, activeSpace } = ctx;
  if (!activeSpace?.partner) {
    throw new ApiError(
      400,
      "Ruang Pasangan aktif dengan 2 anggota diperlukan untuk Hutang/Piutang antar pasangan."
    );
  }

  const { partner } = activeSpace;
  if (item.type === "RECEIVABLE" && !item.walletId) {
    throw new ApiError(400, "Dompet pemberi wajib dipilih untuk Piutang.");
  }

  const [categoryId] = await Promise.all([
    assertCategoryUsable(prisma, item.categoryId, user.id),
    item.type === "RECEIVABLE" && item.walletId
      ? assertWalletUsableByUser(prisma, item.walletId, user.id, activeSpace.id)
      : Promise.resolve(null),
  ]);

  const deltas = calculateCreationDeltas({
    userId: user.id,
    walletId: item.type === "RECEIVABLE" ? item.walletId : null,
    type: item.type,
    amount: item.amount,
    counterpartyUserId: partner.id,
  });

  const primary = await prisma.transaction.create({
    data: {
      userId: user.id,
      walletId: item.type === "RECEIVABLE" ? (item.walletId ?? null) : null,
      categoryId,
      coupleSpaceId: activeSpace.id,
      type: item.type,
      amount: item.amount,
      description: item.description,
      date,
      receiptKey: item.receiptKey ?? null,
      isCoupleShared: true,
      counterpartyUserId: partner.id,
      counterpartyName: partner.name,
      debtStatus: "UNPAID",
    },
    select: { id: true },
  });

  const mirroredType = item.type === "RECEIVABLE" ? "DEBT" : "RECEIVABLE";
  const mirrored = await prisma.transaction.create({
    data: {
      userId: partner.id,
      coupleSpaceId: activeSpace.id,
      type: mirroredType,
      amount: item.amount,
      description: item.description,
      date,
      receiptKey: item.receiptKey ?? null,
      isCoupleShared: true,
      counterpartyUserId: user.id,
      counterpartyName: user.name,
      debtStatus: "UNPAID",
      linkedTransactionId: primary.id,
    },
    select: TRANSACTION_LIST_SELECT,
  });

  const updatedPrimary = await prisma.transaction.update({
    where: { id: primary.id },
    data: { linkedTransactionId: mirrored.id },
    select: TRANSACTION_LIST_SELECT,
  });

  return { transactions: [updatedPrimary, mirrored], deltas };
}

async function createDirectFriendDebtOrReceivable(
  ctx: CreateExecutionContext,
  item: CreateTransactionInput,
  date: Date,
  categoryId: string | null,
  friend: { id: string; name: string }
): Promise<SingleCreateResult> {
  const { prisma, user } = ctx;

  // Compute deltas BEFORE linking so standalone RECEIVABLE deducts the lender's wallet.
  const deltas = calculateCreationDeltas({
    userId: user.id,
    walletId: item.type === "RECEIVABLE" ? item.walletId : null,
    type: item.type,
    amount: item.amount,
    counterpartyUserId: friend.id,
  });

  const primary = await prisma.transaction.create({
    data: {
      userId: user.id,
      walletId: item.type === "RECEIVABLE" ? (item.walletId ?? null) : null,
      categoryId,
      coupleSpaceId: null,
      type: item.type,
      amount: item.amount,
      description: item.description,
      date,
      receiptKey: item.receiptKey ?? null,
      isCoupleShared: false,
      counterpartyUserId: friend.id,
      counterpartyName: friend.name,
      debtStatus: "UNPAID",
    },
    select: { id: true },
  });

  // Mirrored friend row starts with ZERO wallet delta until confirmed settlement.
  const mirroredType = item.type === "RECEIVABLE" ? "DEBT" : "RECEIVABLE";
  const mirrored = await prisma.transaction.create({
    data: {
      userId: friend.id,
      coupleSpaceId: null,
      type: mirroredType,
      amount: item.amount,
      description: item.description,
      date,
      receiptKey: item.receiptKey ?? null,
      isCoupleShared: false,
      counterpartyUserId: user.id,
      counterpartyName: user.name,
      debtStatus: "UNPAID",
      linkedTransactionId: primary.id,
    },
    select: TRANSACTION_LIST_SELECT,
  });

  const updatedPrimary = await prisma.transaction.update({
    where: { id: primary.id },
    data: { linkedTransactionId: mirrored.id },
    select: TRANSACTION_LIST_SELECT,
  });

  return { transactions: [updatedPrimary, mirrored], deltas };
}

function buildStandardTxData(params: {
  activeSpaceId: string | null;
  categoryId: string | null;
  date: Date;
  friendCounterparty: { id: string; name: string } | null;
  item: CreateTransactionInput;
  sourceWallet: Awaited<ReturnType<typeof assertWalletUsableByUser>> | null;
  userId: string;
}) {
  const {
    activeSpaceId,
    categoryId,
    date,
    friendCounterparty,
    item,
    sourceWallet,
    userId,
  } = params;
  const isSharedWallet =
    sourceWallet?.type === "SHARED" && sourceWallet.coupleSpaceId !== null;
  const isCoupleShared =
    Boolean(item.isCoupleShared || isSharedWallet) && activeSpaceId !== null;
  const coupleSpaceId = isCoupleShared
    ? (sourceWallet?.coupleSpaceId ?? activeSpaceId)
    : null;
  const isDebtOrReceivable = item.type === "DEBT" || item.type === "RECEIVABLE";

  return {
    userId,
    walletId: item.type === "DEBT" ? null : (item.walletId ?? null),
    targetWalletId:
      item.type === "TRANSFER" ? (item.targetWalletId ?? null) : null,
    categoryId: item.type === "TRANSFER" ? null : categoryId,
    coupleSpaceId,
    type: item.type,
    amount: item.amount,
    description: item.description,
    date,
    receiptKey: item.receiptKey ?? null,
    isCoupleShared,
    splitMode: item.type === "EXPENSE" ? ("NONE" as const) : null,
    counterpartyUserId: isDebtOrReceivable
      ? (friendCounterparty?.id ?? null)
      : null,
    counterpartyName:
      item.counterpartyName?.trim() || friendCounterparty?.name || null,
    debtStatus: isDebtOrReceivable ? ("UNPAID" as const) : null,
  };
}

async function createStandardTransaction(
  ctx: CreateExecutionContext,
  item: CreateTransactionInput,
  date: Date
): Promise<SingleCreateResult> {
  const { prisma, user, activeSpace } = ctx;
  const activeSpaceId = activeSpace?.id ?? null;
  const isDebtOrReceivable = item.type === "DEBT" || item.type === "RECEIVABLE";

  const [categoryId, sourceWallet, , friendCounterparty] = await Promise.all([
    assertCategoryUsable(prisma, item.categoryId, user.id),
    item.walletId
      ? assertWalletUsableByUser(prisma, item.walletId, user.id, activeSpaceId)
      : Promise.resolve(null),
    item.targetWalletId
      ? assertWalletUsableByUser(
          prisma,
          item.targetWalletId,
          user.id,
          activeSpaceId
        )
      : Promise.resolve(null),
    isDebtOrReceivable
      ? resolveFriendCounterparty(prisma, user.id, item.counterpartyUserId)
      : Promise.resolve(null),
  ]);

  const data = buildStandardTxData({
    userId: user.id,
    activeSpaceId,
    sourceWallet,
    friendCounterparty,
    item,
    date,
    categoryId,
  });

  const deltas = calculateCreationDeltas({
    userId: user.id,
    walletId: data.walletId,
    targetWalletId: data.targetWalletId,
    type: item.type,
    amount: item.amount,
  });

  const created = await prisma.transaction.create({
    data,
    select: TRANSACTION_LIST_SELECT,
  });

  return { transactions: [created], deltas };
}

function assertOwnedReceiptKey(
  receiptKey: string | null | undefined,
  userId: string
): void {
  if (!receiptKey) {
    return;
  }
  const parsed = parseSafeStorageKey(receiptKey.split("/"));
  if (parsed?.folder !== "receipts" || parsed.ownerId !== userId) {
    throw new ApiError(403, "Lampiran struk bukan milik akun kamu.");
  }
}

async function executeSingleCreate(
  ctx: CreateExecutionContext,
  item: CreateTransactionInput
): Promise<SingleCreateResult> {
  assertOwnedReceiptKey(item.receiptKey, ctx.user.id);
  const date = parseTransactionDate(item.date);

  if (item.type === "EXPENSE" && item.splitMode === "EACH_PAYS") {
    return createEachPaysExpense(ctx, item, date);
  }

  const isPatunganSplit =
    item.type === "EXPENSE" &&
    (item.splitMode === "EQUAL" || item.splitMode === "CUSTOM");

  if (isPatunganSplit) {
    return createPatunganExpense(ctx, item, date);
  }

  const isPartnerLoan =
    (item.type === "DEBT" || item.type === "RECEIVABLE") &&
    ctx.activeSpace?.partner !== null &&
    ctx.activeSpace?.partner !== undefined &&
    item.counterpartyUserId === ctx.activeSpace.partner.id;

  if (isPartnerLoan) {
    return createDirectPartnerDebtOrReceivable(ctx, item, date);
  }

  const isFriendLoan =
    (item.type === "DEBT" || item.type === "RECEIVABLE") &&
    Boolean(item.counterpartyUserId);

  if (isFriendLoan) {
    if (item.type === "RECEIVABLE" && !item.walletId) {
      throw new ApiError(400, "Dompet pemberi wajib dipilih untuk Piutang.");
    }
    const [categoryId, friend] = await Promise.all([
      assertCategoryUsable(ctx.prisma, item.categoryId, ctx.user.id),
      resolveFriendCounterparty(
        ctx.prisma,
        ctx.user.id,
        item.counterpartyUserId
      ),
      item.type === "RECEIVABLE" && item.walletId
        ? assertWalletUsableByUser(
            ctx.prisma,
            item.walletId,
            ctx.user.id,
            ctx.activeSpace?.id ?? null
          )
        : Promise.resolve(null),
    ]);
    if (friend) {
      return createDirectFriendDebtOrReceivable(
        ctx,
        item,
        date,
        categoryId,
        friend
      );
    }
  }

  return createStandardTransaction(ctx, item, date);
}

export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      readJsonBody(request),
    ]);
    const parsed = createTransactionsPayloadSchema.parse(body);
    const items: CreateTransactionInput[] =
      "items" in parsed ? parsed.items : [parsed];

    const prisma = createPrismaClient(env.DB);
    const activeSpace = await timing.measure("db_space", () =>
      getUserActiveCoupleSpace(prisma, user.id)
    );
    const ctx: CreateExecutionContext = { prisma, user, activeSpace };

    const batchResult = await timing.measure("db_create", () =>
      items.reduce<
        Promise<{
          deltas: WalletDelta[];
          transactions: SingleCreateResult["transactions"];
        }>
      >(
        async (accPromise, item) => {
          const acc = await accPromise;
          const single = await executeSingleCreate(ctx, item);
          return {
            transactions: [...acc.transactions, ...single.transactions],
            deltas: [...acc.deltas, ...single.deltas],
          };
        },
        Promise.resolve({ transactions: [], deltas: [] })
      )
    );

    // Apply ALL wallet balance deltas across the entire batch in ONE atomic D1 round-trip
    await timing.measure("db_batch_deltas", () =>
      applyWalletDeltasInD1(env.DB, batchResult.deltas)
    );

    stopTotal();
    return withTimingJson(
      {
        transactions: batchResult.transactions.map((tx) =>
          serializeTransaction(tx)
        ),
        createdCount: batchResult.transactions.length,
      },
      timing,
      { status: 201 }
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}

import { z } from "zod";

export const MONTH_PARAM_REGEX = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
export const DATE_ONLY_PARAM_REGEX = /^\d{4}-\d{2}-\d{2}$/u;
export const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/u;

export const walletTypeSchema = z.enum([
  "CASH",
  "BANK",
  "EWALLET",
  "INVESTMENT",
  "SHARED",
]);
export const categoryKindSchema = z.enum(["EXPENSE", "INCOME"]);
export const transactionTypeSchema = z.enum([
  "INCOME",
  "EXPENSE",
  "TRANSFER",
  "DEBT",
  "RECEIVABLE",
]);
export const splitModeSchema = z.enum(["NONE", "EQUAL", "CUSTOM", "EACH_PAYS"]);
export const debtStatusSchema = z.enum([
  "UNPAID",
  "PENDING_CONFIRMATION",
  "SETTLED",
]);
export const recurringFrequencySchema = z.enum(["DAILY", "WEEKLY", "MONTHLY"]);
export const recurringTransactionTypeSchema = z.enum([
  "INCOME",
  "EXPENSE",
  "TRANSFER",
]);

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama tidak boleh kosong.")
      .max(100, "Nama maksimal 100 karakter.")
      .optional(),
    image: z.string().trim().max(500).nullable().optional(),
    emailWeeklyRecap: z.boolean().optional(),
    emailMonthlyRecap: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.image !== undefined ||
      data.emailWeeklyRecap !== undefined ||
      data.emailMonthlyRecap !== undefined,
    {
      message: "Minimal satu kolom profil harus diubah.",
    }
  );

export const sendRecapSchema = z.object({
  period: z.enum(["weekly", "monthly"]),
});

export const createWalletSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama Dompet wajib diisi.")
    .max(60, "Nama Dompet maksimal 60 karakter."),
  type: walletTypeSchema.default("CASH"),
  balance: z.number().int("Saldo harus berupa bilangan bulat IDR.").default(0),
  color: z.string().trim().regex(HEX_COLOR_REGEX).optional(),
  icon: z.string().trim().min(1).max(320).optional(),
  isSharedWithPartner: z.boolean().optional(),
  coupleSpaceId: z.string().trim().min(1).nullable().optional(),
});

export const updateWalletSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  type: walletTypeSchema.optional(),
  balance: z.number().int("Saldo harus berupa bilangan bulat IDR.").optional(),
  color: z.string().trim().regex(HEX_COLOR_REGEX).optional(),
  icon: z.string().trim().min(1).max(320).optional(),
  isSharedWithPartner: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama Kategori wajib diisi.")
    .max(50, "Nama Kategori maksimal 50 karakter."),
  kind: categoryKindSchema,
  icon: z.string().trim().min(1).max(40).optional(),
  color: z.string().trim().regex(HEX_COLOR_REGEX).optional(),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  color: z.string().trim().regex(HEX_COLOR_REGEX).optional(),
});

export const upsertBudgetSchema = z.object({
  categoryId: z.string().trim().min(1, "Kategori wajib dipilih."),
  month: z
    .string()
    .trim()
    .regex(MONTH_PARAM_REGEX, "Format bulan harus YYYY-MM."),
  limitAmount: z
    .number()
    .int("Batas Anggaran harus bilangan bulat IDR.")
    .positive("Batas Anggaran harus lebih dari Rp 0."),
});

export const createTransactionItemSchema = z.object({
  type: transactionTypeSchema,
  amount: z
    .number()
    .int("Nominal harus bilangan bulat IDR.")
    .positive("Nominal harus lebih dari Rp 0."),
  description: z
    .string()
    .trim()
    .min(1, "Deskripsi transaksi wajib diisi.")
    .max(240, "Deskripsi maksimal 240 karakter."),
  date: z.string().trim().min(1).optional(),
  walletId: z.string().trim().min(1).nullable().optional(),
  targetWalletId: z.string().trim().min(1).nullable().optional(),
  partnerWalletId: z.string().trim().min(1).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  receiptKey: z.string().trim().min(1).max(300).nullable().optional(),
  isCoupleShared: z.boolean().optional(),
  coupleSpaceId: z.string().trim().min(1).nullable().optional(),
  splitMode: splitModeSchema.nullable().optional(),
  payerShareAmount: z.number().int().nonnegative().nullable().optional(),
  partnerShareAmount: z.number().int().nonnegative().nullable().optional(),
  counterpartyName: z.string().trim().max(100).nullable().optional(),
  counterpartyUserId: z.string().trim().min(1).nullable().optional(),
});

export const createTransactionsPayloadSchema = z.union([
  z.object({
    items: z
      .array(createTransactionItemSchema)
      .min(1, "Minimal satu transaksi harus dikirim.")
      .max(50, "Maksimal 50 transaksi dalam satu batch."),
  }),
  createTransactionItemSchema,
]);

export const updateTransactionSchema = z.object({
  type: transactionTypeSchema.optional(),
  amount: z.number().int().positive().optional(),
  description: z.string().trim().min(1).max(240).optional(),
  date: z.string().trim().min(1).optional(),
  walletId: z.string().trim().min(1).nullable().optional(),
  targetWalletId: z.string().trim().min(1).nullable().optional(),
  partnerWalletId: z.string().trim().min(1).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  receiptKey: z.string().trim().min(1).max(300).nullable().optional(),
  isCoupleShared: z.boolean().optional(),
  splitMode: splitModeSchema.nullable().optional(),
  payerShareAmount: z.number().int().nonnegative().nullable().optional(),
  partnerShareAmount: z.number().int().nonnegative().nullable().optional(),
  counterpartyName: z.string().trim().max(100).nullable().optional(),
});

export const settleTransactionSchema = z.object({
  action: z.enum(["SETTLE_EXTERNAL", "MARK_PAID", "CONFIRM", "REJECT"]),
  walletId: z.string().trim().min(1).optional(),
  proofKey: z.string().trim().min(1).max(300).nullable().optional(),
});

export const createCoupleSpaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama Ruang Pasangan wajib diisi.")
    .max(80, "Nama Ruang Pasangan maksimal 80 karakter."),
});

export const joinCoupleSpaceSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(6, "Kode undangan minimal 6 karakter.")
    .max(12, "Kode undangan maksimal 12 karakter."),
});

export const friendRequestSchema = z.object({
  friendCode: z
    .string()
    .trim()
    .min(6, "Kode teman minimal 6 karakter.")
    .max(12, "Kode teman maksimal 12 karakter."),
});

export const friendActionSchema = z.object({
  action: z.enum(["ACCEPT", "REJECT"]),
});

export const createRecurringSchema = z
  .object({
    type: recurringTransactionTypeSchema,
    amount: z
      .number()
      .int("Nominal harus bilangan bulat IDR.")
      .positive("Nominal harus lebih dari Rp 0."),
    description: z
      .string()
      .trim()
      .min(1, "Deskripsi transaksi berulang wajib diisi.")
      .max(240, "Deskripsi maksimal 240 karakter."),
    walletId: z.string().trim().min(1, "Dompet wajib dipilih."),
    targetWalletId: z.string().trim().min(1).nullable().optional(),
    categoryId: z.string().trim().min(1).nullable().optional(),
    frequency: recurringFrequencySchema,
    dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
    startDate: z
      .string()
      .trim()
      .regex(DATE_ONLY_PARAM_REGEX, "Format tanggal mulai harus YYYY-MM-DD.")
      .optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === "TRANSFER") {
      if (!data.targetWalletId) {
        ctx.addIssue({
          code: "custom",
          message: "Dompet tujuan wajib dipilih untuk Transfer berulang.",
          path: ["targetWalletId"],
        });
      } else if (data.targetWalletId === data.walletId) {
        ctx.addIssue({
          code: "custom",
          message: "Dompet asal dan Dompet tujuan tidak boleh sama.",
          path: ["targetWalletId"],
        });
      }
    }
  });

export const updateRecurringSchema = z
  .object({
    type: recurringTransactionTypeSchema.optional(),
    amount: z.number().int().positive().optional(),
    description: z.string().trim().min(1).max(240).optional(),
    walletId: z.string().trim().min(1).nullable().optional(),
    targetWalletId: z.string().trim().min(1).nullable().optional(),
    categoryId: z.string().trim().min(1).nullable().optional(),
    frequency: recurringFrequencySchema.optional(),
    dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
    nextRunDate: z
      .string()
      .trim()
      .regex(
        DATE_ONLY_PARAM_REGEX,
        "Format tanggal berikutnya harus YYYY-MM-DD."
      )
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Minimal satu kolom transaksi berulang harus diubah.",
  });

export const transactionUndoSnapshotSchema = z.object({
  id: z.string().trim().min(1),
  userId: z.string().trim().min(1),
  walletId: z.string().trim().min(1).nullable().optional(),
  targetWalletId: z.string().trim().min(1).nullable().optional(),
  partnerWalletId: z.string().trim().min(1).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  coupleSpaceId: z.string().trim().min(1).nullable().optional(),
  type: transactionTypeSchema,
  amount: z.number().int().positive(),
  description: z.string().trim().min(1).max(240),
  date: z.string().trim().min(1),
  receiptKey: z.string().trim().min(1).max(300).nullable().optional(),
  isCoupleShared: z.boolean().default(false),
  splitMode: splitModeSchema.nullable().optional(),
  payerShareAmount: z.number().int().nonnegative().nullable().optional(),
  partnerShareAmount: z.number().int().nonnegative().nullable().optional(),
  counterpartyName: z.string().trim().max(100).nullable().optional(),
  counterpartyUserId: z.string().trim().min(1).nullable().optional(),
  debtStatus: debtStatusSchema.nullable().optional(),
  linkedTransactionId: z.string().trim().min(1).nullable().optional(),
  settlementWalletId: z.string().trim().min(1).nullable().optional(),
  settlementProofKey: z.string().trim().min(1).max(300).nullable().optional(),
  settledAt: z.string().trim().min(1).nullable().optional(),
});

export const restoreTransactionSchema = z.object({
  snapshot: z
    .array(transactionUndoSnapshotSchema)
    .min(1, "Snapshot transaksi tidak boleh kosong.")
    .max(10, "Maksimal 10 transaksi dapat dipulihkan sekaligus."),
});

export type CreateTransactionInput = z.infer<
  typeof createTransactionItemSchema
>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type SettleTransactionInput = z.infer<typeof settleTransactionSchema>;
export type FriendRequestInput = z.infer<typeof friendRequestSchema>;
export type FriendActionInput = z.infer<typeof friendActionSchema>;
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;
export type UpdateRecurringInput = z.infer<typeof updateRecurringSchema>;
export type TransactionUndoSnapshot = z.infer<
  typeof transactionUndoSnapshotSchema
>;
export type RestoreTransactionInput = z.infer<typeof restoreTransactionSchema>;

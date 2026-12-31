import { z } from "zod";
import { isCalendarDate, MONTH_REGEX } from "./period";

const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/u;
/** Rp 1 triliun. Jauh di bawah batas bilangan aman walau dijumlahkan ribuan kali. */
const MAX_AMOUNT = 1_000_000_000_000;
const MAX_BALANCE = 1_000_000_000_000_000;

const idSchema = z.string().trim().min(1).max(100);
const storageKeySchema = z.string().trim().min(1).max(300);
const colorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, "Warna harus berupa kode seperti #FFD54F.");
const amountSchema = z
  .number("Nominal wajib diisi dengan angka.")
  .int("Nominal harus bilangan bulat tanpa desimal.")
  .positive("Nominal harus lebih dari Rp 0.")
  .max(MAX_AMOUNT, "Nominal maksimal Rp 1 triliun.");
const shareSchema = z.number().int().nonnegative().max(MAX_AMOUNT);
const balanceSchema = z
  .number("Saldo wajib diisi dengan angka.")
  .int("Saldo harus berupa bilangan bulat tanpa desimal.")
  .min(-MAX_BALANCE, "Saldo terlalu kecil.")
  .max(MAX_BALANCE, "Saldo terlalu besar.");
const descriptionSchema = z
  .string("Deskripsi wajib diisi.")
  .trim()
  .min(1, "Deskripsi wajib diisi.")
  .max(240, "Deskripsi maksimal 240 karakter.");
const dateTimeSchema = z.string().trim().min(1).max(40);
const dateSchema = z
  .string()
  .trim()
  .refine(
    isCalendarDate,
    "Tanggal harus berformat YYYY-MM-DD dan benar-benar ada."
  );
const walletNameSchema = z
  .string("Nama Dompet wajib diisi.")
  .trim()
  .min(1, "Nama Dompet wajib diisi.")
  .max(60, "Nama Dompet maksimal 60 karakter.");
const categoryNameSchema = z
  .string("Nama Kategori wajib diisi.")
  .trim()
  .min(1, "Nama Kategori wajib diisi.")
  .max(50, "Nama Kategori maksimal 50 karakter.");

const hasChanges = (data: object) =>
  Object.values(data).some((value) => value !== undefined);

const walletTypeSchema = z.enum([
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
const splitModeSchema = z.enum(["NONE", "EQUAL", "CUSTOM", "EACH_PAYS"]);
export const debtStatusSchema = z.enum([
  "UNPAID",
  "PENDING_CONFIRMATION",
  "SETTLED",
]);
const recurringFrequencySchema = z.enum(["DAILY", "WEEKLY", "MONTHLY"]);
const recurringTransactionTypeSchema = z.enum([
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
  .refine(hasChanges, "Tidak ada yang diubah.");

export const sendRecapSchema = z.object({
  period: z.enum(["weekly", "monthly"]),
});

export const createWalletSchema = z.object({
  name: walletNameSchema,
  type: walletTypeSchema.default("CASH"),
  balance: balanceSchema.default(0),
  color: colorSchema.optional(),
  icon: z.string().trim().min(1).max(320).optional(),
  isSharedWithPartner: z.boolean().optional(),
  coupleSpaceId: idSchema.nullable().optional(),
});

export const updateWalletSchema = z.object({
  name: walletNameSchema.optional(),
  type: walletTypeSchema.optional(),
  balance: balanceSchema.optional(),
  color: colorSchema.optional(),
  icon: z.string().trim().min(1).max(320).optional(),
  isSharedWithPartner: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const createCategorySchema = z.object({
  name: categoryNameSchema,
  kind: categoryKindSchema,
  icon: z.string().trim().min(1).max(40).optional(),
  color: colorSchema.optional(),
});

export const updateCategorySchema = z.object({
  name: categoryNameSchema.optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  color: colorSchema.optional(),
});

export const upsertBudgetSchema = z.object({
  categoryId: z
    .string("Kategori wajib dipilih.")
    .trim()
    .min(1, "Kategori wajib dipilih.")
    .max(100),
  month: z.string().trim().regex(MONTH_REGEX, "Format bulan harus YYYY-MM."),
  limitAmount: z
    .number("Batas Anggaran wajib diisi dengan angka.")
    .int("Batas Anggaran harus bilangan bulat tanpa desimal.")
    .positive("Batas Anggaran harus lebih dari Rp 0.")
    .max(MAX_AMOUNT, "Batas Anggaran maksimal Rp 1 triliun."),
});

export const createTransactionItemSchema = z.object({
  type: transactionTypeSchema,
  amount: amountSchema,
  description: descriptionSchema,
  date: dateTimeSchema.optional(),
  walletId: idSchema.nullable().optional(),
  targetWalletId: idSchema.nullable().optional(),
  partnerWalletId: idSchema.nullable().optional(),
  categoryId: idSchema.nullable().optional(),
  receiptKey: storageKeySchema.nullable().optional(),
  isCoupleShared: z.boolean().optional(),
  coupleSpaceId: idSchema.nullable().optional(),
  splitMode: splitModeSchema.nullable().optional(),
  payerShareAmount: shareSchema.nullable().optional(),
  partnerShareAmount: shareSchema.nullable().optional(),
  counterpartyName: z.string().trim().max(100).nullable().optional(),
  counterpartyUserId: idSchema.nullable().optional(),
});

const transactionBatchSchema = z.object({
  items: z
    .array(createTransactionItemSchema)
    .min(1, "Minimal satu transaksi harus dikirim.")
    .max(50, "Maksimal 50 transaksi dalam satu batch."),
});

/** Menerima satu transaksi, atau `{ items: [...] }` untuk banyak transaksi sekaligus. */
export function parseCreateTransactions(
  body: unknown
): CreateTransactionInput[] {
  return typeof body === "object" && body !== null && "items" in body
    ? transactionBatchSchema.parse(body).items
    : [createTransactionItemSchema.parse(body)];
}

export const updateTransactionSchema = z.object({
  type: transactionTypeSchema.optional(),
  amount: amountSchema.optional(),
  description: descriptionSchema.optional(),
  date: dateTimeSchema.optional(),
  walletId: idSchema.nullable().optional(),
  targetWalletId: idSchema.nullable().optional(),
  partnerWalletId: idSchema.nullable().optional(),
  categoryId: idSchema.nullable().optional(),
  receiptKey: storageKeySchema.nullable().optional(),
  isCoupleShared: z.boolean().optional(),
  splitMode: splitModeSchema.nullable().optional(),
  payerShareAmount: shareSchema.nullable().optional(),
  partnerShareAmount: shareSchema.nullable().optional(),
  counterpartyName: z.string().trim().max(100).nullable().optional(),
});

export const settleTransactionSchema = z.object({
  action: z.enum(["SETTLE_EXTERNAL", "MARK_PAID", "CONFIRM", "REJECT"]),
  walletId: idSchema.optional(),
  proofKey: storageKeySchema.nullable().optional(),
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

export const createRecurringSchema = z.object({
  type: recurringTransactionTypeSchema,
  amount: amountSchema,
  description: descriptionSchema,
  walletId: z
    .string("Dompet wajib dipilih.")
    .trim()
    .min(1, "Dompet wajib dipilih.")
    .max(100),
  targetWalletId: idSchema.nullable().optional(),
  categoryId: idSchema.nullable().optional(),
  frequency: recurringFrequencySchema,
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  startDate: dateSchema.optional(),
  isActive: z.boolean().optional(),
});

export const updateRecurringSchema = z
  .object({
    type: recurringTransactionTypeSchema.optional(),
    amount: amountSchema.optional(),
    description: descriptionSchema.optional(),
    walletId: idSchema.nullable().optional(),
    targetWalletId: idSchema.nullable().optional(),
    categoryId: idSchema.nullable().optional(),
    frequency: recurringFrequencySchema.optional(),
    dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
    nextRunDate: dateSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(hasChanges, "Tidak ada yang diubah.");

/** Hanya `undoToken` yang dipakai. Isi catatan lain di `snapshot` tidak dipercaya. */
export const restoreTransactionSchema = z.object({
  snapshot: z
    .array(z.object({ undoToken: z.string().max(50_000).optional() }))
    .min(1, "Tidak ada transaksi yang bisa dikembalikan.")
    .max(10, "Maksimal 10 transaksi dapat dikembalikan sekaligus."),
});

export type CreateTransactionInput = z.infer<
  typeof createTransactionItemSchema
>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type SettleTransactionInput = z.infer<typeof settleTransactionSchema>;
export type CreateWalletInput = z.infer<typeof createWalletSchema>;
export type UpdateWalletInput = z.infer<typeof updateWalletSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;
export type UpdateRecurringInput = z.infer<typeof updateRecurringSchema>;

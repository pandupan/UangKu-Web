import { apiFetch } from "./api";
import type { FormContext, TransactionForm } from "./transaction-form";
import {
  buildPayload,
  toForm,
  validateForm,
  withDefaults,
} from "./transaction-form";
import type {
  CategoryItem,
  VoiceCategorizeResponse,
  VoiceCategoryDraftItem,
  VoiceDraftItem,
  VoiceFriendCandidate,
  VoiceSettlementDraftItem,
  VoiceWalletDraftItem,
  WalletItem,
} from "./types";

/** Catatan hasil bacaan AI, dalam bentuk isian yang sama dengan lembar catat. */
export interface NoteDraft {
  /** Teman yang namanya mirip, bila belum pasti yang mana. */
  candidates: VoiceFriendCandidate[];
  form: TransactionForm;
  id: string;
}

/** Semua yang menunggu dicek pengguna sebelum disimpan. */
export interface Drafts {
  categories: VoiceCategoryDraftItem[];
  notes: NoteDraft[];
  settlements: VoiceSettlementDraftItem[];
  wallets: VoiceWalletDraftItem[];
}

/** Dompet dan kategori yang baru akan dibuat memakai id sementaranya. */
function toNote(draft: VoiceDraftItem): NoteDraft {
  const { friendCandidates = [] } = draft;
  return {
    candidates:
      friendCandidates.length > 1 && !draft.counterpartyUserId
        ? friendCandidates
        : [],
    form: toForm({
      ...draft,
      categoryId: draft.newCategoryTempId ?? draft.categoryId,
      targetWalletId: draft.newTargetWalletTempId ?? draft.targetWalletId,
      walletId: draft.newWalletTempId ?? draft.walletId,
    }),
    id: draft.tempId,
  };
}

export function toDrafts(response: VoiceCategorizeResponse): Drafts {
  return {
    categories: response.categoryDrafts ?? [],
    notes: response.drafts.map(toNote),
    settlements: response.settlementDrafts ?? [],
    wallets: response.walletDrafts ?? [],
  };
}

export function isPayable(settlement: VoiceSettlementDraftItem): boolean {
  return (
    settlement.transactionId !== null &&
    settlement.action !== "WAIT_DEBTOR" &&
    settlement.action !== "UNMATCHED"
  );
}

export function countDrafts(drafts: Drafts): number {
  return (
    drafts.categories.length +
    drafts.notes.length +
    drafts.settlements.filter(isPayable).length +
    drafts.wallets.length
  );
}

/** Pilihan di lembar catat, termasuk dompet dan kategori yang baru akan dibuat. */
export function getDraftContext(
  drafts: Drafts,
  context: Pick<FormContext, "categories" | "couple" | "wallets">
): FormContext {
  const newWallets = drafts.wallets.map(
    ({ tempId, ...wallet }): WalletItem => ({
      ...wallet,
      coupleSpaceId: null,
      id: tempId,
      isArchived: false,
      isSharedWithPartner: false,
      userId: "",
    })
  );
  const newCategories = drafts.categories.map(
    ({ tempId, ...category }): CategoryItem => ({
      ...category,
      id: tempId,
      isDefault: false,
      userId: "",
    })
  );
  return {
    categories: [...context.categories, ...newCategories],
    couple: context.couple,
    editing: null,
    wallets: [
      ...context.wallets.filter((wallet) => !wallet.isArchived),
      ...newWallets,
    ],
  };
}

export function findDraftProblem(
  { notes }: Drafts,
  context: FormContext
): string | null {
  for (const { form } of notes) {
    const problem = validateForm(withDefaults(form, context, null), context);
    if (problem) {
      return `${form.description || "Catatan"}: ${problem}`;
    }
  }
  return null;
}

const post = <T>(path: string, body: unknown) =>
  apiFetch<T>(path, { body: JSON.stringify(body), method: "POST" });

/** Sisa draf setelah gagal di tengah, supaya yang sudah tersimpan tidak disimpan dua kali. */
export function withoutSaved(
  drafts: Drafts,
  saved: ReadonlyMap<string, string>
): Drafts {
  const isWaiting = ({ tempId }: { tempId: string }) => !saved.has(tempId);
  const toRealId = (id: string) => saved.get(id) ?? id;
  return {
    categories: drafts.categories.filter(isWaiting),
    notes: drafts.notes.map((note) => ({
      ...note,
      form: {
        ...note.form,
        categoryId: toRealId(note.form.categoryId),
        targetWalletId: toRealId(note.form.targetWalletId),
        walletId: toRealId(note.form.walletId),
      },
    })),
    settlements: drafts.settlements.filter(isWaiting),
    wallets: drafts.wallets.filter(isWaiting),
  };
}

/**
 * Menyimpan semuanya: dompet dan kategori baru dulu, lalu pelunasan, lalu
 * catatan. `saved` diisi id asli setiap yang berhasil. Hasilnya tanggal catatan
 * yang tersimpan.
 */
export async function saveDrafts(
  drafts: Drafts,
  context: FormContext,
  saved: Map<string, string>
): Promise<string[]> {
  const created = await Promise.allSettled([
    ...drafts.wallets.map(async ({ tempId, ...draft }) => {
      const { balance, color, icon, name, type } = draft;
      const { wallet } = await post<{ wallet: WalletItem }>("/api/wallets", {
        balance,
        color,
        icon,
        name,
        type,
      });
      saved.set(tempId, wallet.id);
    }),
    ...drafts.categories.map(async ({ color, icon, kind, name, tempId }) => {
      const { category } = await post<{ category: CategoryItem }>(
        "/api/categories",
        { color, icon, kind, name }
      );
      saved.set(tempId, category.id);
    }),
  ]);
  const failure = created.find((result) => result.status === "rejected");
  if (failure) {
    throw failure.reason;
  }

  const toRealId = (id?: string | null) => (id ? (saved.get(id) ?? id) : null);
  for (const settlement of drafts.settlements.filter(isPayable)) {
    const { action, tempId, transactionId, walletId } = settlement;
    // biome-ignore lint/performance/noAwaitInLoops: satu per satu supaya saldo dompet yang sama tidak bentrok
    await post(`/api/transactions/${transactionId}/settle`, {
      action,
      walletId: toRealId(walletId ?? context.wallets[0]?.id),
    });
    saved.set(tempId, tempId);
  }

  const items = drafts.notes.map(({ form }) => {
    const payload = buildPayload(withDefaults(form, context, null), context);
    return {
      ...payload,
      categoryId: toRealId(payload.categoryId),
      targetWalletId: toRealId(payload.targetWalletId),
      walletId: toRealId(payload.walletId),
    };
  });
  if (items.length > 0) {
    await post("/api/transactions", { items });
  }
  return items.map((item) => item.date);
}

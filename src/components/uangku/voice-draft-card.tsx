"use client";

import { Trash2, Users } from "lucide-react";
import { useMemo } from "react";
import type { TransactionTypeValue } from "@/lib/accounting";
import { formatIDR } from "@/lib/accounting";
import { parseIntegerIDR, splitEqualIDR } from "./api";
import { StickerDatePicker } from "./sticker-date-picker";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";
import { TransactionTypeBadge } from "./stickers";
import type {
  CategoryItem,
  PartnerWalletBrief,
  SplitModeValue,
  VoiceCategoryDraftItem,
  VoiceDraftItem,
  VoiceWalletDraftItem,
  WalletItem,
} from "./types";
import { WalletIcon } from "./wallet-icons";

const PENDING_WALLET_PREFIX = "__new_wallet__:";
const PENDING_CATEGORY_PREFIX = "__new_category__:";

type CoupleShareUiMode = "NONE" | "EACH_PAYS" | "TALANGI";

const DRAFT_TYPE_OPTIONS: StickerSelectOption[] = [
  { value: "EXPENSE", label: "Pengeluaran" },
  { value: "INCOME", label: "Pemasukan" },
  { value: "TRANSFER", label: "Transfer" },
  { value: "DEBT", label: "Hutang" },
  { value: "RECEIVABLE", label: "Piutang" },
];

const COUPLE_MODE_OPTIONS: StickerSelectOption[] = [
  {
    value: "NONE",
    label: "Catat biasa (tanpa bagi)",
    subtitle: "Pengeluaran pribadi biasa",
  },
  {
    value: "EACH_PAYS",
    label: "Bayar masing-masing (potong dompet berdua)",
    subtitle: "Saldo dompet kamu dan pasangan langsung berkurang",
  },
  {
    value: "TALANGI",
    label: "Saya talangi dulu (patungan 50/50 atau kustom)",
    subtitle: "Catat piutang ke pasangan dengan konfirmasi pelunasan",
  },
];

function getCoupleUiMode(splitMode: SplitModeValue): CoupleShareUiMode {
  if (splitMode === "EACH_PAYS") {
    return "EACH_PAYS";
  }
  if (splitMode === "EQUAL" || splitMode === "CUSTOM") {
    return "TALANGI";
  }
  return "NONE";
}

interface DraftCoupleControlsProps {
  draft: VoiceDraftItem;
  index: number;
  onChange: (updated: VoiceDraftItem) => void;
  partnerName: string | null;
  partnerWallets: readonly PartnerWalletBrief[];
}

function DraftCoupleControls({
  draft,
  index,
  partnerName,
  partnerWallets,
  onChange,
}: DraftCoupleControlsProps) {
  const uiMode = getCoupleUiMode(draft.splitMode);
  const partnerLabel = partnerName ?? "Pasangan";

  const partnerWalletOptions = useMemo<StickerSelectOption[]>(
    () =>
      partnerWallets.map((pw) => ({
        value: pw.id,
        label: pw.name,
        subtitle: pw.isSharedWithPartner ? "Dibagikan" : "Dompet pasangan",
        icon: <WalletIcon icon={pw.icon} size="xs" type={pw.type} />,
      })),
    [partnerWallets]
  );

  function handleCoupleModeChange(nextUiMode: CoupleShareUiMode) {
    if (nextUiMode === "NONE") {
      onChange({
        ...draft,
        isCoupleShared: false,
        splitMode: "NONE",
        payerShareAmount: null,
        partnerShareAmount: null,
        partnerWalletId: null,
      });
      return;
    }

    const equalSplit = splitEqualIDR(draft.amount);
    if (nextUiMode === "EACH_PAYS") {
      onChange({
        ...draft,
        isCoupleShared: true,
        splitMode: "EACH_PAYS",
        payerShareAmount: draft.payerShareAmount ?? equalSplit.payerShareAmount,
        partnerShareAmount:
          draft.partnerShareAmount ?? equalSplit.partnerShareAmount,
        partnerWalletId: draft.partnerWalletId ?? partnerWallets[0]?.id ?? null,
      });
      return;
    }

    onChange({
      ...draft,
      isCoupleShared: true,
      splitMode: "EQUAL",
      payerShareAmount: equalSplit.payerShareAmount,
      partnerShareAmount: equalSplit.partnerShareAmount,
      partnerWalletId: null,
    });
  }

  function handleTalangiSplitStyle(mode: "EQUAL" | "CUSTOM") {
    if (mode === "EQUAL") {
      const split = splitEqualIDR(draft.amount);
      onChange({
        ...draft,
        splitMode: "EQUAL",
        payerShareAmount: split.payerShareAmount,
        partnerShareAmount: split.partnerShareAmount,
      });
      return;
    }
    const split = splitEqualIDR(draft.amount);
    onChange({
      ...draft,
      splitMode: "CUSTOM",
      payerShareAmount: draft.payerShareAmount ?? split.payerShareAmount,
      partnerShareAmount: draft.partnerShareAmount ?? split.partnerShareAmount,
    });
  }

  const defaultSplit = splitEqualIDR(draft.amount);
  const payerPreview = draft.payerShareAmount ?? defaultSplit.payerShareAmount;
  const partnerPreview =
    draft.partnerShareAmount ?? defaultSplit.partnerShareAmount;

  return (
    <div className="space-y-3 rounded-xl border-2 border-[#111111] bg-[#1E1C36] p-3 text-xs">
      <div className="flex items-center gap-1.5 font-bold text-[#FFD54F]">
        <Users aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        <span>Mode Ruang Pasangan ({partnerLabel})</span>
      </div>

      <StickerSelect
        id={`draft-couple-mode-${draft.tempId}`}
        onChange={(val) => handleCoupleModeChange(val as CoupleShareUiMode)}
        options={COUPLE_MODE_OPTIONS}
        triggerTestId={`voice-draft-couple-mode-${index}`}
        value={uiMode}
      />

      {uiMode === "EACH_PAYS" ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label
                className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                htmlFor={`draft-each-payer-${draft.tempId}`}
              >
                Porsi Kamu (Rp)
              </label>
              <input
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                data-testid={`voice-draft-payer-share-${index}`}
                id={`draft-each-payer-${draft.tempId}`}
                inputMode="numeric"
                onChange={(e) => {
                  const nextPayer = parseIntegerIDR(e.target.value);
                  onChange({
                    ...draft,
                    payerShareAmount: nextPayer,
                    partnerShareAmount: Math.max(0, draft.amount - nextPayer),
                  });
                }}
                type="text"
                value={draft.payerShareAmount ?? defaultSplit.payerShareAmount}
              />
            </div>

            <div>
              <label
                className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                htmlFor={`draft-each-partner-${draft.tempId}`}
              >
                Porsi {partnerLabel} (Rp)
              </label>
              <input
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                data-testid={`voice-draft-partner-share-${index}`}
                id={`draft-each-partner-${draft.tempId}`}
                inputMode="numeric"
                onChange={(e) => {
                  const nextPartner = parseIntegerIDR(e.target.value);
                  onChange({
                    ...draft,
                    partnerShareAmount: nextPartner,
                    payerShareAmount: Math.max(0, draft.amount - nextPartner),
                  });
                }}
                type="text"
                value={
                  draft.partnerShareAmount ?? defaultSplit.partnerShareAmount
                }
              />
            </div>
          </div>

          {partnerWalletOptions.length > 0 ? (
            <div>
              <label
                className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                htmlFor={`draft-partner-wallet-${draft.tempId}`}
              >
                Dompet {partnerLabel}
              </label>
              <StickerSelect
                id={`draft-partner-wallet-${draft.tempId}`}
                onChange={(val) =>
                  onChange({ ...draft, partnerWalletId: val || null })
                }
                options={partnerWalletOptions}
                placeholder={`Pilih dompet ${partnerLabel}`}
                triggerTestId={`voice-draft-partner-wallet-${index}`}
                value={draft.partnerWalletId ?? partnerWallets[0]?.id ?? ""}
              />
            </div>
          ) : null}

          <p className="rounded-xl border border-white/15 bg-[#161618] px-3 py-2 text-[11px] leading-relaxed text-[#8AE8A8]">
            Saldo dompet kamu dan pasangan langsung berkurang sesuai porsi
            masing-masing, tanpa hutang.
          </p>
        </div>
      ) : null}

      {uiMode === "TALANGI" ? (
        <div className="space-y-2.5">
          <div className="flex gap-1.5">
            <button
              aria-pressed={draft.splitMode === "EQUAL"}
              className={`sticker-btn t-btn t-focus flex-1 rounded-full px-3 py-1.5 text-xs font-bold ${
                draft.splitMode === "EQUAL"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#2C294A] text-[#FAF8F4]"
              }`}
              onClick={() => handleTalangiSplitStyle("EQUAL")}
              type="button"
            >
              Bagi Rata 50/50
            </button>
            <button
              aria-pressed={draft.splitMode === "CUSTOM"}
              className={`sticker-btn t-btn t-focus flex-1 rounded-full px-3 py-1.5 text-xs font-bold ${
                draft.splitMode === "CUSTOM"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#2C294A] text-[#FAF8F4]"
              }`}
              onClick={() => handleTalangiSplitStyle("CUSTOM")}
              type="button"
            >
              Porsi Kustom
            </button>
          </div>

          {draft.splitMode === "CUSTOM" ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label
                  className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                  htmlFor={`draft-talangi-payer-${draft.tempId}`}
                >
                  Porsi Kamu (Rp)
                </label>
                <input
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                  id={`draft-talangi-payer-${draft.tempId}`}
                  inputMode="numeric"
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      payerShareAmount: parseIntegerIDR(e.target.value),
                    })
                  }
                  type="text"
                  value={draft.payerShareAmount ?? 0}
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                  htmlFor={`draft-talangi-partner-${draft.tempId}`}
                >
                  Porsi {partnerLabel} (Rp)
                </label>
                <input
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                  id={`draft-talangi-partner-${draft.tempId}`}
                  inputMode="numeric"
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      partnerShareAmount: parseIntegerIDR(e.target.value),
                    })
                  }
                  type="text"
                  value={draft.partnerShareAmount ?? 0}
                />
              </div>
            </div>
          ) : (
            <p className="rounded-xl border border-white/15 bg-[#161618] px-3 py-2 text-[11px] text-[#D0CCDC]">
              Porsi kamu:{" "}
              <strong className="text-[#8AE8A8] tabular-nums">
                {formatIDR(payerPreview)}
              </strong>{" "}
              · Piutang ke {partnerLabel}:{" "}
              <strong className="text-[#FFD54F] tabular-nums">
                {formatIDR(partnerPreview)}
              </strong>
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function DraftFriendLinkField({
  draft,
  index,
  onChange,
}: {
  draft: VoiceDraftItem;
  index: number;
  onChange: (updated: VoiceDraftItem) => void;
}) {
  const candidates = draft.friendCandidates ?? [];
  const linkedLabel =
    draft.counterpartyFriendName ?? draft.counterpartyName ?? "Teman";

  return (
    <div className="space-y-2">
      <label
        className="mb-1 block text-xs font-bold text-[#D0CCDC]"
        htmlFor={`draft-party-${draft.tempId}`}
      >
        Kontak / Pihak
      </label>
      <input
        className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-bold text-[#111111] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none sm:text-sm"
        id={`draft-party-${draft.tempId}`}
        onChange={(e) =>
          onChange({
            ...draft,
            counterpartyName: e.target.value || null,
            counterpartyUserId: null,
            counterpartyFriendCode: null,
            counterpartyFriendName: null,
            friendCandidates: [],
          })
        }
        placeholder="Nama kontak"
        type="text"
        value={draft.counterpartyName ?? ""}
      />
      {draft.counterpartyUserId ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#111111] bg-[#8AE8A8] px-3 py-2 text-xs font-bold text-[#111111]"
          data-testid={`voice-draft-friend-linked-${index}`}
        >
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Users aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Terhubung ke {linkedLabel}
              {draft.counterpartyFriendCode
                ? ` (${draft.counterpartyFriendCode})`
                : ""}
            </span>
          </span>
          <button
            className="t-btn t-focus shrink-0 cursor-pointer rounded-full border-2 border-[#111111] bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111] hover:bg-[#FFD54F]"
            data-testid={`voice-draft-friend-unlink-${index}`}
            onClick={() =>
              onChange({
                ...draft,
                counterpartyUserId: null,
                counterpartyFriendCode: null,
                counterpartyFriendName: null,
              })
            }
            type="button"
          >
            Lepas tautan
          </button>
        </div>
      ) : null}
      {!draft.counterpartyUserId && candidates.length > 0 ? (
        <div
          className="space-y-2 rounded-xl border-2 border-[#111111] bg-[#FFD54F] px-3 py-2.5 text-xs font-bold text-[#111111]"
          data-testid={`voice-draft-friend-candidates-${index}`}
        >
          <p className="leading-snug">
            {candidates.length === 1
              ? "Apakah maksudmu teman ini?"
              : "Beberapa teman cocok, pilih untuk menautkan akun:"}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {candidates.map((cand) => (
              <button
                className="t-btn t-focus cursor-pointer rounded-full border-2 border-[#111111] bg-white px-3 py-1 text-[11px] font-extrabold text-[#111111] hover:bg-[#8AE8A8]"
                data-testid={`voice-draft-friend-candidate-${index}-${cand.id}`}
                key={cand.id}
                onClick={() =>
                  onChange({
                    ...draft,
                    counterpartyName: cand.name,
                    counterpartyUserId: cand.id,
                    counterpartyFriendCode: cand.friendCode,
                    counterpartyFriendName: cand.name,
                  })
                }
                type="button"
              >
                {cand.name}
                {cand.friendCode ? ` (${cand.friendCode})` : ""}
              </button>
            ))}
            <button
              className="t-btn t-focus cursor-pointer rounded-full border-2 border-[#111111] bg-[#161618] px-3 py-1 text-[11px] font-bold text-[#FAF8F4] hover:bg-[#2E2D38]"
              onClick={() =>
                onChange({
                  ...draft,
                  counterpartyUserId: null,
                  friendCandidates: [],
                })
              }
              type="button"
            >
              Kontak manual
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DraftConditionalFields({
  draft,
  index,
  walletOptions,
  categoryOptions,
  selectedWalletValue,
  selectedTargetWalletValue,
  selectedCategoryValue,
  onWalletSelect,
  onTargetWalletSelect,
  onCategorySelect,
  onChange,
}: {
  categoryOptions: StickerSelectOption[];
  draft: VoiceDraftItem;
  index: number;
  onCategorySelect: (value: string) => void;
  onChange: (updated: VoiceDraftItem) => void;
  onTargetWalletSelect: (value: string) => void;
  onWalletSelect: (value: string) => void;
  selectedCategoryValue: string;
  selectedTargetWalletValue: string;
  selectedWalletValue: string;
  walletOptions: StickerSelectOption[];
}) {
  return (
    <>
      {draft.type === "DEBT" ? null : (
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`draft-wallet-${draft.tempId}`}
          >
            {draft.type === "TRANSFER" ? "Dompet Asal" : "Dompet"}
          </label>
          <StickerSelect
            id={`draft-wallet-${draft.tempId}`}
            onChange={onWalletSelect}
            options={walletOptions}
            placeholder="Pilih dompet"
            triggerTestId={`voice-draft-wallet-${index}`}
            value={selectedWalletValue}
          />
        </div>
      )}

      {draft.type === "TRANSFER" ? (
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`draft-target-${draft.tempId}`}
          >
            Dompet Tujuan
          </label>
          <StickerSelect
            id={`draft-target-${draft.tempId}`}
            onChange={onTargetWalletSelect}
            options={walletOptions}
            placeholder="Pilih dompet tujuan"
            triggerTestId={`voice-draft-target-wallet-${index}`}
            value={selectedTargetWalletValue}
          />
        </div>
      ) : null}

      {draft.type === "EXPENSE" || draft.type === "INCOME" ? (
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`draft-cat-${draft.tempId}`}
          >
            Kategori
          </label>
          <StickerSelect
            id={`draft-cat-${draft.tempId}`}
            onChange={onCategorySelect}
            options={categoryOptions}
            placeholder="Pilih kategori"
            triggerTestId={`voice-draft-category-${index}`}
            value={selectedCategoryValue}
          />
        </div>
      ) : null}

      {draft.type === "DEBT" || draft.type === "RECEIVABLE" ? (
        <DraftFriendLinkField draft={draft} index={index} onChange={onChange} />
      ) : null}
    </>
  );
}

interface VoiceDraftCardProps {
  activeCoupleSpace: {
    id: string;
    name: string;
    partnerId: string | null;
    partnerName: string | null;
    partnerWallets: PartnerWalletBrief[];
  } | null;
  categories: readonly CategoryItem[];
  draft: VoiceDraftItem;
  index: number;
  onChange: (updated: VoiceDraftItem) => void;
  onRemove: (tempId: string) => void;
  pendingCategories?: readonly VoiceCategoryDraftItem[];
  pendingWallets?: readonly VoiceWalletDraftItem[];
  wallets: readonly WalletItem[];
}

function DraftPendingBadges({
  draft,
  index,
  matchedPendingCategory,
  matchedPendingTargetWallet,
  matchedPendingWallet,
}: {
  draft: VoiceDraftItem;
  index: number;
  matchedPendingCategory: VoiceCategoryDraftItem | null;
  matchedPendingTargetWallet: VoiceWalletDraftItem | null;
  matchedPendingWallet: VoiceWalletDraftItem | null;
}) {
  const showWalletBadge =
    draft.type !== "DEBT" && matchedPendingWallet !== null;
  const showTargetBadge =
    draft.type === "TRANSFER" && matchedPendingTargetWallet !== null;
  const showCategoryBadge =
    (draft.type === "EXPENSE" || draft.type === "INCOME") &&
    matchedPendingCategory !== null;

  return (
    <>
      {showWalletBadge ? (
        <span
          className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]"
          data-testid={`voice-draft-new-wallet-badge-${index}`}
        >
          Dompet baru: {matchedPendingWallet.name.trim() || "Dompet Baru"}
        </span>
      ) : null}
      {showTargetBadge ? (
        <span
          className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]"
          data-testid={`voice-draft-new-target-wallet-badge-${index}`}
        >
          Tujuan baru: {matchedPendingTargetWallet.name.trim() || "Dompet Baru"}
        </span>
      ) : null}
      {showCategoryBadge ? (
        <span
          className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#C4B5FD] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]"
          data-testid={`voice-draft-new-category-badge-${index}`}
        >
          Kategori baru: {matchedPendingCategory.name.trim() || "Kategori Baru"}
        </span>
      ) : null}
    </>
  );
}

function buildNextTypeCategoryFields(
  draft: VoiceDraftItem,
  nextType: TransactionTypeValue,
  categories: readonly CategoryItem[],
  pendingCategories: readonly VoiceCategoryDraftItem[]
): { categoryId: string | null; newCategoryTempId: string | null } {
  if (nextType !== "EXPENSE" && nextType !== "INCOME") {
    return { categoryId: null, newCategoryTempId: null };
  }
  const nextKind = nextType === "INCOME" ? "INCOME" : "EXPENSE";
  const hasMatchingPending = Boolean(
    draft.newCategoryTempId &&
      pendingCategories.some(
        (pc) => pc.tempId === draft.newCategoryTempId && pc.kind === nextKind
      )
  );
  if (hasMatchingPending) {
    return {
      categoryId: null,
      newCategoryTempId: draft.newCategoryTempId ?? null,
    };
  }
  const nextCats = categories.filter((c) => c.kind === nextKind);
  return { categoryId: nextCats[0]?.id ?? null, newCategoryTempId: null };
}

function buildNextTypeFriendFields(
  draft: VoiceDraftItem,
  nextType: TransactionTypeValue
) {
  if (nextType !== "DEBT" && nextType !== "RECEIVABLE") {
    return {
      counterpartyUserId: null,
      counterpartyFriendCode: null,
      counterpartyFriendName: null,
      friendCandidates: [],
    };
  }
  return {
    counterpartyUserId: draft.counterpartyUserId ?? null,
    counterpartyFriendCode: draft.counterpartyFriendCode ?? null,
    counterpartyFriendName: draft.counterpartyFriendName ?? null,
    friendCandidates: draft.friendCandidates ?? [],
  };
}

function buildDraftForTypeChange(
  draft: VoiceDraftItem,
  nextType: TransactionTypeValue,
  usableWallets: readonly WalletItem[],
  categories: readonly CategoryItem[],
  pendingCategories: readonly VoiceCategoryDraftItem[]
): VoiceDraftItem {
  const categoryFields = buildNextTypeCategoryFields(
    draft,
    nextType,
    categories,
    pendingCategories
  );
  const fallbackTarget =
    usableWallets.find((w) => w.id !== draft.walletId)?.id ?? null;
  const isExpense = nextType === "EXPENSE";

  return {
    ...draft,
    type: nextType,
    ...categoryFields,
    walletId:
      nextType === "DEBT"
        ? null
        : (draft.walletId ?? usableWallets[0]?.id ?? null),
    newWalletTempId:
      nextType === "DEBT" ? null : (draft.newWalletTempId ?? null),
    targetWalletId:
      nextType === "TRANSFER" ? (draft.targetWalletId ?? fallbackTarget) : null,
    newTargetWalletTempId:
      nextType === "TRANSFER" ? (draft.newTargetWalletTempId ?? null) : null,
    ...buildNextTypeFriendFields(draft, nextType),
    splitMode: isExpense ? draft.splitMode : "NONE",
    isCoupleShared: isExpense ? draft.isCoupleShared : false,
    partnerWalletId: isExpense ? draft.partnerWalletId : null,
  };
}

export function VoiceDraftCard({
  draft,
  index,
  wallets,
  categories,
  pendingWallets = [],
  pendingCategories = [],
  activeCoupleSpace,
  onChange,
  onRemove,
}: VoiceDraftCardProps) {
  const targetCategoryKind = draft.type === "INCOME" ? "INCOME" : "EXPENSE";

  const usableWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );
  const matchingCategories = useMemo(
    () => categories.filter((c) => c.kind === targetCategoryKind),
    [categories, targetCategoryKind]
  );
  const matchingPendingCategories = useMemo(
    () => pendingCategories.filter((c) => c.kind === targetCategoryKind),
    [pendingCategories, targetCategoryKind]
  );

  const matchedPendingWallet = useMemo(
    () =>
      draft.newWalletTempId
        ? (pendingWallets.find((pw) => pw.tempId === draft.newWalletTempId) ??
          null)
        : null,
    [draft.newWalletTempId, pendingWallets]
  );

  const matchedPendingTargetWallet = useMemo(
    () =>
      draft.newTargetWalletTempId
        ? (pendingWallets.find(
            (pw) => pw.tempId === draft.newTargetWalletTempId
          ) ?? null)
        : null,
    [draft.newTargetWalletTempId, pendingWallets]
  );

  const matchedPendingCategory = useMemo(
    () =>
      draft.newCategoryTempId
        ? (matchingPendingCategories.find(
            (pc) => pc.tempId === draft.newCategoryTempId
          ) ?? null)
        : null,
    [draft.newCategoryTempId, matchingPendingCategories]
  );

  const walletOptions = useMemo<StickerSelectOption[]>(
    () => [
      ...pendingWallets.map((pw) => ({
        value: `${PENDING_WALLET_PREFIX}${pw.tempId}`,
        label: pw.name.trim() || "Dompet Baru",
        subtitle: formatIDR(pw.balance),
        badge: "Baru",
        icon: <WalletIcon icon={pw.icon} size="xs" type={pw.type} />,
      })),
      ...usableWallets.map((w) => ({
        value: w.id,
        label: w.name,
        subtitle: formatIDR(w.balance),
        icon: <WalletIcon icon={w.icon} size="xs" type={w.type} />,
      })),
    ],
    [pendingWallets, usableWallets]
  );

  const categoryOptions = useMemo<StickerSelectOption[]>(
    () => [
      ...matchingPendingCategories.map((pc) => ({
        value: `${PENDING_CATEGORY_PREFIX}${pc.tempId}`,
        label: pc.name.trim() || "Kategori Baru",
        badge: "Baru",
        colorDot: pc.color,
      })),
      ...matchingCategories.map((c) => ({
        value: c.id,
        label: c.name,
        colorDot: c.color,
      })),
    ],
    [matchingPendingCategories, matchingCategories]
  );

  const selectedWalletValue = matchedPendingWallet
    ? `${PENDING_WALLET_PREFIX}${matchedPendingWallet.tempId}`
    : (draft.walletId ?? usableWallets[0]?.id ?? "");

  const selectedTargetWalletValue = matchedPendingTargetWallet
    ? `${PENDING_WALLET_PREFIX}${matchedPendingTargetWallet.tempId}`
    : (draft.targetWalletId ?? "");

  const selectedCategoryValue = matchedPendingCategory
    ? `${PENDING_CATEGORY_PREFIX}${matchedPendingCategory.tempId}`
    : (draft.categoryId ?? matchingCategories[0]?.id ?? "");

  const canSplit =
    draft.type === "EXPENSE" && Boolean(activeCoupleSpace?.partnerId);
  const isEachPays = canSplit && draft.splitMode === "EACH_PAYS";
  const isPatungan =
    canSplit && (draft.splitMode === "EQUAL" || draft.splitMode === "CUSTOM");

  function handleWalletSelect(val: string) {
    if (val.startsWith(PENDING_WALLET_PREFIX)) {
      const tempId = val.slice(PENDING_WALLET_PREFIX.length);
      const pending = pendingWallets.find((pw) => pw.tempId === tempId);
      onChange({
        ...draft,
        walletId: null,
        walletName: pending?.name ?? draft.walletName,
        newWalletTempId: tempId,
      });
      return;
    }
    onChange({
      ...draft,
      walletId: val || null,
      newWalletTempId: null,
    });
  }

  function handleTargetWalletSelect(val: string) {
    if (val.startsWith(PENDING_WALLET_PREFIX)) {
      const tempId = val.slice(PENDING_WALLET_PREFIX.length);
      onChange({
        ...draft,
        targetWalletId: null,
        newTargetWalletTempId: tempId,
      });
      return;
    }
    onChange({
      ...draft,
      targetWalletId: val || null,
      newTargetWalletTempId: null,
    });
  }

  function handleCategorySelect(val: string) {
    if (val.startsWith(PENDING_CATEGORY_PREFIX)) {
      const tempId = val.slice(PENDING_CATEGORY_PREFIX.length);
      const pending = matchingPendingCategories.find(
        (pc) => pc.tempId === tempId
      );
      onChange({
        ...draft,
        categoryId: null,
        categoryName: pending?.name ?? draft.categoryName,
        newCategoryTempId: tempId,
      });
      return;
    }
    onChange({
      ...draft,
      categoryId: val || null,
      newCategoryTempId: null,
    });
  }

  function handleTypeChange(nextType: TransactionTypeValue) {
    onChange(
      buildDraftForTypeChange(
        draft,
        nextType,
        usableWallets,
        categories,
        pendingCategories
      )
    );
  }

  function handleAmountChange(raw: string) {
    const nextAmount = parseIntegerIDR(raw);
    if (
      (draft.splitMode === "EQUAL" || draft.splitMode === "EACH_PAYS") &&
      nextAmount > 0
    ) {
      const split = splitEqualIDR(nextAmount);
      onChange({
        ...draft,
        amount: nextAmount,
        payerShareAmount: split.payerShareAmount,
        partnerShareAmount: split.partnerShareAmount,
      });
      return;
    }
    onChange({ ...draft, amount: nextAmount });
  }

  return (
    <div
      className="sticker-card-sm space-y-3 rounded-2xl bg-[#161618] p-4"
      data-testid={`voice-draft-card-${index}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-code rounded-full border border-[#111111] bg-[#2E2D38] px-2.5 py-0.5 text-[11px] font-bold text-[#FFD54F]">
            Catatan #{index + 1}
          </span>
          <TransactionTypeBadge isPatungan={isPatungan} type={draft.type} />
          {isEachPays ? (
            <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
              Bayar Masing-Masing
            </span>
          ) : null}
          <DraftPendingBadges
            draft={draft}
            index={index}
            matchedPendingCategory={matchedPendingCategory}
            matchedPendingTargetWallet={matchedPendingTargetWallet}
            matchedPendingWallet={matchedPendingWallet}
          />
        </div>
        <button
          aria-label={`Hapus catatan ${index + 1}`}
          className="sticker-btn t-btn t-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
          data-testid={`voice-draft-remove-${index}`}
          onClick={() => onRemove(draft.tempId)}
          type="button"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`draft-type-${draft.tempId}`}
          >
            Jenis
          </label>
          <StickerSelect
            id={`draft-type-${draft.tempId}`}
            onChange={(val) => handleTypeChange(val as TransactionTypeValue)}
            options={DRAFT_TYPE_OPTIONS}
            triggerTestId={`voice-draft-type-${index}`}
            value={draft.type}
          />
        </div>

        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`draft-amount-${draft.tempId}`}
          >
            Nominal (Rp)
          </label>
          <input
            className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums focus:ring-2 focus:ring-[#FFD54F] focus:outline-none sm:text-sm"
            data-testid={`voice-draft-amount-${index}`}
            id={`draft-amount-${draft.tempId}`}
            inputMode="numeric"
            onChange={(e) => handleAmountChange(e.target.value)}
            placeholder="50000"
            type="text"
            value={draft.amount > 0 ? String(draft.amount) : ""}
          />
        </div>

        <div className="sm:col-span-2">
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`draft-desc-${draft.tempId}`}
          >
            Deskripsi
          </label>
          <input
            className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-semibold text-[#111111] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none sm:text-sm"
            data-testid={`voice-draft-description-${index}`}
            id={`draft-desc-${draft.tempId}`}
            onChange={(e) =>
              onChange({ ...draft, description: e.target.value })
            }
            placeholder="Mis. Kopi susu, Makan berdua"
            type="text"
            value={draft.description}
          />
        </div>

        <DraftConditionalFields
          categoryOptions={categoryOptions}
          draft={draft}
          index={index}
          onCategorySelect={handleCategorySelect}
          onChange={onChange}
          onTargetWalletSelect={handleTargetWalletSelect}
          onWalletSelect={handleWalletSelect}
          selectedCategoryValue={selectedCategoryValue}
          selectedTargetWalletValue={selectedTargetWalletValue}
          selectedWalletValue={selectedWalletValue}
          walletOptions={walletOptions}
        />

        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`draft-date-${draft.tempId}`}
          >
            Tanggal
          </label>
          <StickerDatePicker
            id={`draft-date-${draft.tempId}`}
            onChange={(nextDate) => onChange({ ...draft, date: nextDate })}
            testId={`voice-draft-date-${index}`}
            value={draft.date}
          />
        </div>
      </div>

      {canSplit ? (
        <DraftCoupleControls
          draft={draft}
          index={index}
          onChange={onChange}
          partnerName={activeCoupleSpace?.partnerName ?? null}
          partnerWallets={activeCoupleSpace?.partnerWallets ?? []}
        />
      ) : null}
    </div>
  );
}

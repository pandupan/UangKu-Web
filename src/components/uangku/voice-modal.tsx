"use client";

import {
  CheckCircle2,
  Compass,
  Mic,
  NotebookPen,
  ShieldAlert,
  Square,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import {
  ApiError,
  apiFetch,
  dispatchUangkuRefresh,
  getTodayDateInput,
  splitEqualIDR,
  useModalEntered,
} from "./api";
import type {
  CategoryItem,
  CreateTransactionInput,
  PartnerWalletBrief,
  VoiceCategorizeResponse,
  VoiceCategoryDraftItem,
  VoiceDraftItem,
  VoiceSettlementDraftItem,
  VoiceTranscribeResponse,
  VoiceWalletDraftItem,
  WalletItem,
} from "./types";
import { VoiceDraftCard } from "./voice-draft-card";
import {
  VoiceCategoryDraftCard,
  VoiceSettlementDraftCard,
  VoiceWalletDraftCard,
} from "./voice-setup-draft-cards";

interface VoiceModalProps {
  activeCoupleSpace: {
    id: string;
    name: string;
    partnerId: string | null;
    partnerName: string | null;
    partnerWallets: PartnerWalletBrief[];
  } | null;
  categories: readonly CategoryItem[];
  onClose: () => void;
  onSaved?: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

type ProcessingPhase = "idle" | "transcribing" | "categorizing";

const EXAMPLE_PROMPTS = [
  "Tambah dompet SeaBank saldo 500rb dan kategori Skincare",
  "Jajan berdua masing-masing 50rb pakai GoPay",
  "Beli kopi susu 25rb pakai Tunai dan Budi pinjam 50rb",
  "Gajian 5jt masuk BCA lalu bayar listrik 250rb",
] as const;

const OUT_OF_CONTEXT_EXAMPLES = [
  "Beli kopi 25rb pakai GoPay",
  "Tambah dompet SeaBank saldo 500rb",
  "Jajan berdua masing-masing 50rb",
] as const;

const WAVE_BARS = [0, 120, 240, 80, 320, 160, 40, 280] as const;

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function pickSupportedAudioMimeType(): string {
  if (MediaRecorder.isTypeSupported("audio/webm")) {
    return "audio/webm";
  }
  if (MediaRecorder.isTypeSupported("audio/mp4")) {
    return "audio/mp4";
  }
  return "";
}

function resolveDraftCoupleFields(
  draft: VoiceDraftItem,
  activeCoupleSpace: VoiceModalProps["activeCoupleSpace"]
) {
  const coupleId = activeCoupleSpace?.partnerId ? activeCoupleSpace.id : null;
  const { splitMode: draftSplitMode } = draft;
  const canShare = draft.type === "EXPENSE" && Boolean(coupleId);
  const isEachPays = canShare && draftSplitMode === "EACH_PAYS";
  const isTalangi =
    canShare && (draftSplitMode === "EQUAL" || draftSplitMode === "CUSTOM");

  if (!(isEachPays || isTalangi)) {
    return {
      isCoupleShared: draft.isCoupleShared,
      coupleSpaceId: null,
      splitMode: "NONE" as const,
      payerShareAmount: null,
      partnerShareAmount: null,
      partnerWalletId: null,
    };
  }

  const equalFallback = splitEqualIDR(draft.amount);
  const resolvedSplitMode: CreateTransactionInput["splitMode"] = isEachPays
    ? "EACH_PAYS"
    : draftSplitMode;

  return {
    isCoupleShared: true,
    coupleSpaceId: coupleId,
    splitMode: resolvedSplitMode,
    payerShareAmount: draft.payerShareAmount ?? equalFallback.payerShareAmount,
    partnerShareAmount:
      draft.partnerShareAmount ?? equalFallback.partnerShareAmount,
    partnerWalletId: isEachPays
      ? (draft.partnerWalletId ??
        activeCoupleSpace?.partnerWallets[0]?.id ??
        null)
      : null,
  };
}

interface CreatedSetupMaps {
  categoryIdByKey: Map<string, string>;
  categoryIdByTempId: Map<string, string>;
  categoryKindByTempId: Map<string, "EXPENSE" | "INCOME">;
  walletIdByName: Map<string, string>;
  walletIdByTempId: Map<string, string>;
}

function createEmptySetupMaps(): CreatedSetupMaps {
  return {
    walletIdByTempId: new Map(),
    walletIdByName: new Map(),
    categoryIdByTempId: new Map(),
    categoryKindByTempId: new Map(),
    categoryIdByKey: new Map(),
  };
}

function resolveDraftWalletId(
  draft: VoiceDraftItem,
  defaultWalletId: string | null,
  setupMaps: CreatedSetupMaps
): string | null {
  if (draft.type === "DEBT") {
    return null;
  }
  if (draft.newWalletTempId) {
    const mapped = setupMaps.walletIdByTempId.get(draft.newWalletTempId);
    if (mapped) {
      return mapped;
    }
  }
  if (draft.walletId) {
    return draft.walletId;
  }
  if (draft.walletName) {
    const byName = setupMaps.walletIdByName.get(
      draft.walletName.trim().toLowerCase()
    );
    if (byName) {
      return byName;
    }
  }
  return defaultWalletId;
}

function resolveDraftTargetWalletId(
  draft: VoiceDraftItem,
  setupMaps: CreatedSetupMaps
): string | null {
  if (draft.type !== "TRANSFER") {
    return null;
  }
  if (draft.newTargetWalletTempId) {
    const mapped = setupMaps.walletIdByTempId.get(draft.newTargetWalletTempId);
    if (mapped) {
      return mapped;
    }
  }
  return draft.targetWalletId;
}

function resolveDraftCategoryId(
  draft: VoiceDraftItem,
  setupMaps: CreatedSetupMaps
): string | null {
  if (draft.type !== "EXPENSE" && draft.type !== "INCOME") {
    return null;
  }
  if (draft.newCategoryTempId) {
    const mapped = setupMaps.categoryIdByTempId.get(draft.newCategoryTempId);
    const createdKind = setupMaps.categoryKindByTempId.get(
      draft.newCategoryTempId
    );
    if (mapped && createdKind === draft.type) {
      return mapped;
    }
  }
  if (draft.categoryId) {
    return draft.categoryId;
  }
  if (draft.categoryName) {
    const byKey = setupMaps.categoryIdByKey.get(
      `${draft.type}:${draft.categoryName.trim().toLowerCase()}`
    );
    if (byKey) {
      return byKey;
    }
  }
  return null;
}

function mapSingleDraftToItem(
  draft: VoiceDraftItem,
  defaultWalletId: string | null,
  activeCoupleSpace: VoiceModalProps["activeCoupleSpace"],
  setupMaps: CreatedSetupMaps
): CreateTransactionInput {
  const coupleFields = resolveDraftCoupleFields(draft, activeCoupleSpace);
  const walletId = resolveDraftWalletId(draft, defaultWalletId, setupMaps);
  const targetWalletId = resolveDraftTargetWalletId(draft, setupMaps);
  const categoryId = resolveDraftCategoryId(draft, setupMaps);
  const counterpartyName =
    draft.type === "DEBT" || draft.type === "RECEIVABLE"
      ? draft.counterpartyName
      : null;

  return {
    type: draft.type,
    amount: draft.amount,
    description: draft.description.trim() || "Catatan Suara",
    date: draft.date || getTodayDateInput(),
    walletId,
    targetWalletId,
    categoryId,
    receiptKey: null,
    ...coupleFields,
    counterpartyName,
    counterpartyUserId:
      draft.type === "DEBT" || draft.type === "RECEIVABLE"
        ? (draft.counterpartyUserId ?? null)
        : null,
  };
}

function patchDraftsWithCreatedRefs(
  items: VoiceDraftItem[],
  setupMaps: CreatedSetupMaps
): VoiceDraftItem[] {
  return items.map((draft) => {
    const createdWalletId = draft.newWalletTempId
      ? setupMaps.walletIdByTempId.get(draft.newWalletTempId)
      : undefined;
    const createdTargetId = draft.newTargetWalletTempId
      ? setupMaps.walletIdByTempId.get(draft.newTargetWalletTempId)
      : undefined;
    const createdCategoryId =
      draft.newCategoryTempId &&
      setupMaps.categoryKindByTempId.get(draft.newCategoryTempId) === draft.type
        ? setupMaps.categoryIdByTempId.get(draft.newCategoryTempId)
        : undefined;

    return {
      ...draft,
      walletId: createdWalletId ?? draft.walletId,
      newWalletTempId: createdWalletId ? null : draft.newWalletTempId,
      targetWalletId: createdTargetId ?? draft.targetWalletId,
      newTargetWalletTempId: createdTargetId
        ? null
        : draft.newTargetWalletTempId,
      categoryId: createdCategoryId ?? draft.categoryId,
      newCategoryTempId: createdCategoryId ? null : draft.newCategoryTempId,
    };
  });
}

async function createOrMatchWalletDraft(
  wd: VoiceWalletDraftItem
): Promise<WalletItem> {
  const cleanName = wd.name.trim();
  try {
    const created = await apiFetch<{ wallet: WalletItem }>("/api/wallets", {
      method: "POST",
      body: JSON.stringify({
        name: cleanName,
        type: wd.type,
        balance: wd.balance,
        icon: wd.icon.trim() || "wallet",
        color: wd.color.trim() || "#FFD54F",
      }),
    });
    return created.wallet;
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      const existingRes = await apiFetch<{ wallets: WalletItem[] }>(
        "/api/wallets"
      );
      const matched = existingRes.wallets.find(
        (w) => w.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (matched) {
        return matched;
      }
    }
    throw err;
  }
}

async function createOrMatchCategoryDraft(
  cd: VoiceCategoryDraftItem
): Promise<CategoryItem> {
  const cleanName = cd.name.trim();
  const fallbackColor = cd.kind === "INCOME" ? "#8AE8A8" : "#FFD54F";
  try {
    const created = await apiFetch<{ category: CategoryItem }>(
      "/api/categories",
      {
        method: "POST",
        body: JSON.stringify({
          name: cleanName,
          kind: cd.kind,
          icon: cd.icon.trim() || "tag",
          color: cd.color.trim() || fallbackColor,
        }),
      }
    );
    return created.category;
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      const existingRes = await apiFetch<{ categories: CategoryItem[] }>(
        "/api/categories"
      );
      const matched = existingRes.categories.find(
        (c) =>
          c.kind === cd.kind &&
          c.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (matched) {
        return matched;
      }
    }
    throw err;
  }
}

function validateSetupDrafts(
  walletDrafts: readonly VoiceWalletDraftItem[],
  categoryDrafts: readonly VoiceCategoryDraftItem[]
): string | null {
  for (const wd of walletDrafts) {
    if (!wd.name.trim()) {
      return "Pastikan setiap dompet baru memiliki nama.";
    }
    if (!Number.isSafeInteger(wd.balance) || wd.balance < 0) {
      return `Saldo awal dompet "${wd.name.trim()}" tidak boleh negatif.`;
    }
  }
  for (const cd of categoryDrafts) {
    if (!cd.name.trim()) {
      return "Pastikan setiap kategori baru memiliki nama.";
    }
  }
  return null;
}

function VoiceRecordPanel({
  recording,
  recordSeconds,
  isProcessing,
  onToggleRecord,
}: {
  isProcessing: boolean;
  onToggleRecord: () => void;
  recordSeconds: number;
  recording: boolean;
}) {
  return (
    <div className="sticker-card-sm flex flex-col items-center justify-between gap-4 rounded-2xl bg-[#1E1C36] p-4 sm:flex-row sm:px-5">
      <div className="flex items-center gap-3.5">
        <button
          aria-label={recording ? "Berhenti merekam" : "Rekam suara"}
          className={`sticker-btn t-btn t-focus inline-flex min-h-12 items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-extrabold text-[#111111] ${
            recording
              ? "bg-[#E85D26] motion-safe:animate-pulse"
              : "bg-[#FFD54F]"
          }`}
          data-testid="voice-record-btn"
          disabled={isProcessing}
          onClick={onToggleRecord}
          type="button"
        >
          {recording ? (
            <Square
              aria-hidden="true"
              className="h-4 w-4 shrink-0 fill-current"
            />
          ) : (
            <Mic aria-hidden="true" className="h-5 w-5 shrink-0" />
          )}
          <span>{recording ? "Berhenti Merekam" : "Rekam Suara"}</span>
        </button>

        {recording ? (
          <div className="flex items-center gap-2.5">
            <span className="font-mono-code rounded-full border-2 border-[#111111] bg-[#E85D26] px-2.5 py-1 text-xs font-extrabold text-[#111111] tabular-nums">
              {formatTimer(recordSeconds)}
            </span>
            <div
              aria-hidden="true"
              className="flex h-8 items-center gap-1 rounded-full border-2 border-[#111111] bg-[#161618] px-3"
            >
              {WAVE_BARS.map((delayMs) => (
                <span
                  className="voice-wave-bar h-4 w-1 rounded-full bg-[#FFD54F]"
                  key={delayMs}
                  style={{ animationDelay: `${delayMs}ms` }}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs font-medium text-[#D8D3E8]">
            Bisa catat transaksi, tambah dompet, atau buat kategori baru
            sekaligus.
          </p>
        )}
      </div>
    </div>
  );
}

function validateDraftItems(
  items: readonly CreateTransactionInput[]
): string | null {
  for (const item of items) {
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
      return "Pastikan setiap draf catatan memiliki nominal lebih dari Rp 0.";
    }
    if (item.splitMode === "EACH_PAYS" || item.splitMode === "CUSTOM") {
      const payer = item.payerShareAmount ?? 0;
      const partner = item.partnerShareAmount ?? 0;
      if (payer + partner !== item.amount) {
        return `Total porsi kamu dan pasangan pada "${item.description}" harus sama dengan nominal transaksi.`;
      }
    }
  }
  return null;
}

function rethrowBatchError(error: unknown, fallbackMessage: string): never {
  throw error instanceof Error ? error : new Error(fallbackMessage);
}

async function createWalletDraftsBatch(
  walletDrafts: readonly VoiceWalletDraftItem[],
  setupMaps: CreatedSetupMaps,
  remainingWallets: Set<string>
): Promise<boolean> {
  if (walletDrafts.length === 0) {
    return false;
  }
  const results = await Promise.allSettled(
    walletDrafts.map((wd) => createOrMatchWalletDraft(wd))
  );
  let createdAny = false;
  let firstError: unknown = null;

  for (const [idx, result] of results.entries()) {
    const wd = walletDrafts[idx];
    if (result.status === "fulfilled" && wd) {
      setupMaps.walletIdByTempId.set(wd.tempId, result.value.id);
      setupMaps.walletIdByName.set(
        wd.name.trim().toLowerCase(),
        result.value.id
      );
      remainingWallets.delete(wd.tempId);
      createdAny = true;
    } else if (result.status === "rejected" && firstError === null) {
      firstError = result.reason;
    }
  }
  if (firstError !== null) {
    rethrowBatchError(firstError, "Gagal membuat dompet baru.");
  }
  return createdAny;
}

async function createCategoryDraftsBatch(
  categoryDrafts: readonly VoiceCategoryDraftItem[],
  setupMaps: CreatedSetupMaps,
  remainingCategories: Set<string>
): Promise<boolean> {
  if (categoryDrafts.length === 0) {
    return false;
  }
  const results = await Promise.allSettled(
    categoryDrafts.map((cd) => createOrMatchCategoryDraft(cd))
  );
  let createdAny = false;
  let firstError: unknown = null;

  for (const [idx, result] of results.entries()) {
    const cd = categoryDrafts[idx];
    if (result.status === "fulfilled" && cd) {
      setupMaps.categoryIdByTempId.set(cd.tempId, result.value.id);
      setupMaps.categoryKindByTempId.set(cd.tempId, cd.kind);
      setupMaps.categoryIdByKey.set(
        `${cd.kind}:${cd.name.trim().toLowerCase()}`,
        result.value.id
      );
      remainingCategories.delete(cd.tempId);
      createdAny = true;
    } else if (result.status === "rejected" && firstError === null) {
      firstError = result.reason;
    }
  }
  if (firstError !== null) {
    rethrowBatchError(firstError, "Gagal membuat kategori baru.");
  }
  return createdAny;
}

function validateActionableSettlements(
  actionableSettlements: readonly VoiceSettlementDraftItem[],
  defaultWalletId: string | null
): string | null {
  for (const sd of actionableSettlements) {
    if (!sd.transactionId) {
      return "Catatan hutang yang akan dilunasi belum ditemukan.";
    }
    if (!(sd.walletId ?? defaultWalletId)) {
      return "Pilih dompet untuk memproses pelunasan terlebih dulu.";
    }
  }
  return null;
}

async function applyVoiceSettlementsBatch(
  actionableSettlements: readonly VoiceSettlementDraftItem[],
  defaultWalletId: string | null,
  settledTempIds: Set<string>
): Promise<void> {
  for (const sd of actionableSettlements) {
    const walletId = sd.walletId ?? defaultWalletId;
    if (!(sd.transactionId && walletId)) {
      continue;
    }
    // biome-ignore lint/performance/noAwaitInLoops: sequential settlements preserve deterministic wallet order and partial-retry tracking
    await apiFetch(
      `/api/transactions/${encodeURIComponent(sd.transactionId)}/settle`,
      {
        method: "POST",
        body: JSON.stringify({
          action: sd.action,
          walletId,
        }),
      }
    );
    settledTempIds.add(sd.tempId);
  }
}

function buildVoicePreflightError(params: {
  actionableSettlements: readonly VoiceSettlementDraftItem[];
  activeCoupleSpace: VoiceModalProps["activeCoupleSpace"];
  categoryDrafts: readonly VoiceCategoryDraftItem[];
  defaultWalletId: string | null;
  drafts: readonly VoiceDraftItem[];
  walletDrafts: readonly VoiceWalletDraftItem[];
}): string | null {
  const {
    actionableSettlements,
    activeCoupleSpace,
    categoryDrafts,
    defaultWalletId,
    drafts,
    walletDrafts,
  } = params;
  const setupError = validateSetupDrafts(walletDrafts, categoryDrafts);
  if (setupError) {
    return setupError;
  }
  const settlementError = validateActionableSettlements(
    actionableSettlements,
    defaultWalletId
  );
  if (settlementError) {
    return settlementError;
  }
  const emptyMaps = createEmptySetupMaps();
  const preflightItems = drafts.map((draft) =>
    mapSingleDraftToItem(draft, defaultWalletId, activeCoupleSpace, emptyMaps)
  );
  return validateDraftItems(preflightItems);
}

async function createSetupDraftsInParallel(
  walletDrafts: readonly VoiceWalletDraftItem[],
  categoryDrafts: readonly VoiceCategoryDraftItem[],
  setupMaps: CreatedSetupMaps,
  remainingWallets: Set<string>,
  remainingCategories: Set<string>
): Promise<boolean> {
  const createdWallets = await createWalletDraftsBatch(
    walletDrafts,
    setupMaps,
    remainingWallets
  );
  const createdCategories = await createCategoryDraftsBatch(
    categoryDrafts,
    setupMaps,
    remainingCategories
  );
  return createdWallets || createdCategories;
}

function VoiceOutOfContextBanner({
  disabled,
  onSelectExample,
  summaryText,
}: {
  disabled: boolean;
  onSelectExample: (sample: string) => void;
  summaryText: string;
}) {
  return (
    <div
      className="sticker-card-sm space-y-3 rounded-2xl bg-[#FFD54F] p-4 text-[#111111]"
      data-testid="voice-out-of-context-banner"
      role="status"
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FAF8F4] text-[#111111]">
          <Compass aria-hidden="true" className="h-4 w-4 shrink-0" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-display text-sm font-bold text-[#111111]">
            Khusus catatan keuangan
          </p>
          <p className="text-xs leading-relaxed font-semibold text-[#111111]">
            {summaryText ||
              "Maaf, Catat Suara UangKU khusus untuk mencatat transaksi, dompet, atau kategori keuangan."}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-[11px] font-extrabold text-[#111111]">
          Coba salah satu contoh ini:
        </span>
        <div className="flex flex-wrap gap-1.5">
          {OUT_OF_CONTEXT_EXAMPLES.map((sample, idx) => (
            <button
              className="t-btn t-focus min-h-9 rounded-full border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-left text-xs font-bold text-[#111111] hover:bg-white"
              data-testid={`voice-out-of-context-chip-${idx}`}
              disabled={disabled}
              key={sample}
              onClick={() => onSelectExample(sample)}
              type="button"
            >
              &ldquo;{sample}&rdquo;
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function isSettlementActionable(sd: VoiceSettlementDraftItem): boolean {
  return (
    sd.action === "MARK_PAID" ||
    sd.action === "SETTLE_EXTERNAL" ||
    sd.action === "CONFIRM"
  );
}

interface VoiceApprovalSectionProps {
  activeCoupleSpace: VoiceModalProps["activeCoupleSpace"];
  categories: readonly CategoryItem[];
  categoryDrafts: readonly VoiceCategoryDraftItem[];
  drafts: readonly VoiceDraftItem[];
  onChangeCategoryDraft: (updated: VoiceCategoryDraftItem) => void;
  onChangeDraft: (updated: VoiceDraftItem) => void;
  onChangeSettlementDraft: (updated: VoiceSettlementDraftItem) => void;
  onChangeWalletDraft: (updated: VoiceWalletDraftItem) => void;
  onRemoveCategoryDraft: (tempId: string) => void;
  onRemoveDraft: (tempId: string) => void;
  onRemoveSettlementDraft: (tempId: string) => void;
  onRemoveWalletDraft: (tempId: string) => void;
  settlementDrafts: readonly VoiceSettlementDraftItem[];
  summaryText: string;
  walletDrafts: readonly VoiceWalletDraftItem[];
  wallets: readonly WalletItem[];
}

function VoiceApprovalSection({
  activeCoupleSpace,
  categories,
  categoryDrafts,
  drafts,
  onChangeCategoryDraft,
  onChangeDraft,
  onChangeSettlementDraft,
  onChangeWalletDraft,
  onRemoveCategoryDraft,
  onRemoveDraft,
  onRemoveSettlementDraft,
  onRemoveWalletDraft,
  settlementDrafts,
  summaryText,
  walletDrafts,
  wallets,
}: VoiceApprovalSectionProps) {
  const totalDraftCount =
    walletDrafts.length +
    categoryDrafts.length +
    settlementDrafts.length +
    drafts.length;

  return (
    <div className="space-y-4" data-testid="voice-approval-section">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-bold text-[#FAF8F4]">
            Cek Draf Catatan
          </h3>
          {summaryText ? (
            <p className="text-xs text-[#C8C3D6]">{summaryText}</p>
          ) : null}
        </div>
        {totalDraftCount > 0 ? (
          <span className="shrink-0 rounded-full border-2 border-[#111111] bg-[#FFD54F] px-3 py-0.5 text-xs font-extrabold whitespace-nowrap text-[#111111]">
            {totalDraftCount} draf siap dicek
          </span>
        ) : null}
      </div>

      {totalDraftCount === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#4D4A5E] bg-[#161618] px-5 py-7 text-center">
          <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-[#111111] bg-[#2E2D38] text-[#FFD54F]">
            <Mic aria-hidden="true" className="h-5 w-5" />
          </div>
          <p className="font-display text-base font-bold text-[#FAF8F4]">
            Belum ada draf catatan
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#A8A4B3]">
            Rekam suara atau ketik transaksi, dompet baru, atau kategori baru di
            atas, lalu tekan Buat Draf Catatan. Kamu masih bisa mengubah semua
            rincian sebelum disimpan.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {walletDrafts.length > 0 ? (
            <div
              className="space-y-3"
              data-testid="voice-wallet-drafts-section"
            >
              <div className="flex items-center gap-2">
                <h4 className="font-display text-sm font-bold text-[#FAF8F4]">
                  Dompet Baru
                </h4>
                <span className="rounded-full border border-[#111111] bg-[#8AE8A8] px-2 py-0.5 text-[10px] font-extrabold text-[#111111]">
                  {walletDrafts.length}
                </span>
              </div>
              <div className="space-y-3">
                {walletDrafts.map((wd, idx) => (
                  <VoiceWalletDraftCard
                    draft={wd}
                    index={idx}
                    key={wd.tempId}
                    onChange={onChangeWalletDraft}
                    onRemove={onRemoveWalletDraft}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {categoryDrafts.length > 0 ? (
            <div
              className="space-y-3"
              data-testid="voice-category-drafts-section"
            >
              <div className="flex items-center gap-2">
                <h4 className="font-display text-sm font-bold text-[#FAF8F4]">
                  Kategori Baru
                </h4>
                <span className="rounded-full border border-[#111111] bg-[#C4B5FD] px-2 py-0.5 text-[10px] font-extrabold text-[#111111]">
                  {categoryDrafts.length}
                </span>
              </div>
              <div className="space-y-3">
                {categoryDrafts.map((cd, idx) => (
                  <VoiceCategoryDraftCard
                    draft={cd}
                    index={idx}
                    key={cd.tempId}
                    onChange={onChangeCategoryDraft}
                    onRemove={onRemoveCategoryDraft}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {settlementDrafts.length > 0 ? (
            <div
              className="space-y-3"
              data-testid="voice-settlement-drafts-section"
            >
              <div className="flex items-center gap-2">
                <h4 className="font-display text-sm font-bold text-[#FAF8F4]">
                  Pelunasan Hutang / Piutang
                </h4>
                <span className="rounded-full border border-[#111111] bg-[#8AE8A8] px-2 py-0.5 text-[10px] font-extrabold text-[#111111]">
                  {settlementDrafts.length}
                </span>
              </div>
              <div className="space-y-3">
                {settlementDrafts.map((sd, idx) => (
                  <VoiceSettlementDraftCard
                    draft={sd}
                    index={idx}
                    key={sd.tempId}
                    onChange={onChangeSettlementDraft}
                    onRemove={onRemoveSettlementDraft}
                    wallets={wallets}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {drafts.length > 0 ? (
            <div
              className="space-y-3"
              data-testid="voice-transaction-drafts-section"
            >
              <div className="flex items-center gap-2">
                <h4 className="font-display text-sm font-bold text-[#FAF8F4]">
                  Transaksi
                </h4>
                <span className="rounded-full border border-[#111111] bg-[#FFD54F] px-2 py-0.5 text-[10px] font-extrabold text-[#111111]">
                  {drafts.length}
                </span>
              </div>
              <div className="space-y-3">
                {drafts.map((draft, idx) => (
                  <VoiceDraftCard
                    activeCoupleSpace={activeCoupleSpace}
                    categories={categories}
                    draft={draft}
                    index={idx}
                    key={draft.tempId}
                    onChange={onChangeDraft}
                    onRemove={onRemoveDraft}
                    pendingCategories={categoryDrafts}
                    pendingWallets={walletDrafts}
                    wallets={wallets}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function VoiceModal({
  open,
  wallets,
  categories,
  activeCoupleSpace,
  onClose,
  onSaved,
}: VoiceModalProps) {
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [phase, setPhase] = useState<ProcessingPhase>("idle");
  const [transcript, setTranscript] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [isOutOfContext, setIsOutOfContext] = useState(false);
  const [walletDrafts, setWalletDrafts] = useState<VoiceWalletDraftItem[]>([]);
  const [categoryDrafts, setCategoryDrafts] = useState<
    VoiceCategoryDraftItem[]
  >([]);
  const [settlementDrafts, setSettlementDrafts] = useState<
    VoiceSettlementDraftItem[]
  >([]);
  const [drafts, setDrafts] = useState<VoiceDraftItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [micNotice, setMicNotice] = useState<string | null>(null);

  const entered = useModalEntered(open);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const transcriptInputRef = useRef<HTMLTextAreaElement | null>(null);

  const stopRecordingStream = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
    setRecording(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopRecordingStream();
      setIsOutOfContext(false);
      return;
    }
    setGlobalError(null);
    setMicNotice(null);
  }, [open, stopRecordingStream]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, onClose]);

  const runCategorize = useCallback(async (inputTranscript: string) => {
    const cleaned = inputTranscript.trim();
    if (!cleaned) {
      setGlobalError("Rekam suara atau tulis catatan transaksi dulu.");
      transcriptInputRef.current?.focus();
      return;
    }

    setGlobalError(null);
    setIsOutOfContext(false);
    setPhase("categorizing");

    try {
      const data = await apiFetch<VoiceCategorizeResponse>(
        "/api/voice/categorize",
        {
          method: "POST",
          body: JSON.stringify({
            transcript: cleaned,
            clientDate: getTodayDateInput(),
          }),
        }
      );

      if (data.isOutOfContext) {
        setIsOutOfContext(true);
        setWalletDrafts([]);
        setCategoryDrafts([]);
        setSettlementDrafts([]);
        setDrafts([]);
        setSummaryText(data.summary);
      } else {
        setIsOutOfContext(false);
        setWalletDrafts(data.walletDrafts ?? []);
        setCategoryDrafts(data.categoryDrafts ?? []);
        setSettlementDrafts(data.settlementDrafts ?? []);
        setDrafts(data.drafts);
        setSummaryText(data.summary);
      }
    } catch (err) {
      setIsOutOfContext(false);
      setGlobalError(
        err instanceof Error
          ? err.message
          : "Tidak bisa menyiapkan draf catatan. Coba lagi sebentar."
      );
    } finally {
      setPhase("idle");
    }
  }, []);

  const uploadAndTranscribe = useCallback(
    async (audioBlob: Blob) => {
      setGlobalError(null);
      setMicNotice(null);
      setPhase("transcribing");

      const formData = new FormData();
      const extension = audioBlob.type.includes("mp4") ? "mp4" : "webm";
      formData.append("audio", audioBlob, `catatan-suara.${extension}`);

      try {
        const result = await apiFetch<VoiceTranscribeResponse>(
          "/api/voice/transcribe",
          {
            method: "POST",
            body: formData,
          }
        );

        setTranscript(result.transcript);
        await runCategorize(result.transcript);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Rekaman belum terbaca. Coba ulang atau ketik catatan langsung di bawah.";
        setMicNotice(msg);
        setPhase("idle");
        transcriptInputRef.current?.focus();
      }
    },
    [runCategorize]
  );

  async function startRecording() {
    setGlobalError(null);
    setMicNotice(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicNotice(
        "Mikrofon belum tersedia di browser ini. Kamu bisa ketik catatan langsung di kolom bawah."
      );
      transcriptInputRef.current?.focus();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          void uploadAndTranscribe(blob);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setMicNotice(
        "Izin mikrofon belum aktif. Aktifkan izin mikrofon atau ketik catatan langsung di bawah."
      );
      transcriptInputRef.current?.focus();
    }
  }

  async function handleSaveAllDrafts() {
    const actionableSettlements = settlementDrafts.filter(
      isSettlementActionable
    );
    const totalCount =
      walletDrafts.length +
      categoryDrafts.length +
      actionableSettlements.length +
      drafts.length;
    if (totalCount === 0) {
      return;
    }
    setGlobalError(null);

    const setupError = validateSetupDrafts(walletDrafts, categoryDrafts);
    if (setupError) {
      setGlobalError(setupError);
      return;
    }

    const defaultWalletId = wallets.find((w) => !w.isArchived)?.id ?? null;
    const preflightError = buildVoicePreflightError({
      walletDrafts,
      categoryDrafts,
      actionableSettlements,
      drafts,
      defaultWalletId,
      activeCoupleSpace,
    });
    if (preflightError) {
      setGlobalError(preflightError);
      return;
    }

    setSaving(true);
    const setupMaps = createEmptySetupMaps();
    const remainingWallets = new Set(walletDrafts.map((wd) => wd.tempId));
    const remainingCategories = new Set(categoryDrafts.map((cd) => cd.tempId));
    const settledTempIds = new Set<string>();
    let createdAnySetup = false;

    const flushPartialProgress = () => {
      setWalletDrafts((prev) =>
        prev.filter((wd) => remainingWallets.has(wd.tempId))
      );
      setCategoryDrafts((prev) =>
        prev.filter((cd) => remainingCategories.has(cd.tempId))
      );
      setSettlementDrafts((prev) =>
        prev.filter((sd) => !settledTempIds.has(sd.tempId))
      );
      setDrafts((prev) => patchDraftsWithCreatedRefs(prev, setupMaps));
      dispatchUangkuRefresh();
      onSaved?.();
    };

    const hasPartialProgress = () =>
      createdAnySetup ||
      settledTempIds.size > 0 ||
      remainingWallets.size < walletDrafts.length ||
      remainingCategories.size < categoryDrafts.length;

    const resetVoiceState = () => {
      setWalletDrafts([]);
      setCategoryDrafts([]);
      setSettlementDrafts([]);
      setDrafts([]);
      setTranscript("");
      setSummaryText("");
      setIsOutOfContext(false);
    };

    try {
      createdAnySetup = await createSetupDraftsInParallel(
        walletDrafts,
        categoryDrafts,
        setupMaps,
        remainingWallets,
        remainingCategories
      );

      await applyVoiceSettlementsBatch(
        actionableSettlements,
        defaultWalletId,
        settledTempIds
      );

      const items = drafts.map((draft) =>
        mapSingleDraftToItem(
          draft,
          defaultWalletId,
          activeCoupleSpace,
          setupMaps
        )
      );
      if (items.length > 0) {
        await apiFetch("/api/transactions", {
          method: "POST",
          body: JSON.stringify({ items }),
        });
      }

      dispatchUangkuRefresh({
        savedDates:
          items.length > 0 ? items.map((item) => item.date) : undefined,
        savedCount: items.length,
        source: "voice",
      });
      resetVoiceState();
      onSaved?.();
      onClose();
    } catch (err) {
      if (hasPartialProgress()) {
        flushPartialProgress();
      }
      setGlobalError(
        err instanceof Error
          ? err.message
          : "Tidak bisa menyimpan catatan. Periksa koneksi lalu coba lagi."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleRemoveWalletDraft(tempId: string) {
    setWalletDrafts((prev) => prev.filter((item) => item.tempId !== tempId));
    setDrafts((prev) =>
      prev.map((draft) => ({
        ...draft,
        newWalletTempId:
          draft.newWalletTempId === tempId ? null : draft.newWalletTempId,
        newTargetWalletTempId:
          draft.newTargetWalletTempId === tempId
            ? null
            : draft.newTargetWalletTempId,
      }))
    );
  }

  function handleRemoveCategoryDraft(tempId: string) {
    setCategoryDrafts((prev) => prev.filter((item) => item.tempId !== tempId));
    setDrafts((prev) =>
      prev.map((draft) => ({
        ...draft,
        newCategoryTempId:
          draft.newCategoryTempId === tempId ? null : draft.newCategoryTempId,
      }))
    );
  }

  if (!open) {
    return null;
  }

  const isProcessing = phase !== "idle";
  const actionableSettlementCount = settlementDrafts.filter(
    isSettlementActionable
  ).length;
  const totalDraftCount =
    walletDrafts.length +
    categoryDrafts.length +
    actionableSettlementCount +
    drafts.length;

  return (
    <div
      aria-labelledby="voice-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-3 sm:p-5 ${entered ? "is-open" : ""}`}
      data-testid="voice-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        {/* Header */}
        <div className="bg-plum-dots flex items-start justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4">
          <div>
            <h2
              className="font-display text-xl font-bold text-[#FAF8F4] sm:text-2xl"
              id="voice-modal-title"
            >
              Catat Pakai Suara
            </h2>
            <p className="mt-0.5 text-xs text-[#E2DCF0] sm:text-sm">
              Ucapkan transaksi kamu secara santai, lalu cek hasilnya sebelum
              disimpan.
            </p>
          </div>
          <button
            aria-label="Tutup jendela Catat Pakai Suara"
            className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#111111]"
            data-testid="voice-close-btn"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
          <VoiceRecordPanel
            isProcessing={isProcessing}
            onToggleRecord={recording ? stopRecordingStream : startRecording}
            recording={recording}
            recordSeconds={recordSeconds}
          />

          {/* Friendly Animated Progress Pill */}
          {isProcessing ? (
            <div
              className="sticker-card-sm space-y-2 rounded-2xl bg-[#161618] px-4 py-3.5"
              data-testid="voice-progress-pill"
            >
              <div className="flex items-center gap-2.5 text-sm font-bold text-[#FFD54F]">
                <Spinner size={15} />
                <span>
                  {phase === "transcribing"
                    ? "Mendengarkan suaramu..."
                    : "Menyiapkan draf catatan..."}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2B2B34]">
                <div
                  className={`h-full w-full origin-left rounded-full bg-[#FFD54F] transition-transform duration-500 ease-out motion-reduce:transition-none ${
                    phase === "transcribing" ? "scale-x-50" : "scale-x-[0.833]"
                  }`}
                />
              </div>
            </div>
          ) : null}

          {/* Plain-Text Input Box */}
          <div className="sticker-card-sm rounded-2xl bg-[#FAF8F4] p-4 text-[#111111]">
            <label
              className="font-display mb-2 block text-sm font-bold text-[#111111]"
              htmlFor="voice-transcript-textarea"
            >
              Catatan suara (bisa diedit atau ketik langsung)
            </label>

            <textarea
              className="w-full resize-none rounded-xl border-2 border-[#111111] bg-white p-3 text-base font-semibold text-[#111111] placeholder:text-[#6B6778] focus:ring-2 focus:ring-[#E85D26] focus:outline-none sm:text-sm"
              data-testid="voice-transcript-input"
              id="voice-transcript-textarea"
              onChange={(e) => {
                const nextValue = e.target.value;
                setTranscript(nextValue);
                if (!nextValue.trim()) {
                  setIsOutOfContext(false);
                }
              }}
              placeholder="Misal: Tambah dompet SeaBank saldo 500rb, atau beli kopi susu 25rb"
              ref={transcriptInputRef}
              rows={3}
              value={transcript}
            />

            {micNotice ? (
              <p className="mt-2 rounded-xl border-2 border-[#111111] bg-[#FFD54F] px-3 py-2 text-xs font-bold text-[#111111]">
                {micNotice}
              </p>
            ) : null}

            <div className="mt-3 space-y-1.5">
              <span className="block text-[11px] font-bold text-[#4C4858]">
                Contoh cepat (pilih untuk mencoba):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_PROMPTS.map((sample, idx) => (
                  <button
                    className="t-btn t-focus rounded-full border-2 border-[#111111] bg-[#EFECE4] px-3 py-1.5 text-left text-xs font-bold text-[#111111] hover:bg-[#FFD54F]"
                    data-testid={`voice-example-chip-${idx}`}
                    key={sample}
                    onClick={() => {
                      setIsOutOfContext(false);
                      setTranscript(sample);
                    }}
                    type="button"
                  >
                    &ldquo;{sample}&rdquo;
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-[11px] font-medium text-[#524E5E]">
                Rekaman suara hanya dipakai untuk menulis catatan ini dan tidak
                disimpan.
              </p>
              <button
                className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-2 rounded-full bg-[#111111] px-4 py-2 text-xs font-extrabold text-white"
                data-testid="voice-categorize-btn"
                disabled={isProcessing || !transcript.trim()}
                onClick={() => void runCategorize(transcript)}
                type="button"
              >
                {phase === "categorizing" ? (
                  <Spinner size={13} />
                ) : (
                  <NotebookPen
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-[#FFD54F]"
                  />
                )}
                <span>Buat Draf Catatan</span>
              </button>
            </div>
          </div>

          {globalError ? (
            <div
              className="flex items-start gap-2 rounded-2xl border-2 border-[#111111] bg-[#E85D26] p-3 text-xs font-bold text-[#111111]"
              data-testid="voice-error-banner"
              role="alert"
            >
              <ShieldAlert
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>{globalError}</span>
            </div>
          ) : null}

          {isOutOfContext ? (
            <VoiceOutOfContextBanner
              disabled={isProcessing}
              onSelectExample={(sample) => {
                setTranscript(sample);
                void runCategorize(sample);
              }}
              summaryText={summaryText}
            />
          ) : (
            <VoiceApprovalSection
              activeCoupleSpace={activeCoupleSpace}
              categories={categories}
              categoryDrafts={categoryDrafts}
              drafts={drafts}
              onChangeCategoryDraft={(updated) => {
                setCategoryDrafts((prev) =>
                  prev.map((item) =>
                    item.tempId === updated.tempId ? updated : item
                  )
                );
              }}
              onChangeDraft={(updated) => {
                setDrafts((prev) =>
                  prev.map((item) =>
                    item.tempId === updated.tempId ? updated : item
                  )
                );
              }}
              onChangeSettlementDraft={(updated) => {
                setSettlementDrafts((prev) =>
                  prev.map((item) =>
                    item.tempId === updated.tempId ? updated : item
                  )
                );
              }}
              onChangeWalletDraft={(updated) => {
                setWalletDrafts((prev) =>
                  prev.map((item) =>
                    item.tempId === updated.tempId ? updated : item
                  )
                );
              }}
              onRemoveCategoryDraft={handleRemoveCategoryDraft}
              onRemoveDraft={(tempId) => {
                setDrafts((prev) =>
                  prev.filter((item) => item.tempId !== tempId)
                );
              }}
              onRemoveSettlementDraft={(tempId) => {
                setSettlementDrafts((prev) =>
                  prev.filter((item) => item.tempId !== tempId)
                );
              }}
              onRemoveWalletDraft={handleRemoveWalletDraft}
              settlementDrafts={settlementDrafts}
              summaryText={summaryText}
              walletDrafts={walletDrafts}
              wallets={wallets}
            />
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-[2.5px] border-[#111111] bg-[#161618] px-5 py-3.5">
          <p className="text-xs font-semibold text-[#FFD54F]">
            Saldo dan daftar dompet belum berubah sebelum kamu tekan Simpan
            Semua.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={saving}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-2 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="voice-save-all-btn"
              disabled={saving || totalDraftCount === 0 || isProcessing}
              onClick={() => void handleSaveAllDrafts()}
              type="button"
            >
              {saving ? (
                <Spinner size={14} />
              ) : (
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
              )}
              <span>
                {totalDraftCount > 0
                  ? `Simpan Semua (${totalDraftCount})`
                  : "Simpan Semua"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

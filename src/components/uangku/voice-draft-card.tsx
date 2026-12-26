"use client";

import { Sparkles, Trash2, Users } from "lucide-react";
import type { SplitModeValue, TransactionTypeValue } from "@/lib/accounting";
import { calculatePatunganSplit, formatIDR } from "@/lib/accounting";
import { parseIntegerIDR } from "./api";
import { TransactionTypeBadge } from "./stickers";
import type { CategoryItem, VoiceDraftItem, WalletItem } from "./types";

const DRAFT_TYPES: readonly { label: string; value: TransactionTypeValue }[] = [
  { value: "EXPENSE", label: "Pengeluaran" },
  { value: "INCOME", label: "Pemasukan" },
  { value: "TRANSFER", label: "Transfer" },
  { value: "DEBT", label: "Hutang" },
  { value: "RECEIVABLE", label: "Piutang" },
];

interface DraftPatunganControlsProps {
  draft: VoiceDraftItem;
  isPatungan: boolean;
  onChange: (updated: VoiceDraftItem) => void;
  partnerName: string | null;
}

function DraftPatunganControls({
  draft,
  isPatungan,
  partnerName,
  onChange,
}: DraftPatunganControlsProps) {
  function togglePatungan(nextEnabled: boolean) {
    if (!nextEnabled) {
      onChange({
        ...draft,
        isCoupleShared: false,
        splitMode: "NONE",
        payerShareAmount: null,
        partnerShareAmount: null,
      });
      return;
    }
    const split =
      draft.amount > 0
        ? calculatePatunganSplit(draft.amount, "EQUAL")
        : { payerShareAmount: 0, partnerShareAmount: 0 };
    onChange({
      ...draft,
      isCoupleShared: true,
      splitMode: "EQUAL",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
    });
  }

  function handleSplitModeChange(mode: SplitModeValue) {
    if (mode === "EQUAL" && draft.amount > 0) {
      const split = calculatePatunganSplit(draft.amount, "EQUAL");
      onChange({
        ...draft,
        splitMode: "EQUAL",
        payerShareAmount: split.payerShareAmount,
        partnerShareAmount: split.partnerShareAmount,
      });
      return;
    }
    onChange({ ...draft, splitMode: mode });
  }

  const payerPreview =
    draft.payerShareAmount ?? draft.amount - Math.floor(draft.amount / 2);
  const partnerPreview =
    draft.partnerShareAmount ?? Math.floor(draft.amount / 2);

  return (
    <div className="rounded-xl border-2 border-[#111111] bg-[#1E1C36] p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-[#FFD54F]">
          <input
            checked={isPatungan}
            className="h-4 w-4 accent-[#FFD54F]"
            onChange={(e) => togglePatungan(e.target.checked)}
            type="checkbox"
          />
          <Users className="h-3.5 w-3.5" />
          <span>Patungan dengan {partnerName ?? "Pasangan"}</span>
        </label>

        {isPatungan ? (
          <div className="flex gap-1.5">
            <button
              className={`rounded-full border border-[#111111] px-2.5 py-0.5 text-[11px] font-bold ${
                draft.splitMode === "EQUAL"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#2C294A] text-[#FAF8F4]"
              }`}
              onClick={() => handleSplitModeChange("EQUAL")}
              type="button"
            >
              50/50
            </button>
            <button
              className={`rounded-full border border-[#111111] px-2.5 py-0.5 text-[11px] font-bold ${
                draft.splitMode === "CUSTOM"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#2C294A] text-[#FAF8F4]"
              }`}
              onClick={() => handleSplitModeChange("CUSTOM")}
              type="button"
            >
              Kustom
            </button>
          </div>
        ) : null}
      </div>

      {isPatungan ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[#D0CCDC]">
          {draft.splitMode === "CUSTOM" ? (
            <>
              <label className="inline-flex items-center gap-1.5">
                <span>Porsi Kamu:</span>
                <input
                  className="w-24 rounded-lg border border-[#111111] bg-[#FAF8F4] px-2 py-0.5 text-xs font-bold text-[#111111] tabular-nums"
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
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>Porsi Pasangan:</span>
                <input
                  className="w-24 rounded-lg border border-[#111111] bg-[#FAF8F4] px-2 py-0.5 text-xs font-bold text-[#111111] tabular-nums"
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
              </label>
            </>
          ) : (
            <span>
              Porsi kamu:{" "}
              <strong className="text-[#8AE8A8]">
                {formatIDR(payerPreview)}
              </strong>{" "}
              · Piutang ke pasangan:{" "}
              <strong className="text-[#FFD54F]">
                {formatIDR(partnerPreview)}
              </strong>
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}

interface VoiceDraftCardProps {
  activeCoupleSpace: {
    id: string;
    name: string;
    partnerId: string | null;
    partnerName: string | null;
  } | null;
  categories: readonly CategoryItem[];
  draft: VoiceDraftItem;
  index: number;
  onChange: (updated: VoiceDraftItem) => void;
  onRemove: (tempId: string) => void;
  wallets: readonly WalletItem[];
}

export function VoiceDraftCard({
  draft,
  index,
  wallets,
  categories,
  activeCoupleSpace,
  onChange,
  onRemove,
}: VoiceDraftCardProps) {
  const usableWallets = wallets.filter((w) => !w.isArchived);
  const matchingCategories = categories.filter(
    (c) => c.kind === (draft.type === "INCOME" ? "INCOME" : "EXPENSE")
  );
  const canSplit =
    draft.type === "EXPENSE" && Boolean(activeCoupleSpace?.partnerId);
  const isPatungan =
    canSplit && (draft.splitMode === "EQUAL" || draft.splitMode === "CUSTOM");

  function handleTypeChange(nextType: TransactionTypeValue) {
    const nextCats = categories.filter(
      (c) => c.kind === (nextType === "INCOME" ? "INCOME" : "EXPENSE")
    );
    const fallbackTarget =
      usableWallets.find((w) => w.id !== draft.walletId)?.id ?? null;

    onChange({
      ...draft,
      type: nextType,
      categoryId:
        nextType === "EXPENSE" || nextType === "INCOME"
          ? (nextCats[0]?.id ?? null)
          : null,
      walletId:
        nextType === "DEBT"
          ? null
          : (draft.walletId ?? usableWallets[0]?.id ?? null),
      targetWalletId:
        nextType === "TRANSFER"
          ? (draft.targetWalletId ?? fallbackTarget)
          : null,
      splitMode: nextType === "EXPENSE" ? draft.splitMode : "NONE",
      isCoupleShared: nextType === "EXPENSE" ? draft.isCoupleShared : false,
    });
  }

  function handleAmountChange(raw: string) {
    const nextAmount = parseIntegerIDR(raw);
    if (draft.splitMode === "EQUAL" && nextAmount > 0) {
      const split = calculatePatunganSplit(nextAmount, "EQUAL");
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

  const confidencePct = Math.round(
    Math.min(1, Math.max(0, draft.confidence || 0.85)) * 100
  );

  return (
    <div
      className="sticker-card-sm space-y-3 rounded-2xl bg-[#161618] p-4"
      data-testid={`voice-draft-card-${index}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-code rounded-full border border-[#111111] bg-[#2E2D38] px-2 py-0.5 text-[11px] font-bold text-[#FFD54F]">
            Draft #{index + 1}
          </span>
          <TransactionTypeBadge isPatungan={isPatungan} type={draft.type} />
          <span className="font-mono-code inline-flex items-center gap-1 rounded-full bg-[#24242C] px-2 py-0.5 text-[11px] text-[#8AE8A8]">
            <Sparkles className="h-3 w-3" />
            {confidencePct}% yakin
          </span>
        </div>
        <button
          aria-label={`Hapus draft ${index + 1}`}
          className="sticker-btn flex h-8 w-8 items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
          data-testid={`voice-draft-remove-${index}`}
          onClick={() => onRemove(draft.tempId)}
          type="button"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label
            className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
            htmlFor={`draft-type-${draft.tempId}`}
          >
            Jenis
          </label>
          <select
            className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
            data-testid={`voice-draft-type-${index}`}
            id={`draft-type-${draft.tempId}`}
            onChange={(e) =>
              handleTypeChange(e.target.value as TransactionTypeValue)
            }
            value={draft.type}
          >
            {DRAFT_TYPES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
            htmlFor={`draft-amount-${draft.tempId}`}
          >
            Nominal (Rp)
          </label>
          <input
            className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-extrabold text-[#111111] tabular-nums"
            data-testid={`voice-draft-amount-${index}`}
            id={`draft-amount-${draft.tempId}`}
            inputMode="numeric"
            onChange={(e) => handleAmountChange(e.target.value)}
            type="text"
            value={draft.amount > 0 ? String(draft.amount) : ""}
          />
        </div>

        <div className="sm:col-span-2">
          <label
            className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
            htmlFor={`draft-desc-${draft.tempId}`}
          >
            Deskripsi
          </label>
          <input
            className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-semibold text-[#111111]"
            data-testid={`voice-draft-description-${index}`}
            id={`draft-desc-${draft.tempId}`}
            onChange={(e) =>
              onChange({ ...draft, description: e.target.value })
            }
            type="text"
            value={draft.description}
          />
        </div>

        {draft.type === "DEBT" ? null : (
          <div>
            <label
              className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
              htmlFor={`draft-wallet-${draft.tempId}`}
            >
              {draft.type === "TRANSFER" ? "Dompet Asal" : "Dompet"}
            </label>
            <select
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
              data-testid={`voice-draft-wallet-${index}`}
              id={`draft-wallet-${draft.tempId}`}
              onChange={(e) =>
                onChange({ ...draft, walletId: e.target.value || null })
              }
              value={draft.walletId ?? usableWallets[0]?.id ?? ""}
            >
              {usableWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {draft.type === "TRANSFER" ? (
          <div>
            <label
              className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
              htmlFor={`draft-target-${draft.tempId}`}
            >
              Dompet Tujuan
            </label>
            <select
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
              id={`draft-target-${draft.tempId}`}
              onChange={(e) =>
                onChange({ ...draft, targetWalletId: e.target.value || null })
              }
              value={draft.targetWalletId ?? ""}
            >
              {usableWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {draft.type === "EXPENSE" || draft.type === "INCOME" ? (
          <div>
            <label
              className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
              htmlFor={`draft-cat-${draft.tempId}`}
            >
              Kategori
            </label>
            <select
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
              data-testid={`voice-draft-category-${index}`}
              id={`draft-cat-${draft.tempId}`}
              onChange={(e) =>
                onChange({ ...draft, categoryId: e.target.value || null })
              }
              value={draft.categoryId ?? matchingCategories[0]?.id ?? ""}
            >
              {matchingCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {draft.type === "DEBT" || draft.type === "RECEIVABLE" ? (
          <div>
            <label
              className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
              htmlFor={`draft-party-${draft.tempId}`}
            >
              Kontak / Pihak
            </label>
            <input
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
              id={`draft-party-${draft.tempId}`}
              onChange={(e) =>
                onChange({ ...draft, counterpartyName: e.target.value || null })
              }
              placeholder="Nama pihak"
              type="text"
              value={draft.counterpartyName ?? ""}
            />
          </div>
        ) : null}

        <div>
          <label
            className="mb-1 block text-[11px] font-bold text-[#A8A4B3]"
            htmlFor={`draft-date-${draft.tempId}`}
          >
            Tanggal
          </label>
          <input
            className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
            id={`draft-date-${draft.tempId}`}
            onChange={(e) => onChange({ ...draft, date: e.target.value })}
            type="date"
            value={draft.date}
          />
        </div>
      </div>

      {canSplit ? (
        <DraftPatunganControls
          draft={draft}
          isPatungan={isPatungan}
          onChange={onChange}
          partnerName={activeCoupleSpace?.partnerName ?? null}
        />
      ) : null}

      {draft.reasoning ? (
        <p className="rounded-xl bg-[#22222B] px-3 py-1.5 text-[11px] text-[#C8C3D6]">
          <strong className="text-[#FFD54F]">Alasan AI:</strong>{" "}
          {draft.reasoning}
        </p>
      ) : null}
    </div>
  );
}

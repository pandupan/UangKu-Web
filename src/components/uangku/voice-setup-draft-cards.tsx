"use client";

import { Check, CheckCircle2, ShieldCheck, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { formatIDR } from "@/lib/accounting";
import { parseIntegerIDR } from "./api";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";
import type {
  VoiceCategoryDraftItem,
  VoiceSettlementDraftItem,
  VoiceWalletDraftItem,
  VoiceWalletDraftType,
  WalletItem,
} from "./types";
import { WalletIcon } from "./wallet-icons";

const WALLET_TYPE_OPTIONS: StickerSelectOption[] = [
  { value: "CASH", label: "Tunai" },
  { value: "BANK", label: "Bank" },
  { value: "EWALLET", label: "E-Wallet" },
  { value: "INVESTMENT", label: "Sekuritas" },
];

const PELESIR_COLOR_SWATCHES = [
  { hex: "#FFD54F", label: "Kuning Batik" },
  { hex: "#8AE8A8", label: "Hijau Mint" },
  { hex: "#C4B5FD", label: "Ungu Pastel" },
  { hex: "#E85D26", label: "Oranye Bata" },
  { hex: "#38BDF8", label: "Biru Langit" },
  { hex: "#F472B6", label: "Merah Muda" },
] as const;

const GENERIC_WALLET_ICONS = new Set([
  "wallet",
  "cash",
  "banknote",
  "bank",
  "building",
  "ewallet",
  "smartphone",
  "investment",
  "sekuritas",
]);

const DEFAULT_ICON_BY_TYPE: Record<VoiceWalletDraftType, string> = {
  CASH: "wallet",
  BANK: "bank",
  EWALLET: "ewallet",
  INVESTMENT: "investment",
};

function ColorSwatchPicker({
  ariaLabelPrefix,
  onSelect,
  selectedColor,
}: {
  ariaLabelPrefix: string;
  onSelect: (hex: string) => void;
  selectedColor: string;
}) {
  const normalizedSelected = selectedColor.trim().toLowerCase();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {PELESIR_COLOR_SWATCHES.map((swatch) => {
        const isSelected = normalizedSelected === swatch.hex.toLowerCase();
        return (
          <button
            aria-label={`${ariaLabelPrefix} ${swatch.label}`}
            aria-pressed={isSelected}
            className={`t-btn t-focus flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-[#111111] ${
              isSelected
                ? "ring-2 ring-[#FAF8F4] ring-offset-2 ring-offset-[#161618]"
                : "opacity-85 hover:opacity-100"
            }`}
            key={swatch.hex}
            onClick={() => onSelect(swatch.hex)}
            style={{ backgroundColor: swatch.hex }}
            type="button"
          >
            {isSelected ? (
              <Check
                aria-hidden="true"
                className="h-4 w-4 text-[#111111]"
                strokeWidth={3}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

interface VoiceWalletDraftCardProps {
  draft: VoiceWalletDraftItem;
  index: number;
  onChange: (updated: VoiceWalletDraftItem) => void;
  onRemove: (tempId: string) => void;
}

export function VoiceWalletDraftCard({
  draft,
  index,
  onChange,
  onRemove,
}: VoiceWalletDraftCardProps) {
  function handleTypeChange(nextType: VoiceWalletDraftType) {
    const normalizedIcon = draft.icon.trim().toLowerCase();
    const nextIcon = GENERIC_WALLET_ICONS.has(normalizedIcon)
      ? DEFAULT_ICON_BY_TYPE[nextType]
      : draft.icon;
    onChange({ ...draft, type: nextType, icon: nextIcon });
  }

  return (
    <div
      className="sticker-card-sm space-y-3 rounded-2xl bg-[#161618] p-4"
      data-testid={`voice-wallet-draft-card-${index}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <WalletIcon icon={draft.icon} size="md" type={draft.type} />
          <span className="font-mono-code rounded-full border border-[#111111] bg-[#2E2D38] px-2.5 py-0.5 text-[11px] font-bold text-[#FFD54F]">
            Dompet #{index + 1}
          </span>
          <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
            Dompet Baru
          </span>
        </div>
        <button
          aria-label={`Hapus dompet baru ${index + 1}`}
          className="sticker-btn t-btn t-focus flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
          data-testid={`voice-wallet-draft-remove-${index}`}
          onClick={() => onRemove(draft.tempId)}
          type="button"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`wallet-draft-name-${draft.tempId}`}
          >
            Nama Dompet
          </label>
          <input
            className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-semibold text-[#111111] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none sm:text-sm"
            data-testid={`voice-wallet-draft-name-${index}`}
            id={`wallet-draft-name-${draft.tempId}`}
            maxLength={60}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            placeholder="Mis. SeaBank, Bank Jago, GoPay"
            type="text"
            value={draft.name}
          />
        </div>

        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`wallet-draft-type-${draft.tempId}`}
          >
            Tipe
          </label>
          <StickerSelect
            id={`wallet-draft-type-${draft.tempId}`}
            onChange={(val) => handleTypeChange(val as VoiceWalletDraftType)}
            options={WALLET_TYPE_OPTIONS}
            triggerTestId={`voice-wallet-draft-type-${index}`}
            value={draft.type}
          />
        </div>

        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`wallet-draft-balance-${draft.tempId}`}
          >
            Saldo Awal (Rp)
          </label>
          <input
            className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums focus:ring-2 focus:ring-[#FFD54F] focus:outline-none sm:text-sm"
            data-testid={`voice-wallet-draft-balance-${index}`}
            id={`wallet-draft-balance-${draft.tempId}`}
            inputMode="numeric"
            onChange={(e) =>
              onChange({ ...draft, balance: parseIntegerIDR(e.target.value) })
            }
            placeholder="0"
            type="text"
            value={draft.balance > 0 ? String(draft.balance) : ""}
          />
        </div>

        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-bold text-[#D0CCDC]">
            Warna Stiker
          </span>
          <ColorSwatchPicker
            ariaLabelPrefix="Pilih warna dompet"
            onSelect={(hex) => onChange({ ...draft, color: hex })}
            selectedColor={draft.color}
          />
        </div>
      </div>

      {draft.reasoning ? (
        <p className="rounded-xl border border-white/15 bg-[#1E1C36] px-3 py-2 text-[11px] leading-relaxed text-[#D8D3E8]">
          {draft.reasoning}
        </p>
      ) : null}
    </div>
  );
}

interface VoiceCategoryDraftCardProps {
  draft: VoiceCategoryDraftItem;
  index: number;
  onChange: (updated: VoiceCategoryDraftItem) => void;
  onRemove: (tempId: string) => void;
}

export function VoiceCategoryDraftCard({
  draft,
  index,
  onChange,
  onRemove,
}: VoiceCategoryDraftCardProps) {
  return (
    <div
      className="sticker-card-sm space-y-3 rounded-2xl bg-[#161618] p-4"
      data-testid={`voice-category-draft-card-${index}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className="h-7 w-7 shrink-0 rounded-full border-2 border-[#111111] shadow-[2px_2px_0_#111111]"
            style={{ backgroundColor: draft.color }}
          />
          <span className="font-mono-code rounded-full border border-[#111111] bg-[#2E2D38] px-2.5 py-0.5 text-[11px] font-bold text-[#FFD54F]">
            Kategori #{index + 1}
          </span>
          <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#C4B5FD] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
            Kategori Baru
          </span>
        </div>
        <button
          aria-label={`Hapus kategori baru ${index + 1}`}
          className="sticker-btn t-btn t-focus flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
          data-testid={`voice-category-draft-remove-${index}`}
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
            htmlFor={`category-draft-name-${draft.tempId}`}
          >
            Nama Kategori
          </label>
          <input
            className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-semibold text-[#111111] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none sm:text-sm"
            data-testid={`voice-category-draft-name-${index}`}
            id={`category-draft-name-${draft.tempId}`}
            maxLength={50}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            placeholder="Mis. Skincare, Freelance"
            type="text"
            value={draft.name}
          />
        </div>

        <div>
          <span className="mb-1 block text-xs font-bold text-[#D0CCDC]">
            Jenis
          </span>
          <div className="flex gap-2">
            <button
              aria-pressed={draft.kind === "EXPENSE"}
              className={`sticker-btn t-btn t-focus min-h-[44px] flex-1 cursor-pointer rounded-full px-3 py-2 text-xs font-extrabold ${
                draft.kind === "EXPENSE"
                  ? "bg-[#E85D26] text-[#111111]"
                  : "bg-[#2C294A] text-[#FAF8F4]"
              }`}
              data-testid={`voice-category-draft-kind-expense-${index}`}
              onClick={() => onChange({ ...draft, kind: "EXPENSE" })}
              type="button"
            >
              Pengeluaran
            </button>
            <button
              aria-pressed={draft.kind === "INCOME"}
              className={`sticker-btn t-btn t-focus min-h-[44px] flex-1 cursor-pointer rounded-full px-3 py-2 text-xs font-extrabold ${
                draft.kind === "INCOME"
                  ? "bg-[#8AE8A8] text-[#111111]"
                  : "bg-[#2C294A] text-[#FAF8F4]"
              }`}
              data-testid={`voice-category-draft-kind-income-${index}`}
              onClick={() => onChange({ ...draft, kind: "INCOME" })}
              type="button"
            >
              Pemasukan
            </button>
          </div>
        </div>

        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-bold text-[#D0CCDC]">
            Warna Stiker
          </span>
          <ColorSwatchPicker
            ariaLabelPrefix="Pilih warna kategori"
            onSelect={(hex) => onChange({ ...draft, color: hex })}
            selectedColor={draft.color}
          />
        </div>
      </div>

      {draft.reasoning ? (
        <p className="rounded-xl border border-white/15 bg-[#1E1C36] px-3 py-2 text-[11px] leading-relaxed text-[#D8D3E8]">
          {draft.reasoning}
        </p>
      ) : null}
    </div>
  );
}

function getSettlementDraftBadge(action: VoiceSettlementDraftItem["action"]): {
  className: string;
  label: string;
} {
  switch (action) {
    case "MARK_PAID":
      return {
        label: "Pelunasan Hutang",
        className: "bg-[#8AE8A8] text-[#111111]",
      };
    case "CONFIRM":
      return {
        label: "Konfirmasi Terima",
        className: "bg-[#8AE8A8] text-[#111111]",
      };
    case "SETTLE_EXTERNAL":
      return {
        label: "Tandai Lunas",
        className: "bg-[#8AE8A8] text-[#111111]",
      };
    case "WAIT_DEBTOR":
      return {
        label: "Menunggu Pengirim",
        className: "bg-[#FFD54F] text-[#111111]",
      };
    default:
      return {
        label: "Belum Cocok",
        className: "bg-[#FFD54F] text-[#111111]",
      };
  }
}

interface VoiceSettlementDraftCardProps {
  draft: VoiceSettlementDraftItem;
  index: number;
  onChange: (updated: VoiceSettlementDraftItem) => void;
  onRemove: (tempId: string) => void;
  wallets: readonly WalletItem[];
}

export function VoiceSettlementDraftCard({
  draft,
  index,
  wallets,
  onChange,
  onRemove,
}: VoiceSettlementDraftCardProps) {
  const usableWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );
  const walletOptions = useMemo<StickerSelectOption[]>(
    () =>
      usableWallets.map((w) => ({
        value: w.id,
        label: w.name,
        subtitle: formatIDR(w.balance),
        icon: <WalletIcon icon={w.icon} size="xs" type={w.type} />,
      })),
    [usableWallets]
  );

  const isActionable =
    draft.action === "MARK_PAID" ||
    draft.action === "SETTLE_EXTERNAL" ||
    draft.action === "CONFIRM";
  const badge = getSettlementDraftBadge(draft.action);
  const selectedWalletId = draft.walletId ?? usableWallets[0]?.id ?? "";
  const counterpartyLabel = draft.counterpartyName ?? "Teman / Kontak";

  return (
    <div
      className="sticker-card-sm space-y-3 rounded-2xl bg-[#161618] p-4"
      data-testid={`voice-settlement-draft-card-${index}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-code rounded-full border border-[#111111] bg-[#2E2D38] px-2.5 py-0.5 text-[11px] font-bold text-[#FFD54F]">
            Pelunasan #{index + 1}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}
          >
            {draft.action === "CONFIRM" ? (
              <ShieldCheck
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0"
              />
            ) : (
              <CheckCircle2
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0"
              />
            )}
            <span>{badge.label}</span>
          </span>
        </div>
        <button
          aria-label={`Hapus pelunasan ${index + 1}`}
          className="sticker-btn t-btn t-focus flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
          data-testid={`voice-settlement-draft-remove-${index}`}
          onClick={() => onRemove(draft.tempId)}
          type="button"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />
        </button>
      </div>

      <div className="rounded-xl border-2 border-[#111111] bg-[#222226] p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-extrabold text-[#FAF8F4]">
              {draft.matchedDescription ?? `Pelunasan ke ${counterpartyLabel}`}
            </p>
            <p className="mt-0.5 text-[#C8C3D6]">
              {draft.direction === "RECEIVE_REPAYMENT" ? "Dari" : "Kepada"}{" "}
              <strong className="text-[#FAF8F4]">{counterpartyLabel}</strong>
            </p>
          </div>
          {draft.amount > 0 ? (
            <span className="font-display shrink-0 text-lg font-bold text-[#8AE8A8] tabular-nums">
              {formatIDR(draft.amount)}
            </span>
          ) : null}
        </div>
      </div>

      {isActionable ? (
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#D0CCDC]"
            htmlFor={`settlement-draft-wallet-${draft.tempId}`}
          >
            {draft.action === "CONFIRM"
              ? "Dompet Penerima Dana"
              : "Dompet Pembayaran"}
          </label>
          <StickerSelect
            id={`settlement-draft-wallet-${draft.tempId}`}
            onChange={(val) => {
              const found = usableWallets.find((w) => w.id === val);
              onChange({
                ...draft,
                walletId: val || null,
                walletName: found?.name ?? draft.walletName,
              });
            }}
            options={walletOptions}
            placeholder="Pilih dompet"
            triggerTestId={`voice-settlement-draft-wallet-${index}`}
            value={selectedWalletId}
          />
        </div>
      ) : null}

      {draft.reasoning ? (
        <p
          className={`rounded-xl border px-3 py-2 text-[11px] leading-relaxed font-semibold ${
            isActionable
              ? "border-[#111111] bg-[#1E1C36] text-[#8AE8A8]"
              : "border-[#111111] bg-[#FFD54F] text-[#111111]"
          }`}
        >
          {draft.reasoning}
        </p>
      ) : null}
    </div>
  );
}

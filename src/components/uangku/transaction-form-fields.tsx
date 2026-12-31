"use client";

import { ChevronDown } from "lucide-react";
import { useId } from "react";
import type { TransactionTypeValue } from "@/lib/accounting";
import { formatIDR } from "@/lib/accounting";
import { formatDayLabel, shiftDateKey, toDateKey } from "@/lib/dates";
import { ChoiceField, WalletField } from "./choice-field";
import { AmountField, ChipGroup, Notice, Toggle } from "./controls";
import { useApi } from "./data";
import { PhotoField } from "./photo-field";
import type { ActiveCoupleContextInfo } from "./shell-context";
import { StickerDatePicker } from "./sticker-date-picker";
import { TRANSACTION_TYPE_META } from "./stickers";
import type { TransactionForm } from "./transaction-form";
import { getFallbackDescription, getShares } from "./transaction-form";
import type { CategoryItem, FriendsResponse, WalletItem } from "./types";

interface FieldsProps {
  form: TransactionForm;
  onChange: (changes: Partial<TransactionForm>) => void;
}

const OTHER_TYPES = [
  { type: "TRANSFER", hint: "Pindah uang antar dompetmu." },
  {
    type: "RECEIVABLE",
    hint: "Orang lain pinjam uangmu. Saldo berkurang sekarang, lalu kembali saat dibayar.",
  },
  {
    type: "DEBT",
    hint: "Kamu pinjam uang orang lain. Saldo baru berkurang saat kamu membayarnya.",
  },
] as const;
const WALLET_LABEL: Record<TransactionTypeValue, string> = {
  DEBT: "",
  EXPENSE: "Dari dompet",
  INCOME: "Masuk ke dompet",
  RECEIVABLE: "Uangnya dari dompet",
  TRANSFER: "Dari dompet",
};
const SOMEONE_ELSE = { label: "Orang lain", value: "" };

/** Keluar dan Masuk paling sering, jadi tiga jenis lain disimpan di balik "Lainnya". */
export function TypeField({ form, onChange }: FieldsProps) {
  const other = OTHER_TYPES.find((item) => item.type === form.type);
  return (
    <div className="grid grid-cols-1 gap-2">
      <ChipGroup
        fill
        label="Jenis catatan"
        onChange={(type) => onChange({ type })}
        options={[
          { label: "Keluar", testId: "tx-type-EXPENSE", value: "EXPENSE" },
          { label: "Masuk", testId: "tx-type-INCOME", value: "INCOME" },
          {
            label: "Lainnya",
            testId: "tx-type-other",
            value: other?.type ?? "TRANSFER",
          },
        ]}
        value={form.type}
      />
      {other ? (
        <>
          <ChipGroup
            fill
            label="Jenis lainnya"
            onChange={(type) => onChange({ type })}
            options={OTHER_TYPES.map(({ type }) => ({
              label: TRANSACTION_TYPE_META[type].label,
              testId: `tx-type-${type}`,
              value: type,
            }))}
            value={other.type}
          />
          <p className="text-soft text-sm">{other.hint}</p>
        </>
      ) : null}
    </div>
  );
}

/** Lawan hutang atau piutang: teman, pasangan, atau nama bebas. */
export function PersonField({
  couple,
  form,
  isEditing,
  onChange,
}: FieldsProps & {
  couple: ActiveCoupleContextInfo | null;
  isEditing: boolean;
}) {
  const inputId = useId();
  const { data } = useApi<FriendsResponse>(isEditing ? null : "/api/friends");

  const people = new Map<string, string>();
  if (!isEditing) {
    if (couple?.partnerId) {
      people.set(couple.partnerId, couple.partnerName ?? "Pasangan");
    }
    for (const { user } of data?.friends ?? []) {
      people.set(user.id, user.name);
    }
    if (form.counterpartyUserId && !people.has(form.counterpartyUserId)) {
      people.set(form.counterpartyUserId, form.counterpartyName);
    }
  }

  const question =
    form.type === "DEBT" ? "Pinjam dari siapa?" : "Siapa yang pinjam?";
  const nameLabel = people.size > 0 ? "Namanya" : question;
  const isLinked = !isEditing && form.counterpartyUserId !== "";

  return (
    <div className="grid grid-cols-1 gap-3">
      {people.size > 0 ? (
        <ChoiceField
          label={question}
          onChange={(userId) =>
            onChange({
              counterpartyUserId: userId,
              counterpartyName: people.get(userId) ?? "",
            })
          }
          options={[
            ...[...people].map(([value, label]) => ({ label, value })),
            SOMEONE_ELSE,
          ]}
          testId="tx-person"
          value={form.counterpartyUserId}
        />
      ) : null}
      {isLinked ? (
        <p className="text-muted text-sm">
          Catatan ini juga muncul di akun {form.counterpartyName}.
        </p>
      ) : (
        <div>
          <label className="field-label" htmlFor={inputId}>
            {nameLabel}
          </label>
          <input
            autoComplete="off"
            className="field"
            data-testid="tx-counterparty-input"
            id={inputId}
            maxLength={100}
            onChange={(event) =>
              onChange({ counterpartyName: event.target.value })
            }
            placeholder="Misalnya Bayu"
            type="text"
            value={form.counterpartyName}
          />
        </div>
      )}
    </div>
  );
}

/** Dompet asal, ditambah dompet tujuan untuk transfer. Hutang belum memakai dompet. */
export function WalletFields({
  form,
  isEditing,
  onChange,
  wallets,
}: FieldsProps & { isEditing: boolean; wallets: readonly WalletItem[] }) {
  if (form.type === "DEBT") {
    return null;
  }
  const targets = wallets.filter((wallet) => wallet.id !== form.walletId);
  return (
    <>
      <WalletField
        label={WALLET_LABEL[form.type]}
        onChange={(walletId) => onChange({ walletId })}
        spending={isEditing || form.type === "INCOME" ? 0 : form.amount}
        testId="tx-wallet-select"
        value={form.walletId}
        wallets={wallets}
      />
      {form.type === "TRANSFER" && targets.length > 0 ? (
        <WalletField
          label="Ke dompet"
          onChange={(targetWalletId) => onChange({ targetWalletId })}
          testId="tx-target-wallet-select"
          value={form.targetWalletId}
          wallets={targets}
        />
      ) : null}
      {form.type === "TRANSFER" && targets.length === 0 ? (
        <Notice tone="info">
          Transfer butuh dua dompet. Tambah dompet lain dulu di menu Dompet.
        </Notice>
      ) : null}
    </>
  );
}

/** Membagi pengeluaran dengan pasangan. */
export function SplitFields({
  couple,
  form,
  isEditing,
  onChange,
}: FieldsProps & { couple: ActiveCoupleContextInfo; isEditing: boolean }) {
  const partnerName = couple.partnerName ?? "pasangan";
  const { partner, payer } = getShares(form);
  const isEachPays = form.coupleMode === "EACH_PAYS";
  const isActive = form.coupleMode !== "NONE";

  return (
    <div className="grid grid-cols-1 gap-3">
      {isEditing ? (
        <p className="font-bold">Dibagi dengan {partnerName}</p>
      ) : (
        <Toggle
          checked={isActive}
          label={`Bagi dengan ${partnerName}`}
          onChange={(checked) =>
            onChange({ coupleMode: checked ? "TALANGI" : "NONE" })
          }
          testId="tx-couple-toggle"
        />
      )}
      {isActive ? (
        <>
          {isEditing ? null : (
            <ChipGroup
              fill
              label="Cara bayar"
              onChange={(coupleMode) => onChange({ coupleMode })}
              options={[
                {
                  label: "Aku bayar dulu",
                  testId: "tx-couple-mode-TALANGI",
                  value: "TALANGI",
                },
                {
                  label: "Bayar masing-masing",
                  testId: "tx-couple-mode-EACH_PAYS",
                  value: "EACH_PAYS",
                },
              ]}
              value={form.coupleMode}
            />
          )}
          <ChipGroup
            label="Cara bagi"
            onChange={(style) =>
              onChange({ partnerShare: style === "CUSTOM" ? partner : null })
            }
            options={[
              {
                label: "Bagi rata",
                testId: "tx-split-equal-btn",
                value: "EQUAL",
              },
              {
                label: "Atur porsi",
                testId: "tx-split-custom-btn",
                value: "CUSTOM",
              },
            ]}
            value={form.partnerShare === null ? "EQUAL" : "CUSTOM"}
          />
          {form.partnerShare === null ? null : (
            <div className="grid grid-cols-2 gap-3">
              <AmountField
                label="Porsimu"
                onChange={(value) =>
                  onChange({ partnerShare: Math.max(0, form.amount - value) })
                }
                testId="tx-payer-share-input"
                value={Math.max(0, payer)}
              />
              <AmountField
                label={`Porsi ${partnerName}`}
                onChange={(partnerShare) => onChange({ partnerShare })}
                testId="tx-partner-share-input"
                value={partner}
              />
            </div>
          )}
          {isEachPays && couple.partnerWallets.length > 0 ? (
            <WalletField
              label={`Dompet ${partnerName}`}
              onChange={(partnerWalletId) => onChange({ partnerWalletId })}
              testId="tx-partner-wallet-select"
              value={form.partnerWalletId}
              wallets={couple.partnerWallets}
            />
          ) : null}
          {form.amount > 0 && payer >= 0 ? (
            <p className="text-soft text-[15px]" data-testid="tx-split-summary">
              {isEachPays
                ? `${formatIDR(payer)} keluar dari dompetmu, ${formatIDR(partner)} dari dompet ${partnerName}.`
                : `${partnerName} perlu bayar ${formatIDR(partner)} ke kamu.`}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Isian yang jarang perlu disentuh, terlipat dengan nilai bawaan. */
export function ExtraFields({
  categories,
  form,
  isEditing,
  onBusyChange,
  onChange,
  onOpen,
}: FieldsProps & {
  categories: readonly CategoryItem[];
  isEditing: boolean;
  onBusyChange: (busy: boolean) => void;
  onOpen: () => void;
}) {
  const id = useId();
  const today = toDateKey();
  const yesterday = shiftDateKey(today, -1);

  return (
    <details
      className="group"
      onToggle={(event) => {
        if (event.currentTarget.open && !isEditing) {
          onOpen();
          event.currentTarget.scrollIntoView({ block: "nearest" });
        }
      }}
      open={isEditing}
    >
      <summary
        className="t-focus flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl font-bold [&::-webkit-details-marker]:hidden"
        data-testid="tx-more-btn"
      >
        <span className="mr-auto">Catatan, tanggal, foto</span>
        <span className="text-muted text-sm font-semibold">
          {formatDayLabel(form.date)}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="h-5 w-5 shrink-0 group-open:rotate-180"
        />
      </summary>
      <div className="grid grid-cols-1 gap-4 pt-2">
        <div>
          <label className="field-label" htmlFor={`${id}-note`}>
            Catatan
          </label>
          <input
            autoComplete="off"
            className="field"
            data-testid="tx-description-input"
            id={`${id}-note`}
            maxLength={240}
            onChange={(event) => onChange({ description: event.target.value })}
            placeholder={getFallbackDescription(form, categories)}
            type="text"
            value={form.description}
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`${id}-date`}>
            Tanggal
          </label>
          <div className="flex flex-wrap gap-2">
            <ChipGroup
              label="Tanggal cepat"
              onChange={(date) => onChange({ date })}
              options={[
                { label: "Hari ini", testId: "tx-date-today", value: today },
                {
                  label: "Kemarin",
                  testId: "tx-date-yesterday",
                  value: yesterday,
                },
              ]}
              value={form.date}
            />
            <StickerDatePicker
              className="min-w-52 flex-1"
              id={`${id}-date`}
              onChange={(date) => onChange({ date })}
              testId="tx-date-input"
              value={form.date}
            />
          </div>
        </div>
        <PhotoField
          folder="receipt"
          label="Lampirkan foto"
          onBusyChange={onBusyChange}
          onChange={(receiptKey) => onChange({ receiptKey })}
          testId="tx-receipt-input"
          value={form.receiptKey}
        />
      </div>
    </details>
  );
}

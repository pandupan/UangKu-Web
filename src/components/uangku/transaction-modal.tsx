"use client";

import { Camera, Mic } from "lucide-react";
import type { FocusEvent, FormEvent } from "react";
import { useId, useRef, useState } from "react";
import type { TransactionTypeValue } from "@/lib/accounting";
import { AmountPad } from "./amount-pad";
import { apiFetch, dispatchUangkuRefresh } from "./api";
import { CategoryGrid } from "./category-grid";
import { AmountField, Notice } from "./controls";
import { DiscardPrompt, useDiscardGuard } from "./discard-guard";
import { Sheet } from "./sheet";
import type { ActiveCoupleContextInfo } from "./shell-context";
import { useUangkuShell } from "./shell-context";
import { TRANSACTION_TYPE_META } from "./stickers";
import type {
  FormContext,
  TransactionForm,
  TransactionModalDefaults,
} from "./transaction-form";
import {
  buildPayload,
  canSplit,
  createForm,
  getCategoryOptions,
  hasUnsavedInput,
  isLoan,
  looksLikeRepayment,
  validateForm,
  withDefaults,
} from "./transaction-form";
import {
  ExtraFields,
  PersonField,
  SplitFields,
  TypeField,
  WalletFields,
} from "./transaction-form-fields";
import type { CategoryItem, TransactionItem, WalletItem } from "./types";

export type { TransactionModalDefaults } from "./transaction-form";

interface TransactionModalProps {
  activeCoupleSpace: ActiveCoupleContextInfo | null;
  categories: readonly CategoryItem[];
  defaults?: TransactionModalDefaults | null;
  /** Catatan hasil bacaan AI yang belum tersimpan: isiannya dikembalikan, tidak dikirim ke server. */
  draft?: { form: TransactionForm; onSave: (form: TransactionForm) => void };
  editingTransaction?: TransactionItem | null;
  onClose: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

/** Dompet terakhir dipakai, diingat per jenis: gaji dan jajan biasanya beda dompet. */
function getLastWalletKey(type: TransactionTypeValue): string {
  return `uangku:dompet-terakhir:${type}`;
}

export function TransactionModal({
  activeCoupleSpace: couple,
  categories,
  defaults = null,
  draft: unsaved,
  editingTransaction: editing = null,
  onClose,
  open,
  wallets,
}: TransactionModalProps) {
  const formId = useId();
  const amountRef = useRef<HTMLDivElement>(null);
  const isEditing = editing !== null;
  const isNew = !(isEditing || unsaved);
  const context: FormContext = {
    categories,
    couple,
    editing,
    wallets: wallets.filter((wallet) => !wallet.isArchived),
  };

  const [initial] = useState(
    () => unsaved?.form ?? createForm(context, defaults)
  );
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasPad] = useState(
    () => window.matchMedia("(pointer: coarse)").matches
  );
  const [padOpen, setPadOpen] = useState(hasPad && isNew);

  const form = withDefaults(
    draft,
    context,
    localStorage.getItem(getLastWalletKey(draft.type))
  );
  const categoryOptions = getCategoryOptions(form.type, categories);
  const guard = useDiscardGuard(
    hasUnsavedInput(draft, initial, !isNew),
    onClose
  );

  function update(changes: Partial<TransactionForm>) {
    setDraft((current) => ({ ...current, ...changes }));
    setError(null);
    guard.keepEditing();
  }

  function handleFocus(event: FocusEvent<HTMLElement>) {
    if (
      event.target instanceof HTMLInputElement &&
      event.target.type === "text"
    ) {
      setPadOpen(event.target.inputMode === "none");
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const problem = validateForm(form, context);
    if (problem) {
      setError(problem);
      return;
    }
    if (unsaved) {
      unsaved.onSave(form);
      return;
    }
    setSaving(true);
    setError(null);
    const payload = buildPayload(form, context);
    try {
      await apiFetch(
        editing ? `/api/transactions/${editing.id}` : "/api/transactions",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        }
      );
      if (payload.walletId && !editing) {
        localStorage.setItem(getLastWalletKey(form.type), payload.walletId);
      }
      onClose();
      dispatchUangkuRefresh({
        savedCount: 1,
        savedDates: [payload.date],
        source: "manual",
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Catatan belum tersimpan. Coba lagi ya."
      );
      setSaving(false);
    }
  }

  const footer = guard.isAsking ? (
    <DiscardPrompt onDiscard={onClose} onKeep={guard.keepEditing} />
  ) : (
    <div className="grid grid-cols-1 gap-3">
      {error ? <Notice testId="tx-form-error">{error}</Notice> : null}
      {padOpen ? (
        <AmountPad
          onChange={(amount) => {
            update({ amount });
            // Di layar pendek nominalnya bisa tergulung saat memilih kategori.
            amountRef.current?.scrollIntoView({ block: "nearest" });
          }}
          value={form.amount}
        />
      ) : null}
      <button
        className="btn btn-primary"
        data-testid="tx-submit-btn"
        disabled={saving || uploading}
        form={formId}
        type="submit"
      >
        {saving ? "Menyimpan" : "Simpan"}
      </button>
    </div>
  );

  return (
    <Sheet
      footer={footer}
      locked={saving}
      onClose={guard.requestClose}
      open={open}
      testId="transaction-modal"
      title={
        isNew
          ? "Catat"
          : `Ubah ${TRANSACTION_TYPE_META[initial.type].label.toLowerCase()}`
      }
    >
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: hanya mengamati kolom mana yang sedang diisi */}
      <form
        className="grid grid-cols-1 gap-4"
        id={formId}
        onFocus={handleFocus}
        onSubmit={(event) => void save(event)}
      >
        {isEditing ? null : <TypeField form={form} onChange={update} />}

        <div ref={amountRef}>
          <AmountField
            autoFocus={isNew}
            big
            inputMode={hasPad ? "none" : "numeric"}
            label="Nominal"
            onChange={(amount) => update({ amount })}
            testId="tx-amount-input"
            value={form.amount}
          />
        </div>

        {isNew ? <Shortcuts /> : null}

        {categoryOptions.length > 0 ? (
          <CategoryGrid
            categories={categoryOptions}
            onChange={(categoryId) => update({ categoryId })}
            value={form.categoryId}
          />
        ) : null}

        {isLoan(form.type) ? (
          <PersonField
            couple={couple}
            form={form}
            isEditing={isEditing}
            onChange={update}
          />
        ) : null}

        <WalletFields
          form={form}
          isEditing={isEditing}
          onChange={update}
          wallets={context.wallets}
        />

        {couple && canSplit(form, context) ? (
          <SplitFields
            couple={couple}
            form={form}
            isEditing={isEditing}
            onChange={update}
          />
        ) : null}

        <ExtraFields
          categories={categories}
          form={form}
          isOpen={!isNew}
          onBusyChange={setUploading}
          onChange={update}
          onOpen={() => setPadOpen(false)}
        />

        {looksLikeRepayment(form) ? (
          <Notice testId="tx-debt-repayment-warning">
            Ini akan menambah hutang baru. Untuk membayar hutang lama, buka
            catatannya di Transaksi lalu tekan Sudah kubayar.
          </Notice>
        ) : null}
      </form>
    </Sheet>
  );
}

/** Dua cara mencatat tanpa mengisi formulir. */
function Shortcuts() {
  const { openReceiptModal, openVoiceModal } = useUangkuShell();
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <button
        className="chip"
        data-testid="fab-voice-btn"
        onClick={openVoiceModal}
        type="button"
      >
        <Mic aria-hidden="true" className="text-coral h-4.5 w-4.5" />
        Ucapkan saja
      </button>
      <button
        className="chip"
        data-testid="fab-receipt-btn"
        onClick={openReceiptModal}
        type="button"
      >
        <Camera aria-hidden="true" className="text-mint h-4.5 w-4.5" />
        Foto struk
      </button>
    </div>
  );
}

"use client";

import { Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { formatIDR } from "@/lib/accounting";
import { formatDayLabel, toDateKey } from "@/lib/dates";
import { CategoryForm } from "./category-form";
import { WalletField } from "./choice-field";
import { ChipGroup } from "./controls";
import type { Drafts, NoteDraft } from "./drafts";
import { isPayable } from "./drafts";
import { DomainIcon, TRANSACTION_TYPE_META } from "./stickers";
import type { FormContext } from "./transaction-form";
import {
  canSplit,
  getFallbackDescription,
  getShares,
  isLoan,
  withDefaults,
} from "./transaction-form";
import { TransactionModal } from "./transaction-modal";
import type { VoiceSettlementDraftItem } from "./types";
import { WalletForm } from "./wallet-form";
import { WalletIcon } from "./wallet-icons";

const SOMEONE_ELSE = "";

type Editing = { id: string; kind: "category" | "note" | "wallet" } | null;

/**
 * Daftar "Sudah benar?" untuk hasil ucapan dan foto struk. Setiap baris bisa
 * diubah di lembar yang sama dengan mencatat biasa, atau dibuang.
 */
export function DraftReview({
  context,
  drafts,
  onChange,
}: {
  /** Sudah termasuk dompet dan kategori baru dari `getDraftContext`. */
  context: FormContext;
  drafts: Drafts;
  onChange: (drafts: Drafts) => void;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const { categories, notes, settlements, wallets } = drafts;

  const edit = (kind: "category" | "note" | "wallet", id: string) => () =>
    setEditing({ id, kind });
  const finish = (changes: Partial<Drafts>) => {
    onChange({ ...drafts, ...changes });
    setEditing(null);
  };
  const updateNote = (updated: NoteDraft) =>
    finish({
      notes: notes.map((item) => (item.id === updated.id ? updated : item)),
    });

  const note = notes.find(({ id }) => id === editing?.id);

  return (
    <>
      <ul className="grid grid-cols-1 gap-3" data-testid="draft-list">
        {wallets.map((wallet) => (
          <DraftRow
            amount={formatIDR(wallet.balance)}
            details="Dompet baru"
            icon={<WalletIcon icon={wallet.icon} type={wallet.type} />}
            key={wallet.tempId}
            onEdit={edit("wallet", wallet.tempId)}
            onRemove={() =>
              finish({ wallets: wallets.filter((item) => item !== wallet) })
            }
            title={wallet.name}
          />
        ))}
        {categories.map((category) => (
          <DraftRow
            color={category.color}
            details={`Kategori ${category.kind === "INCOME" ? "pemasukan" : "pengeluaran"} baru`}
            icon={<DomainIcon className="h-6 w-6" name={category.icon} />}
            key={category.tempId}
            onEdit={edit("category", category.tempId)}
            onRemove={() =>
              finish({
                categories: categories.filter((item) => item !== category),
              })
            }
            title={category.name}
          />
        ))}
        {settlements.map((settlement) => (
          <SettlementRow
            context={context}
            key={settlement.tempId}
            onChange={(walletId) =>
              finish({
                settlements: settlements.map((item) =>
                  item === settlement ? { ...item, walletId } : item
                ),
              })
            }
            onRemove={() =>
              finish({
                settlements: settlements.filter((item) => item !== settlement),
              })
            }
            settlement={settlement}
          />
        ))}
        {notes.map((item) => (
          <NoteRow
            context={context}
            key={item.id}
            note={item}
            onChange={updateNote}
            onEdit={edit("note", item.id)}
            onRemove={() =>
              finish({ notes: notes.filter((other) => other !== item) })
            }
          />
        ))}
      </ul>

      {editing?.kind === "note" && note ? (
        <TransactionModal
          activeCoupleSpace={context.couple}
          categories={context.categories}
          draft={{
            form: withDefaults(note.form, context, null),
            onSave: (form) => updateNote({ ...note, candidates: [], form }),
          }}
          onClose={() => setEditing(null)}
          open
          wallets={context.wallets}
        />
      ) : null}
      {editing?.kind === "wallet" ? (
        <WalletForm
          onClose={() => setEditing(null)}
          onDraftSave={({ type, ...values }) =>
            finish({
              wallets: wallets.map((item) =>
                item.tempId === editing.id && type !== "SHARED"
                  ? { ...item, ...values, type }
                  : item
              ),
            })
          }
          wallet={context.wallets.find(({ id }) => id === editing.id)}
        />
      ) : null}
      {editing?.kind === "category" ? (
        <CategoryForm
          category={context.categories.find(({ id }) => id === editing.id)}
          onClose={() => setEditing(null)}
          onDraftSave={(values) =>
            finish({
              categories: categories.map((item) =>
                item.tempId === editing.id ? { ...item, ...values } : item
              ),
            })
          }
        />
      ) : null}
    </>
  );
}

function DraftRow({
  amount,
  children,
  color,
  details,
  icon,
  onEdit,
  onRemove,
  title,
}: {
  amount?: string;
  children?: ReactNode;
  color?: string;
  details: string;
  icon: ReactNode;
  onEdit?: () => void;
  onRemove: () => void;
  title: string;
}) {
  return (
    <li className="panel grid grid-cols-1 gap-3 p-4" data-testid="draft-row">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center"
          style={{ color }}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-cream font-bold break-words">{title}</p>
          <p className="text-soft text-sm wrap-anywhere">{details}</p>
          {amount ? (
            <p className="text-cream font-extrabold whitespace-nowrap tabular-nums">
              {amount}
            </p>
          ) : null}
        </div>
        {onEdit ? (
          <button
            aria-label={`Ubah ${title}`}
            className="icon-btn"
            data-testid="draft-edit-btn"
            onClick={onEdit}
            type="button"
          >
            <Pencil aria-hidden="true" className="h-4.5 w-4.5" />
          </button>
        ) : null}
        <button
          aria-label={`Buang ${title}`}
          className="icon-btn"
          data-testid="draft-remove-btn"
          onClick={onRemove}
          type="button"
        >
          <Trash2 aria-hidden="true" className="h-4.5 w-4.5" />
        </button>
      </div>
      {children}
    </li>
  );
}

function NoteRow({
  context,
  note,
  onChange,
  onEdit,
  onRemove,
}: {
  context: FormContext;
  note: NoteDraft;
  onChange: (note: NoteDraft) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const form = withDefaults(note.form, context, null);
  const { sign, label } = TRANSACTION_TYPE_META[form.type];
  const category = context.categories.find(({ id }) => id === form.categoryId);
  const walletName = (id: string) =>
    context.wallets.find((wallet) => wallet.id === id)?.name;
  const isPlain = form.type === "EXPENSE" || form.type === "INCOME";
  const details = [
    isPlain ? category?.name : label,
    isLoan(form.type) ? form.counterpartyName : null,
    form.type === "DEBT" ? null : walletName(form.walletId),
    form.type === "TRANSFER" ? `ke ${walletName(form.targetWalletId)}` : null,
    form.date === toDateKey() ? null : formatDayLabel(form.date),
  ];
  const isSplit = canSplit(form, context) && form.coupleMode !== "NONE";

  return (
    <DraftRow
      amount={`${sign}${formatIDR(form.amount)}`}
      color={category?.color ?? "var(--color-kuning)"}
      details={details.filter(Boolean).join(", ")}
      icon={
        <DomainIcon
          className="h-6 w-6"
          name={noteIcon(form.type, category?.icon)}
        />
      }
      onEdit={onEdit}
      onRemove={onRemove}
      title={
        form.description || getFallbackDescription(form, context.categories)
      }
    >
      {isSplit ? (
        <p className="text-lavender-soft text-sm font-semibold">
          {form.coupleMode === "EACH_PAYS"
            ? "Bayar masing-masing"
            : "Kamu bayar dulu"}
          , porsi {context.couple?.partnerName ?? "pasangan"}{" "}
          {formatIDR(getShares(form).partner)}
        </p>
      ) : null}
      {note.candidates.length > 0 ? (
        <div data-testid="draft-candidates">
          <p className="mb-2 font-bold">Yang mana orangnya?</p>
          <ChipGroup
            label="Yang mana orangnya?"
            onChange={(counterpartyUserId) =>
              onChange({
                ...note,
                form: {
                  ...note.form,
                  counterpartyName:
                    note.candidates.find(({ id }) => id === counterpartyUserId)
                      ?.name ?? note.form.counterpartyName,
                  counterpartyUserId,
                },
              })
            }
            options={[
              ...note.candidates.map(({ friendCode, id, name }) => ({
                label: friendCode ? `${name} (${friendCode})` : name,
                value: id,
              })),
              { label: "Orang lain", value: SOMEONE_ELSE },
            ]}
            value={form.counterpartyUserId}
          />
        </div>
      ) : null}
    </DraftRow>
  );
}

function noteIcon(
  type: NoteDraft["form"]["type"],
  categoryIcon: string | undefined
): string | undefined {
  if (type === "TRANSFER") {
    return "transfer";
  }
  return isLoan(type) ? "loan" : categoryIcon;
}

function SettlementRow({
  context,
  onChange,
  onRemove,
  settlement,
}: {
  context: FormContext;
  onChange: (walletId: string) => void;
  onRemove: () => void;
  settlement: VoiceSettlementDraftItem;
}) {
  const { amount, counterpartyName, direction, matchedDescription } =
    settlement;
  const isIncoming = direction === "RECEIVE_REPAYMENT";
  const canPay = isPayable(settlement);
  const person = counterpartyName ?? "seseorang";
  return (
    <DraftRow
      amount={amount > 0 ? formatIDR(amount) : undefined}
      color="var(--color-mint)"
      details={matchedDescription ?? "Belum ketemu catatannya"}
      icon={<DomainIcon className="h-6 w-6" name="loan" />}
      onRemove={onRemove}
      title={
        isIncoming ? `${person} bayar hutang` : `Bayar hutang ke ${person}`
      }
    >
      {canPay ? (
        <WalletField
          label={isIncoming ? "Masuk ke dompet" : "Dari dompet"}
          onChange={onChange}
          spending={isIncoming ? 0 : amount}
          testId="draft-settlement-wallet"
          value={settlement.walletId ?? context.wallets[0]?.id ?? ""}
          wallets={context.wallets}
        />
      ) : (
        <p className="text-kuning text-sm font-semibold">
          {settlement.reasoning}
        </p>
      )}
    </DraftRow>
  );
}

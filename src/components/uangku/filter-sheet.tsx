"use client";

import { useState } from "react";
import { ChoiceField } from "./choice-field";
import { Toggle } from "./controls";
import { useApi } from "./data";
import { Sheet } from "./sheet";
import { useUangkuShell } from "./shell-context";
import type { FilterChanges, TransactionFilters } from "./transaction-filters";
import type { CategoryItem, FriendsResponse } from "./types";
import { WalletIcon } from "./wallet-icons";

const ANY = { label: "Semua", value: "" };
/** Kategori bawaan ada 11, dan semuanya lebih cepat ditemukan sebagai chip. */
const MAX_CATEGORY_CHIPS = 16;

export const DEBT_STATUS_LABEL = {
  UNPAID: "Belum lunas",
  PENDING_CONFIRMATION: "Menunggu konfirmasi",
  SETTLED: "Lunas",
} as const;

/** "Lainnya" ada di pemasukan dan pengeluaran, jadi yang kembar diberi keterangan. */
export function getCategoryLabel(
  category: CategoryItem,
  categories: readonly CategoryItem[]
): string {
  const hasTwin = categories.some(
    (other) => other.name === category.name && other.kind !== category.kind
  );
  if (!hasTwin) {
    return category.name;
  }
  return `${category.name} (${category.kind === "INCOME" ? "masuk" : "keluar"})`;
}

export function FilterSheet({
  filters,
  onApply,
  onClose,
}: {
  filters: TransactionFilters;
  onApply: (changes: FilterChanges) => void;
  onClose: () => void;
}) {
  const { activeCoupleSpace, categories, coupleMode, wallets } =
    useUangkuShell();
  const { data } = useApi<FriendsResponse>("/api/friends");
  const [draft, setDraft] = useState<FilterChanges>({
    categoryId: filters.categoryId,
    couple: filters.couple,
    debtStatus: filters.debtStatus,
    friendId: filters.friendId,
    walletId: filters.walletId,
  });
  const friends = data?.friends ?? [];
  const usableCategories = categories.filter(
    (category) =>
      (filters.type !== "INCOME" && filters.type !== "EXPENSE") ||
      category.kind === filters.type
  );

  function fieldProps(name: keyof TransactionFilters) {
    return {
      onChange: (value: string) =>
        setDraft((current) => ({ ...current, [name]: value })),
      testId: `filter-${name}`,
      value: draft[name] ?? "",
    };
  }

  return (
    <Sheet
      footer={
        <div className="flex gap-3">
          <button
            className="btn flex-1"
            data-testid="filter-reset-btn"
            onClick={() =>
              onApply({
                categoryId: "",
                couple: "",
                debtStatus: "",
                friendId: "",
                walletId: "",
              })
            }
            type="button"
          >
            Hapus saringan
          </button>
          <button
            className="btn btn-primary flex-1"
            data-testid="filter-apply-btn"
            onClick={() => onApply(draft)}
            type="button"
          >
            Tampilkan
          </button>
        </div>
      }
      onClose={onClose}
      open
      testId="filter-sheet"
      title="Saring catatan"
    >
      <div className="grid grid-cols-1 gap-5">
        <ChoiceField
          {...fieldProps("walletId")}
          label="Dompet"
          options={[
            ANY,
            ...wallets.map((wallet) => ({
              icon: (
                <WalletIcon icon={wallet.icon} size="xs" type={wallet.type} />
              ),
              label: wallet.name,
              value: wallet.id,
            })),
          ]}
        />
        <ChoiceField
          {...fieldProps("categoryId")}
          label="Kategori"
          maxChips={MAX_CATEGORY_CHIPS}
          options={[
            ANY,
            ...usableCategories.map((category) => ({
              colorDot: category.color,
              label: getCategoryLabel(category, usableCategories),
              value: category.id,
            })),
          ]}
        />
        <ChoiceField
          {...fieldProps("debtStatus")}
          label="Hutang dan piutang"
          options={[
            ANY,
            ...Object.entries(DEBT_STATUS_LABEL).map(([value, label]) => ({
              label,
              value,
            })),
          ]}
        />
        {friends.length > 0 ? (
          <ChoiceField
            {...fieldProps("friendId")}
            label="Teman"
            options={[
              ANY,
              ...friends.map(({ user }) => ({
                label: user.name,
                value: user.id,
              })),
            ]}
          />
        ) : null}
        {activeCoupleSpace && coupleMode ? (
          <Toggle
            checked={draft.couple === "1"}
            label="Hanya catatan berdua"
            onChange={(checked) =>
              setDraft((current) => ({
                ...current,
                couple: checked ? "1" : "",
              }))
            }
            testId="filter-couple-only"
          />
        ) : null}
      </div>
    </Sheet>
  );
}

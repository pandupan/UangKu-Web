"use client";

import { formatIDR } from "@/lib/accounting";
import { ChipGroup } from "./controls";
import { Balance } from "./layout-parts";
import { useUangkuShell } from "./shell-context";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";
import type { PartnerWalletBrief, WalletItem } from "./types";
import { WalletIcon } from "./wallet-icons";

/** Pilihan tunggal berlabel: chip bila sedikit, daftar yang bisa dicari bila banyak. */
export function ChoiceField({
  label,
  maxChips = 8,
  onChange,
  options,
  testId,
  value,
}: {
  label: string;
  maxChips?: number;
  onChange: (value: string) => void;
  options: readonly StickerSelectOption[];
  testId: string;
  value: string;
}) {
  if (options.length > maxChips) {
    return (
      <StickerSelect
        label={label}
        onChange={onChange}
        options={options}
        triggerTestId={testId}
        value={value}
      />
    );
  }
  return (
    <div data-testid={testId}>
      <p aria-hidden="true" className="field-label">
        {label}
      </p>
      <ChipGroup
        label={label}
        onChange={onChange}
        options={options.map((option) => ({
          icon: option.icon,
          label: (
            <span className="max-w-56 truncate leading-normal">
              {option.label}
            </span>
          ),
          testId: `${testId}-option-${option.value}`,
          value: option.value,
        }))}
        value={value}
      />
    </div>
  );
}

/** Pilih dompet, lengkap dengan saldonya bila dompet milik sendiri. */
export function WalletField({
  label,
  onChange,
  spending = 0,
  testId,
  value,
  wallets,
}: {
  label: string;
  onChange: (walletId: string) => void;
  /** Nominal yang akan keluar, untuk memberi tahu bila saldonya kurang. */
  spending?: number;
  testId: string;
  value: string;
  wallets: readonly (WalletItem | PartnerWalletBrief)[];
}) {
  const { balanceHidden } = useUangkuShell();
  const selected = wallets.find((wallet) => wallet.id === value);
  const balance = selected && "balance" in selected ? selected.balance : null;

  return (
    <div>
      <ChoiceField
        label={label}
        onChange={onChange}
        options={wallets.map((wallet) => ({
          icon: <WalletIcon icon={wallet.icon} size="xs" type={wallet.type} />,
          label: wallet.name,
          subtitle:
            "balance" in wallet && !balanceHidden
              ? formatIDR(wallet.balance)
              : undefined,
          value: wallet.id,
        }))}
        testId={testId}
        value={value}
      />
      {balance === null ? null : (
        <p
          className="text-muted mt-1.5 text-sm"
          data-testid={`${testId}-balance`}
        >
          Saldo <Balance value={balance} />
          {spending > balance ? (
            <span className="text-kuning"> tidak cukup, nanti jadi minus</span>
          ) : null}
        </p>
      )}
    </div>
  );
}

"use client";

import { useId, useState } from "react";
import { apiFetch, dispatchUangkuRefresh, uploadPhoto } from "./api";
import { ColorPicker } from "./color-picker";
import { AmountField, ChipGroup, Notice, Toggle } from "./controls";
import { Balance } from "./layout-parts";
import { PhotoButton } from "./photo-button";
import { Sheet } from "./sheet";
import { useUangkuShell } from "./shell-context";
import { WALLET_TYPE_META } from "./stickers";
import type { WalletItem, WalletTypeValue } from "./types";
import { useAction } from "./use-action";
import { WalletCard } from "./wallet-card";
import type { WalletLogo } from "./wallet-icons";
import {
  getWalletLogo,
  isWalletPhoto,
  WALLET_LOGOS,
  WalletIcon,
} from "./wallet-icons";

const PERSONAL_TYPES: WalletTypeValue[] = [
  "CASH",
  "BANK",
  "EWALLET",
  "INVESTMENT",
];
const SEARCH_MIN_LOGOS = 8;
const NEW_WALLET = {
  balance: 0,
  color: WALLET_TYPE_META.BANK.accent,
  icon: WALLET_TYPE_META.BANK.icon,
  isSharedWithPartner: false,
  type: "BANK",
} as const;

/** Logo bawaan sebuah jenis dompet, bukan merek tertentu. */
function isGeneric(logo: WalletLogo): boolean {
  return Object.values(WALLET_TYPE_META).some((meta) => meta.icon === logo.id);
}

/** Logo umum seperti "Bank" tidak dijadikan nama dompet. */
function getLogoName(logo: WalletLogo | null): string {
  return logo && !isGeneric(logo) ? logo.label : "";
}

export type WalletValues = Pick<
  WalletItem,
  "balance" | "color" | "icon" | "name" | "type"
>;

/** Lembar tambah dompet, atau ubah bila `wallet` diisi. */
export function WalletForm({
  onClose,
  onDraftSave,
  wallet,
}: {
  onClose: () => void;
  /** Untuk dompet yang belum dibuat: isiannya dikembalikan, tidak dikirim ke server. */
  onDraftSave?: (values: WalletValues) => void;
  wallet?: WalletItem;
}) {
  const formId = useId();
  const { activeCoupleSpace, coupleMode } = useUangkuShell();
  const couple = coupleMode && !onDraftSave ? activeCoupleSpace : null;
  const { busy, error, run, setError } = useAction();

  const initial = wallet ?? NEW_WALLET;
  const [type, setType] = useState<WalletTypeValue>(initial.type);
  // null selama belum diketik: namanya mengikuti logo yang dipilih.
  const [typedName, setTypedName] = useState<string | null>(
    wallet?.name ?? null
  );
  const [balance, setBalance] = useState(initial.balance);
  const [icon, setIcon] = useState(initial.icon);
  const [color, setColor] = useState(initial.color);
  const [isShared, setIsShared] = useState(initial.isSharedWithPartner);

  const types =
    couple || wallet?.type === "SHARED"
      ? [...PERSONAL_TYPES, "SHARED" as const]
      : PERSONAL_TYPES;
  const canShare = Boolean(couple?.partnerId) && type !== "SHARED";
  const logo = isWalletPhoto(icon) ? null : getWalletLogo(icon, type);
  const name = typedName ?? getLogoName(logo);

  function changeType(next: WalletTypeValue) {
    setType(next);
    setColor(WALLET_TYPE_META[next].accent);
    if (!isWalletPhoto(icon)) {
      setIcon(WALLET_TYPE_META[next].icon);
    }
  }

  function changeLogo(next: WalletLogo) {
    setIcon(next.id);
    setColor(next.color);
  }

  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Tulis nama dompetnya dulu ya.");
      return;
    }
    if (onDraftSave) {
      onDraftSave({ balance, color, icon, name: trimmed, type });
      return;
    }
    void run(async () => {
      await apiFetch(wallet ? `/api/wallets/${wallet.id}` : "/api/wallets", {
        method: wallet ? "PATCH" : "POST",
        body: JSON.stringify({
          color,
          icon,
          name: trimmed,
          type,
          // Hanya dikirim bila diubah, supaya transaksi yang masuk sementara lembar terbuka tidak tertimpa.
          ...(balance === wallet?.balance ? {} : { balance }),
          ...(canShare ? { isSharedWithPartner: isShared } : {}),
        }),
      });
      dispatchUangkuRefresh();
      onClose();
    });
  }

  return (
    <Sheet
      footer={
        <button
          className="btn btn-primary w-full"
          data-testid="wallet-submit-btn"
          disabled={busy}
          form={formId}
          type="submit"
        >
          Simpan
        </button>
      }
      locked={busy}
      onClose={onClose}
      open
      testId="wallet-form-modal"
      title={wallet ? "Ubah dompet" : "Dompet baru"}
    >
      <form
        className="grid grid-cols-1 gap-5"
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <WalletCard color={color} icon={icon} type={type}>
          <p className="text-cream truncate font-bold">
            {name.trim() || "Nama dompet"}
          </p>
          <p className="font-display text-xl font-semibold">
            <Balance value={balance} />
          </p>
        </WalletCard>

        <div>
          <p className="field-label">Jenis</p>
          <ChipGroup
            label="Jenis dompet"
            onChange={changeType}
            options={types.map((value) => ({
              label: WALLET_TYPE_META[value].label,
              testId: `wallet-type-${value}`,
              value,
            }))}
            value={type}
          />
          {type === "SHARED" ? (
            <p className="text-muted mt-2">
              Kalian berdua bisa melihat dan memakainya.
            </p>
          ) : null}
        </div>

        <div>
          <label className="field-label" htmlFor={`${formId}-name`}>
            Nama
          </label>
          <input
            autoComplete="off"
            className="field"
            data-testid="wallet-name-input"
            id={`${formId}-name`}
            maxLength={60}
            onChange={(event) => setTypedName(event.target.value)}
            placeholder="Misalnya Tabungan"
            value={name}
          />
        </div>

        <AmountField
          hint={
            wallet && !onDraftSave
              ? "Kalau diubah, saldo langsung diganti tanpa membuat catatan."
              : undefined
          }
          label="Isinya sekarang"
          onChange={setBalance}
          testId="wallet-balance-input"
          value={balance}
        />

        <LogoPicker onChange={changeLogo} selected={logo} type={type} />
        <PhotoButton
          disabled={busy}
          onPick={(file) =>
            void run(async () => {
              setIcon(`img:${await uploadPhoto(file, "wallet")}`);
            })
          }
          testId="wallet-icon-upload-input"
        >
          {logo ? "Pakai foto sendiri" : "Ganti foto"}
        </PhotoButton>

        <ColorPicker
          extra={logo?.color ?? WALLET_TYPE_META[type].accent}
          onChange={setColor}
          value={color}
        />

        {canShare ? (
          <Toggle
            checked={isShared}
            description="Saldonya ikut terlihat di halaman Berdua."
            label={`Bagikan ke ${couple?.partnerName ?? "pasangan"}`}
            onChange={setIsShared}
            testId="wallet-share-toggle"
          />
        ) : null}

        {error ? <Notice testId="wallet-form-error">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}

function LogoPicker({
  onChange,
  selected,
  type,
}: {
  onChange: (logo: WalletLogo) => void;
  selected: WalletLogo | null;
  type: WalletTypeValue;
}) {
  const name = useId();
  const [query, setQuery] = useState("");
  const forType = WALLET_LOGOS.filter(
    // Dompet Bersama bisa berupa rekening atau e-wallet apa saja.
    (logo) => logo.type === type || type === "SHARED"
  );
  const needle = query.trim().toLowerCase();
  const logos = needle
    ? WALLET_LOGOS.filter((logo) => logo.label.toLowerCase().includes(needle))
    : WALLET_LOGOS.filter(
        (logo) => forType.includes(logo) || logo === selected
      );

  return (
    <div className="grid grid-cols-1 gap-2.5">
      <p className="field-label mb-0">Logo</p>
      {forType.length > SEARCH_MIN_LOGOS ? (
        <input
          aria-label="Cari logo"
          autoComplete="off"
          className="field"
          data-testid="wallet-logo-search"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
            }
          }}
          placeholder="Cari bank atau e-wallet"
          type="search"
          value={query}
        />
      ) : null}
      <div
        aria-label="Logo dompet"
        className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2"
        role="radiogroup"
      >
        {logos.map((logo) => (
          <label
            className="bg-raised has-checked:border-kuning has-focus-visible:outline-kuning flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border-2 border-transparent px-1 py-2.5 text-center text-sm leading-tight font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            key={logo.id}
          >
            <input
              checked={logo === selected}
              className="sr-only"
              data-testid={`wallet-icon-option-${logo.id}`}
              name={name}
              onChange={() => onChange(logo)}
              type="radio"
            />
            <WalletIcon icon={logo.id} />
            {logo.label}
          </label>
        ))}
      </div>
      {logos.length === 0 ? (
        <p className="text-muted">
          Logonya belum ada. Pakai foto sendiri saja.
        </p>
      ) : null}
    </div>
  );
}

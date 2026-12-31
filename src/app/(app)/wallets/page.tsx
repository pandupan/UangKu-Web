"use client";

import {
  ArrowLeftRight,
  PiggyBank,
  Plus,
  Repeat,
  Tag,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { lazy, Suspense, useState } from "react";
import { Loading } from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import {
  Balance,
  MenuLink,
  PageHeader,
  Panel,
} from "@/components/uangku/layout-parts";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { WALLET_TYPE_META } from "@/components/uangku/stickers";
import type { WalletItem } from "@/components/uangku/types";
import { WalletIcon } from "@/components/uangku/wallet-icons";

const WalletForm = lazy(() =>
  import("@/components/uangku/wallet-form").then((mod) => ({
    default: mod.WalletForm,
  }))
);

export default function WalletsPage() {
  const { activeCoupleSpace, coupleMode, openTransactionModal, user, wallets } =
    useUangkuShell();
  const [adding, setAdding] = useState(false);

  const partnerName = coupleMode ? activeCoupleSpace?.partnerName : null;
  const { data } = useApi<{
    archivedWallets: WalletItem[];
    partnerSharedWallets?: WalletItem[];
  }>("/api/wallets");
  const archivedWallets = data?.archivedWallets ?? [];
  const partnerWallets = partnerName ? (data?.partnerSharedWallets ?? []) : [];
  const personalTotal = wallets
    .filter((wallet) => wallet.userId === user?.id && wallet.type !== "SHARED")
    .reduce((sum, wallet) => sum + wallet.balance, 0);

  return (
    <div className="grid grid-cols-1 gap-6" data-testid="wallets-page">
      <PageHeader title="Dompet" />
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-[auto_1fr]">
        <section className="sticker-card bg-kuning text-ink grid grid-cols-1 gap-4 rounded-3xl p-5">
          <div>
            <h2 className="text-[15px] font-bold">Semua uang pribadimu</h2>
            <p
              className="font-display text-[clamp(1.5rem,8vw,1.875rem)] font-semibold break-words"
              data-testid="wallets-total"
            >
              <Balance value={personalTotal} />
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {wallets.length > 1 ? (
              <button
                className="btn btn-white bg-lavender-soft flex-1"
                data-testid="wallets-transfer-btn"
                onClick={() => openTransactionModal({ type: "TRANSFER" })}
                type="button"
              >
                <ArrowLeftRight aria-hidden="true" className="h-5 w-5" />
                Transfer
              </button>
            ) : null}
            <button
              className="btn btn-white flex-1"
              data-testid="wallets-add-btn"
              disabled={!user}
              onClick={() => setAdding(true)}
              type="button"
            >
              <Plus aria-hidden="true" className="h-5 w-5" />
              Tambah
            </button>
          </div>
        </section>

        {user ? (
          <ul
            className="grid grid-cols-1 gap-2.5 md:col-start-2 md:row-span-2 md:row-start-1"
            data-testid="wallets-grid"
          >
            {wallets.map((wallet) => (
              <li key={wallet.id}>
                <Link
                  className="panel hover:bg-raised block"
                  data-testid={`wallet-card-${wallet.id}`}
                  href={`/wallets/${wallet.id}`}
                >
                  <WalletSummary
                    sharing={
                      partnerName &&
                      wallet.isSharedWithPartner &&
                      wallet.type !== "SHARED"
                        ? `Dibagikan ke ${partnerName}`
                        : null
                    }
                    wallet={wallet}
                  />
                </Link>
              </li>
            ))}
            {partnerWallets.map((wallet) => (
              <li
                className="panel"
                data-testid={`wallet-card-${wallet.id}`}
                key={wallet.id}
              >
                <WalletSummary
                  sharing={`Dibagikan oleh ${partnerName}`}
                  wallet={wallet}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="md:col-start-2 md:row-span-2 md:row-start-1">
            <Loading />
          </div>
        )}

        <div className="grid grid-cols-1 gap-5">
          <ul className="panel divide-line divide-y py-1.5">
            <li>
              <MenuLink
                description="Batas belanja per kategori"
                href="/budgets"
                icon={<PiggyBank />}
                testId="wallets-menu-budgets"
                title="Anggaran bulanan"
              />
            </li>
            <li>
              <MenuLink
                description="Tambah, ubah, atau hapus kategori"
                href="/categories"
                icon={<Tag />}
                testId="wallets-menu-categories"
                title="Kategori"
              />
            </li>
            <li>
              <MenuLink
                description="Gaji dan tagihan tercatat sendiri"
                href="/recurring"
                icon={<Repeat />}
                testId="wallets-menu-recurring"
                title="Transaksi rutin"
              />
            </li>
          </ul>
          {archivedWallets.length > 0 ? (
            <Panel testId="wallets-archived" title="Diarsipkan">
              <ul className="divide-line divide-y">
                {archivedWallets.map((wallet) => (
                  <li key={wallet.id}>
                    <Link
                      className="block rounded-lg py-2.5"
                      data-testid={`wallet-card-${wallet.id}`}
                      href={`/wallets/${wallet.id}`}
                    >
                      <WalletSummary sharing={null} wallet={wallet} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>

      <Suspense fallback={null}>
        {adding ? <WalletForm onClose={() => setAdding(false)} /> : null}
      </Suspense>
    </div>
  );
}

function WalletSummary({
  sharing,
  wallet,
}: {
  /** Keterangan berbagi, hanya selama Mode Pasangan menyala. */
  sharing: string | null;
  wallet: WalletItem;
}) {
  return (
    <span className="flex items-center gap-3.5">
      <WalletIcon icon={wallet.icon} size="lg" type={wallet.type} />
      {/* Saldo yang panjang turun ke baris sendiri di layar sempit. */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="min-w-0 flex-[1_1_7rem]">
          <span className="text-cream block font-bold break-words">
            {wallet.name}
          </span>
          <span className="text-muted block text-sm">
            {WALLET_TYPE_META[wallet.type].label}
          </span>
          {sharing ? (
            <span className="text-lavender-soft flex items-center gap-1 text-sm">
              <UserRound aria-hidden="true" className="h-4 w-4 shrink-0" />
              {sharing}
            </span>
          ) : null}
        </span>
        <span
          className="font-display text-cream text-lg font-semibold"
          data-testid={`wallet-balance-${wallet.id}`}
        >
          <Balance value={wallet.balance} />
        </span>
      </span>
    </span>
  );
}

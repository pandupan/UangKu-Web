"use client";

import { Archive, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { lazy, Suspense, useState } from "react";
import { apiFetch, dispatchUangkuRefresh } from "@/components/uangku/api";
import { ConfirmSheet } from "@/components/uangku/confirm-sheet";
import { EmptyState, Loading, Notice } from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import { Balance, PageHeader, Panel } from "@/components/uangku/layout-parts";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { WALLET_TYPE_META } from "@/components/uangku/stickers";
import { TransactionRow } from "@/components/uangku/transaction-row";
import type { TransactionItem, WalletItem } from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { WalletCard } from "@/components/uangku/wallet-card";

const WalletForm = lazy(() =>
  import("@/components/uangku/wallet-form").then((mod) => ({
    default: mod.WalletForm,
  }))
);

/** Dompet milik sendiri yang sudah diarsipkan tidak ada di daftar, jadi datanya diambil dari catatannya. */
function findArchived(
  transactions: readonly TransactionItem[] | undefined,
  id: string,
  userId?: string
) {
  return transactions
    ?.flatMap((tx) => [tx.wallet, tx.targetWallet, tx.settlementWallet])
    .find((wallet) => wallet?.id === id && wallet.userId === userId);
}

export default function WalletDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, wallets } = useUangkuShell();
  const { data, error } = useApi<{ transactions: TransactionItem[] }>(
    `/api/transactions?walletId=${encodeURIComponent(id)}&limit=20`
  );

  const transactions = data?.transactions;
  const active = wallets.find((item) => item.id === id);
  const wallet = active ?? findArchived(transactions, id, user?.id);

  if (!wallet) {
    const isLoaded = user && (transactions || error);
    return isLoaded ? <NotFound /> : <Loading />;
  }

  return (
    <div className="grid grid-cols-1 gap-6" data-testid="wallet-detail-page">
      <PageHeader backHref="/wallets" title={wallet.name} />
      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="grid grid-cols-1 gap-4">
          <WalletCard
            color={wallet.color}
            icon={wallet.icon}
            type={wallet.type}
          >
            <p className="text-soft">{WALLET_TYPE_META[wallet.type].label}</p>
            <p
              className="font-display text-cream text-[clamp(1.125rem,6vw,1.5rem)] font-semibold break-words"
              data-testid={`wallet-balance-${id}`}
            >
              {active ? <Balance value={active.balance} /> : "Diarsipkan"}
            </p>
          </WalletCard>
          {active ? null : <RestoreWallet walletId={id} />}
          {active?.userId === user?.id && active && transactions ? (
            <WalletActions
              hasTransactions={transactions.length > 0}
              wallet={active}
            />
          ) : null}
        </div>

        <Panel
          action={
            transactions?.length ? (
              <Link
                className="text-link"
                data-testid="wallet-all-transactions"
                href={`/transactions?walletId=${id}&month=ALL`}
              >
                Semua
              </Link>
            ) : null
          }
          title="Catatan terakhir"
        >
          <RecentTransactions error={error} transactions={transactions} />
        </Panel>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <>
      <PageHeader backHref="/wallets" title="Dompet" />
      <EmptyState
        action={
          <Link className="btn btn-primary" href="/wallets">
            Lihat semua dompet
          </Link>
        }
        testId="wallet-not-found"
        title="Dompet ini tidak ada"
      >
        Mungkin sudah dihapus.
      </EmptyState>
    </>
  );
}

function RestoreWallet({ walletId }: { walletId: string }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <Notice testId="wallet-archived-notice" tone="info">
        Dompet ini tidak muncul di daftar dan saldonya tidak dihitung.
      </Notice>
      <button
        className="btn btn-primary"
        data-testid="wallet-restore-btn"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await apiFetch(`/api/wallets/${walletId}`, {
              method: "PATCH",
              body: JSON.stringify({ isArchived: false }),
            });
            dispatchUangkuRefresh();
          })
        }
        type="button"
      >
        Pulihkan
      </button>
      {error ? <Notice>{error}</Notice> : null}
    </>
  );
}

function WalletActions({
  hasTransactions,
  wallet,
}: {
  hasTransactions: boolean;
  wallet: WalletItem;
}) {
  const [sheet, setSheet] = useState<"edit" | "remove" | null>(null);
  const RemoveIcon = hasTransactions ? Archive : Trash2;
  return (
    <div className="flex gap-3">
      <button
        className="btn btn-primary flex-1"
        data-testid={`wallet-edit-btn-${wallet.id}`}
        onClick={() => setSheet("edit")}
        type="button"
      >
        <Pencil aria-hidden="true" className="h-4.5 w-4.5" />
        Ubah
      </button>
      <button
        className="btn flex-1"
        data-testid={`wallet-delete-btn-${wallet.id}`}
        onClick={() => setSheet("remove")}
        type="button"
      >
        <RemoveIcon aria-hidden="true" className="h-4.5 w-4.5" />
        {hasTransactions ? "Arsipkan" : "Hapus"}
      </button>
      <Suspense fallback={null}>
        {sheet === "edit" ? (
          <WalletForm onClose={() => setSheet(null)} wallet={wallet} />
        ) : null}
      </Suspense>
      {sheet === "remove" ? (
        <RemoveWallet
          hasTransactions={hasTransactions}
          onClose={() => setSheet(null)}
          wallet={wallet}
        />
      ) : null}
    </div>
  );
}

function RecentTransactions({
  error,
  transactions,
}: {
  error?: Error;
  transactions?: readonly TransactionItem[];
}) {
  if (!transactions) {
    return error ? <Notice>{error.message}</Notice> : <Loading />;
  }
  if (transactions.length === 0) {
    return <p className="text-muted">Belum ada catatan di dompet ini.</p>;
  }
  return (
    <ul>
      {transactions.map((tx) => (
        <TransactionRow key={tx.id} showDate tx={tx} />
      ))}
    </ul>
  );
}

/** Server mengarsipkan dompet yang punya catatan, dan menghapus yang belum punya. */
function RemoveWallet({
  hasTransactions,
  onClose,
  wallet,
}: {
  hasTransactions: boolean;
  onClose: () => void;
  wallet: WalletItem;
}) {
  const router = useRouter();
  return (
    <ConfirmSheet
      confirmLabel={hasTransactions ? "Arsipkan" : "Hapus dompet"}
      confirmTestId="wallet-remove-confirm"
      onClose={onClose}
      onConfirm={async () => {
        const { deleted } = await apiFetch<{ deleted: boolean }>(
          `/api/wallets/${wallet.id}`,
          { method: "DELETE" }
        );
        if (deleted) {
          router.replace("/wallets");
        }
        dispatchUangkuRefresh();
      }}
      testId="wallet-remove-sheet"
      title={`${hasTransactions ? "Arsipkan" : "Hapus"} ${wallet.name}?`}
    >
      <p>
        {hasTransactions
          ? "Dompet ini tidak muncul lagi di daftar dan saldonya tidak dihitung. Catatannya tetap ada."
          : "Belum ada catatan di dompet ini, jadi akan dihapus selamanya."}
      </p>
      <p>Transaksi rutin yang memakainya akan berhenti.</p>
    </ConfirmSheet>
  );
}

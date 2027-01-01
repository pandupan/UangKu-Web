"use client";

import { Download, Search, SlidersHorizontal, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useUangkuRefresh } from "@/components/uangku/api";
import {
  ChipGroup,
  EmptyState,
  Loading,
  Notice,
} from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import {
  DEBT_STATUS_LABEL,
  FilterSheet,
  getCategoryLabel,
} from "@/components/uangku/filter-sheet";
import {
  CountBadge,
  PageHeader,
  Panel,
} from "@/components/uangku/layout-parts";
import { MonthPicker } from "@/components/uangku/month-picker";
import { useUangkuShell } from "@/components/uangku/shell-context";
import type {
  FilterChanges,
  TransactionFilters,
} from "@/components/uangku/transaction-filters";
import {
  applyFilters,
  getMonthToReveal,
  parseFilters,
  SHEET_FILTERS,
  toApiQuery,
} from "@/components/uangku/transaction-filters";
import { TransactionsByDay } from "@/components/uangku/transaction-row";
import type { FriendsResponse } from "@/components/uangku/types";
import type { TransactionTotals } from "@/components/uangku/use-transaction-pages";
import { useTransactionPages } from "@/components/uangku/use-transaction-pages";
import { formatIDR } from "@/lib/accounting";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

const SEARCH_DELAY_MS = 300;

/** "UNPAID" bukan jenis catatan, tetapi paling sering dicari bersama jenis. */
const TYPE_CHIPS = [
  { label: "Semua", value: "ALL" },
  { label: "Keluar", value: "EXPENSE" },
  { label: "Masuk", value: "INCOME" },
  { label: "Belum lunas", value: "UNPAID" },
  { label: "Transfer", value: "TRANSFER" },
  { label: "Piutang", value: "RECEIVABLE" },
  { label: "Hutang", value: "DEBT" },
].map((chip) => ({ ...chip, testId: `filter-pill-${chip.value}` }));

function getActiveChip({ debtStatus, type }: TransactionFilters): string {
  return type || (debtStatus === "UNPAID" ? "UNPAID" : "ALL");
}

function TransactionsContent() {
  const { openTransactionModal } = useUangkuShell();
  const query = useSearchParams().toString();
  const filters = parseFilters(new URLSearchParams(query));
  const [openSheet, setOpenSheet] = useState<"export" | "filter" | null>(null);

  const pages = useTransactionPages(toApiQuery(filters));
  const activeChip = getActiveChip(filters);
  // "Belum lunas" sudah terlihat menyala di deretan jenis.
  const activeNames = SHEET_FILTERS.filter(
    (name) =>
      filters[name] && !(name === "debtStatus" && activeChip === "UNPAID")
  );

  function setFilters(changes: FilterChanges) {
    const next = applyFilters(query, changes);
    if (next === query) {
      return;
    }
    // Melanjutkan ketikan di kolom cari tidak perlu jejak baru di tombol kembali.
    const isTyping = Boolean(changes.q && filters.q);
    window.history[isTyping ? "replaceState" : "pushState"](
      null,
      "",
      next ? `?${next}` : window.location.pathname
    );
  }

  useUangkuRefresh((detail) => {
    const month = getMonthToReveal(filters.month, detail?.savedDates);
    if (month) {
      setFilters({ month });
    }
  });

  return (
    <div className="grid grid-cols-1 gap-4" data-testid="transactions-page">
      <PageHeader
        actions={
          <div className="flex gap-2">
            <MonthPicker
              allowAll
              month={filters.month}
              onChange={(month) => setFilters({ month })}
            />
            <button
              aria-label="Unduh catatan"
              className="icon-btn"
              data-testid="open-export-btn"
              onClick={() => setOpenSheet("export")}
              type="button"
            >
              <Download aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        }
        title="Transaksi"
      />

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,1fr)_300px] md:gap-x-8">
        <div className="grid min-w-0 grid-cols-1 gap-3">
          <div className="flex gap-2">
            <SearchField
              onSearch={(q) => setFilters({ q })}
              value={filters.q}
            />
            <button
              aria-haspopup="dialog"
              className="btn"
              data-testid="open-filter-btn"
              onClick={() => setOpenSheet("filter")}
              type="button"
            >
              <SlidersHorizontal
                aria-hidden="true"
                className="h-4.5 w-4.5 max-[359px]:hidden"
              />
              Saring
              {activeNames.length > 0 ? (
                <CountBadge count={activeNames.length} label="saringan aktif" />
              ) : null}
            </button>
          </div>
          <div className="-mx-5 overflow-x-auto px-5 py-1 *:w-max *:flex-nowrap md:mx-0 md:px-0 md:*:w-auto md:*:flex-wrap">
            <ChipGroup
              label="Jenis catatan"
              onChange={(chip) =>
                setFilters({
                  debtStatus: chip === "UNPAID" ? chip : "",
                  type: chip === "UNPAID" || chip === "ALL" ? "" : chip,
                })
              }
              options={TYPE_CHIPS}
              value={activeChip}
            />
          </div>
          {activeNames.length > 0 ? (
            <ActiveFilters
              filters={filters}
              names={activeNames}
              onChange={setFilters}
            />
          ) : null}
        </div>

        {pages.totals?.count ? <Totals totals={pages.totals} /> : null}

        <div
          aria-busy={pages.isLoading}
          className={`min-w-0 md:col-start-1 ${pages.isLoading && pages.transactions ? "opacity-50" : ""}`}
        >
          <TransactionList
            empty={
              <Panel className="border-line/50 border">
                <EmptyState
                  action={
                    <>
                      {query ? (
                        <button
                          className="btn"
                          data-testid="tx-reset-filters-btn"
                          onClick={() =>
                            window.history.pushState(
                              null,
                              "",
                              window.location.pathname
                            )
                          }
                          type="button"
                        >
                          Hapus semua saringan
                        </button>
                      ) : null}
                      <button
                        className="btn btn-primary"
                        onClick={() => openTransactionModal()}
                        type="button"
                      >
                        Catat
                      </button>
                    </>
                  }
                  testId="transactions-empty"
                  title={query ? "Tidak ada yang cocok" : "Belum ada catatan"}
                >
                  {query
                    ? "Coba kata lain, bulan lain, atau hapus saringannya."
                    : "Catatan bulan ini akan muncul di sini."}
                </EmptyState>
              </Panel>
            }
            pages={pages}
          />
        </div>
      </div>

      {openSheet === "filter" ? (
        <FilterSheet
          filters={filters}
          onApply={(changes) => {
            setOpenSheet(null);
            setFilters(changes);
          }}
          onClose={() => setOpenSheet(null)}
        />
      ) : null}
      <Suspense fallback={null}>
        {openSheet === "export" ? (
          <ExportModal
            defaultMonth={filters.month}
            onClose={() => setOpenSheet(null)}
            open
          />
        ) : null}
      </Suspense>
    </div>
  );
}

function SearchField({
  onSearch,
  value,
}: {
  onSearch: (text: string) => void;
  value: string;
}) {
  const [text, setText] = useState(value);
  const applied = useRef(value);
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;

  // Tombol kembali dan "Hapus saringan" mengubah URL tanpa lewat kolom ini.
  useEffect(() => {
    if (value !== applied.current) {
      applied.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    const next = text.trim();
    if (next === applied.current) {
      return;
    }
    const timer = setTimeout(() => {
      applied.current = next;
      onSearchRef.current(next);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <div className="relative min-w-0 flex-1">
      <Search
        aria-hidden="true"
        className="text-muted pointer-events-none absolute top-3.5 left-4 h-5 w-5"
      />
      <input
        aria-label="Cari catatan"
        autoComplete="off"
        className="field pl-11"
        data-testid="transactions-search-input"
        enterKeyHint="search"
        onChange={(event) => setText(event.target.value)}
        placeholder="Cari catatan"
        type="search"
        value={text}
      />
    </div>
  );
}

/** Saringan yang sedang berlaku, masing-masing bisa dilepas satu per satu. */
function ActiveFilters({
  filters,
  names,
  onChange,
}: {
  filters: TransactionFilters;
  names: readonly (typeof SHEET_FILTERS)[number][];
  onChange: (changes: FilterChanges) => void;
}) {
  const { categories, wallets } = useUangkuShell();
  const { data } = useApi<FriendsResponse>(
    filters.friendId ? "/api/friends" : null
  );
  const category = categories.find((item) => item.id === filters.categoryId);
  const labels = {
    categoryId: category ? getCategoryLabel(category, categories) : "Kategori",
    couple: "Berdua",
    debtStatus: filters.debtStatus && DEBT_STATUS_LABEL[filters.debtStatus],
    friendId:
      data?.friends.find(({ user }) => user.id === filters.friendId)?.user
        .name ?? "Teman",
    walletId:
      wallets.find((item) => item.id === filters.walletId)?.name ?? "Dompet",
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {names.map((name) => (
        <button
          aria-label={`Lepas saringan ${labels[name]}`}
          className="chip max-w-full"
          data-testid={`active-filter-${name}`}
          key={name}
          onClick={() => onChange({ [name]: "" })}
          type="button"
        >
          <span className="truncate leading-normal">{labels[name]}</span>
          <X aria-hidden="true" className="h-4 w-4 shrink-0" />
        </button>
      ))}
      <button
        className="text-link px-2"
        data-testid="clear-filters-btn"
        onClick={() =>
          onChange(Object.fromEntries(names.map((name) => [name, ""])))
        }
        type="button"
      >
        Hapus saringan
      </button>
    </div>
  );
}

function Totals({ totals }: { totals: TransactionTotals }) {
  const rows = [
    { color: "text-mint", label: "Masuk", sign: "+", value: totals.income },
    { color: "text-cream", label: "Keluar", sign: "-", value: totals.expense },
  ].filter((row) => row.value > 0);

  return (
    <Panel
      className="border-line/50 border md:sticky md:top-6 md:row-span-2"
      testId="transactions-totals"
    >
      {rows.length > 0 ? (
        <dl className="mb-2 grid grid-cols-2 gap-x-4 gap-y-2 md:grid-cols-1">
          {rows.map((row) => (
            <div
              className="min-w-0 md:flex md:items-baseline md:justify-between md:gap-4"
              key={row.label}
            >
              <dt className="text-soft shrink-0">{row.label}</dt>
              <dd
                className={`font-bold wrap-anywhere tabular-nums ${row.color}`}
              >
                {row.sign}
                {formatIDR(row.value)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p className="text-soft text-sm tabular-nums">
        {totals.count.toLocaleString("id-ID")} catatan
      </p>
    </Panel>
  );
}

function TransactionList({
  empty,
  pages,
}: {
  empty: React.ReactNode;
  pages: ReturnType<typeof useTransactionPages>;
}) {
  const { error, hasMore, isLoadingMore, loadMore, retry, transactions } =
    pages;
  const moreRef = useRef<HTMLButtonElement>(null);
  const loadMoreRef = useRef(loadMore);
  loadMoreRef.current = loadMore;

  // Halaman berikutnya dimuat sebelum pengguna sampai di ujung daftar.
  const canAutoLoad = hasMore && !isLoadingMore && !error;
  useEffect(() => {
    const button = moreRef.current;
    if (!(canAutoLoad && button)) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadMoreRef.current();
        }
      },
      { rootMargin: "600px" }
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, [canAutoLoad]);

  return (
    <div className="grid grid-cols-1 gap-4">
      {error ? (
        <Notice
          action={
            <button className="btn" onClick={retry} type="button">
              Coba lagi
            </button>
          }
        >
          {error.message}
        </Notice>
      ) : null}
      {transactions === undefined && !error ? <Loading height={360} /> : null}
      {transactions?.length === 0 ? empty : null}
      {transactions?.length ? (
        <TransactionsByDay
          testId="transactions-list"
          transactions={transactions}
        />
      ) : null}
      {hasMore ? (
        <button
          className="btn justify-self-center"
          data-testid="load-more-btn"
          disabled={isLoadingMore}
          onClick={loadMore}
          ref={moreRef}
          type="button"
        >
          {isLoadingMore ? "Memuat" : "Tampilkan lebih banyak"}
        </button>
      ) : null}
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<Loading height={480} />}>
      <TransactionsContent />
    </Suspense>
  );
}

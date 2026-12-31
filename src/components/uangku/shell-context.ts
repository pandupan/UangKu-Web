"use client";

import { createContext, useContext } from "react";
import type { SettleModalMode } from "./settle-modal";
import type { TransactionModalDefaults } from "./transaction-modal";
import type {
  CategoryItem,
  PartnerWalletBrief,
  ShowUndoToastPayload,
  TransactionItem,
  UserSummary,
  WalletItem,
} from "./types";

export interface ActiveCoupleContextInfo {
  id: string;
  name: string;
  partnerId: string | null;
  partnerName: string | null;
  partnerWallets: PartnerWalletBrief[];
  pendingCount: number;
}

export interface UangkuShellContextValue {
  /** Ruang Pasangan yang aktif, terlepas dari Mode Pasangan ditampilkan atau tidak. */
  activeCoupleSpace: ActiveCoupleContextInfo | null;
  balanceHidden: boolean;
  categories: CategoryItem[];
  /** Fitur pasangan ditampilkan atau disembunyikan. Diatur dari Profil. */
  coupleMode: boolean;
  openReceiptModal: () => void;
  openSettle: (tx: TransactionItem, mode: SettleModalMode) => void;
  openTransactionDetail: (tx: TransactionItem) => void;
  openTransactionModal: (
    defaults?: TransactionModalDefaults | null,
    editing?: TransactionItem | null
  ) => void;
  openVoiceModal: () => void;
  pendingFriendRequestsCount: number;
  refreshShellMeta: () => Promise<void>;
  setBalanceHidden: (hidden: boolean) => void;
  setCoupleMode: (enabled: boolean) => void;
  showUndoToast: (payload: ShowUndoToastPayload) => void;
  user: UserSummary | null;
  wallets: WalletItem[];
}

export const UangkuShellContext = createContext<UangkuShellContextValue | null>(
  null
);

export function useUangkuShell(): UangkuShellContextValue {
  const ctx = useContext(UangkuShellContext);
  if (!ctx) {
    throw new Error("useUangkuShell harus dipakai di dalam AppShell.");
  }
  return ctx;
}

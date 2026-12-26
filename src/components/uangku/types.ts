import type {
  BudgetStatusLevel,
  CoupleNetDebt,
  CoupleSpaceStatusValue,
  DebtStatusValue,
  PersonalCashflowSummary,
  SplitModeValue,
  TransactionTypeValue,
  WalletTypeValue,
} from "@/lib/accounting";

export interface UserSummary {
  email: string;
  id: string;
  image: string | null;
  name: string;
}

export interface WalletItem {
  balance: number;
  color: string;
  coupleSpaceId: string | null;
  createdAt?: string;
  icon: string;
  id: string;
  isArchived: boolean;
  isSharedWithPartner: boolean;
  name: string;
  type: WalletTypeValue;
  user?: { id: string; name: string; image: string | null } | null;
  userId: string;
}

export interface CategoryItem {
  color: string;
  icon: string;
  id: string;
  isDefault: boolean;
  kind: "EXPENSE" | "INCOME";
  name: string;
  userId: string;
}

export interface BudgetItem {
  category: CategoryItem;
  categoryId: string;
  id: string;
  limitAmount: number;
  month: string;
  percentage: number;
  remainingAmount: number;
  spentAmount: number;
  status: BudgetStatusLevel;
}

export interface TransactionItem {
  amount: number;
  category?: CategoryItem | null;
  categoryId: string | null;
  counterpartyName: string | null;
  counterpartyUser?: { id: string; name: string; image: string | null } | null;
  counterpartyUserId: string | null;
  coupleSpaceId: string | null;
  createdAt?: string;
  date: string;
  debtStatus: DebtStatusValue | null;
  description: string;
  id: string;
  isCoupleShared: boolean;
  linkedTransactionId: string | null;
  partnerShareAmount: number | null;
  payerShareAmount: number | null;
  receiptKey: string | null;
  settledAt: string | null;
  settlementProofKey: string | null;
  settlementWallet?: WalletItem | null;
  settlementWalletId: string | null;
  splitMode: SplitModeValue | null;
  targetWallet?: WalletItem | null;
  targetWalletId: string | null;
  type: TransactionTypeValue;
  user?: { id: string; name: string; image: string | null } | null;
  userId: string;
  wallet?: WalletItem | null;
  walletId: string | null;
}

export interface SpendingByCategoryItem {
  amount: number;
  categoryId: string | null;
  color: string;
  name: string;
}

export interface DailyTrendItem {
  date: string;
  expense: number;
  income: number;
}

export interface DashboardCoupleSummary {
  hasActiveSpace: boolean;
  inviteCode?: string;
  memberCount?: number;
  netDebtText?: string;
  partnerName?: string | null;
  pendingConfirmationsCount: number;
  spaceId?: string;
  spaceName?: string;
  totalSharedBalance: number;
  totalSharedExpense: number;
}

export interface DashboardResponse {
  budgets: BudgetItem[];
  cashflow: PersonalCashflowSummary;
  categories: CategoryItem[];
  couple: DashboardCoupleSummary;
  dailyTrend: DailyTrendItem[];
  month: string;
  recentTransactions: TransactionItem[];
  spendingByCategory: SpendingByCategoryItem[];
  totalPersonalBalance: number;
  user: UserSummary;
  wallets: WalletItem[];
}

export interface CoupleMemberItem {
  coupleSpaceId: string;
  id: string;
  joinedAt: string;
  role: "OWNER" | "PARTNER";
  user: UserSummary;
  userId: string;
}

export interface CoupleSpaceSummary {
  effectiveShareByMember: Record<string, number>;
  netDebt: CoupleNetDebt;
  paidByMember: Record<string, number>;
  pendingConfirmationCount: number;
  totalSharedBalance: number;
  totalSharedExpense: number;
  totalSharedIncome: number;
}

export interface CoupleSpaceDetail {
  archivedAt: string | null;
  createdAt?: string;
  id: string;
  inviteCode: string;
  members: CoupleMemberItem[];
  name: string;
  pendingConfirmations: TransactionItem[];
  status: CoupleSpaceStatusValue;
  summary: CoupleSpaceSummary;
  transactions: TransactionItem[];
  unsettledObligations: TransactionItem[];
  wallets: WalletItem[];
}

export interface CoupleResponse {
  activeSpace: CoupleSpaceDetail | null;
  archivedSpaces: CoupleSpaceDetail[];
}

export interface VoiceDraftItem {
  amount: number;
  categoryId: string | null;
  categoryName: string | null;
  confidence: number;
  counterpartyName: string | null;
  date: string;
  description: string;
  isCoupleShared: boolean;
  partnerShareAmount: number | null;
  payerShareAmount: number | null;
  reasoning: string;
  splitMode: SplitModeValue;
  targetWalletId: string | null;
  tempId: string;
  type: TransactionTypeValue;
  walletId: string | null;
  walletName: string | null;
}

export interface VoiceTranscribeResponse {
  latencyMs: number;
  model: string;
  provider: string;
  transcript: string;
}

export interface VoiceCategorizeResponse {
  drafts: VoiceDraftItem[];
  latencyMs: number;
  model: string;
  summary: string;
  transcript: string;
}

export interface FileUploadResponse {
  backend?: string;
  contentType?: string;
  key: string;
  size?: number;
  url: string;
}

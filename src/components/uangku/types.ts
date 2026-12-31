import type {
  SplitModeValue as AccountingSplitModeValue,
  WalletTypeValue as AccountingWalletTypeValue,
  BudgetStatusLevel,
  CoupleNetDebt,
  CoupleSpaceStatusValue,
  DebtStatusValue,
  PersonalCashflowSummary,
  TransactionTypeValue,
} from "@/lib/accounting";

export type WalletTypeValue = AccountingWalletTypeValue | "INVESTMENT";
export type SplitModeValue = AccountingSplitModeValue | "EACH_PAYS";
export type RecurringFrequency = "DAILY" | "WEEKLY" | "MONTHLY";
export type RecurringTransactionType = Exclude<
  TransactionTypeValue,
  "DEBT" | "RECEIVABLE"
>;

export interface UserSummary {
  email: string;
  emailMonthlyRecap?: boolean;
  emailVerified?: boolean;
  emailWeeklyRecap?: boolean;
  friendCode?: string | null;
  id: string;
  image: string | null;
  name: string;
}

export interface ProfileResponse {
  friendCode?: string | null;
  linkedProviders?: string[];
  user: UserSummary;
}

export interface FriendUserSummary {
  friendCode: string | null;
  id: string;
  image: string | null;
  name: string;
}

export type FriendRelationStatus =
  "SELF" | "NONE" | "PENDING_OUT" | "PENDING_IN" | "ACCEPTED";

export interface FriendItem {
  acceptedAt: string;
  debtTotal: number;
  friendshipId: string;
  netBalance: number;
  receivableTotal: number;
  user: FriendUserSummary;
}

export interface FriendRequestItem {
  createdAt: string;
  friendshipId: string;
  user: FriendUserSummary;
}

export interface FriendsResponse {
  friends: FriendItem[];
  incomingRequests: FriendRequestItem[];
  myFriendCode: string;
  myInvitePath: string;
  outgoingRequests: FriendRequestItem[];
  pendingConfirmations?: TransactionItem[];
  unsettledDebts?: TransactionItem[];
}

export interface FriendLookupResponse {
  candidate: FriendUserSummary;
  relation: FriendRelationStatus;
}

export interface FriendRequestSubmitResponse {
  autoAccepted?: boolean;
  friendship: {
    friendUserId: string;
    id: string;
    status: "PENDING" | "ACCEPTED";
    userId: string;
  };
  status: "PENDING" | "ACCEPTED";
}

export interface RecapTopCategory {
  amount: number;
  name: string;
}

export interface RecapResponse {
  error?: string;
  preview?: {
    netCashflow: number;
    periodLabel: string;
    topCategories: RecapTopCategory[];
    totalExpense: number;
    totalIncome: number;
  };
  provider?: string;
  sent: boolean;
}

export interface PartnerWalletBrief {
  icon: string;
  id: string;
  isSharedWithPartner: boolean;
  name: string;
  type: string;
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
  partnerWallet?: PartnerWalletBrief | WalletItem | null;
  partnerWalletId?: string | null;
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

export interface CreateTransactionInput {
  amount: number;
  categoryId?: string | null;
  counterpartyName?: string | null;
  counterpartyUserId?: string | null;
  coupleSpaceId?: string | null;
  date: string;
  description: string;
  isCoupleShared?: boolean;
  partnerShareAmount?: number | null;
  partnerWalletId?: string | null;
  payerShareAmount?: number | null;
  receiptKey?: string | null;
  splitMode?: SplitModeValue;
  targetWalletId?: string | null;
  type: TransactionTypeValue;
  walletId?: string | null;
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
  hasAnySpace?: boolean;
  inviteCode?: string;
  memberCount?: number;
  netDebtText?: string;
  partnerId?: string | null;
  partnerName?: string | null;
  partnerWallets?: PartnerWalletBrief[];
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
  friendCount?: number;
  month: string;
  pendingFriendRequestsCount?: number;
  recentTransactions: TransactionItem[];
  spendingByCategory: SpendingByCategoryItem[];
  totalPersonalBalance: number;
  /** Hutang dan piutang yang belum lunas, terbaru dulu (paling banyak 20). */
  unsettledTransactions: TransactionItem[];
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
  inviteUrl?: string;
  members: CoupleMemberItem[];
  name: string;
  partnerWallets?: PartnerWalletBrief[];
  pendingConfirmations: TransactionItem[];
  status: CoupleSpaceStatusValue;
  summary: CoupleSpaceSummary;
  transactions: TransactionItem[];
  unsettledObligations: TransactionItem[];
  wallets: WalletItem[];
}

export interface CoupleResponse {
  activeSpace: CoupleSpaceDetail | null;
}

export type VoiceWalletDraftType = "CASH" | "BANK" | "EWALLET" | "INVESTMENT";

export interface VoiceWalletDraftItem {
  balance: number;
  color: string;
  icon: string;
  name: string;
  reasoning?: string;
  tempId: string;
  type: VoiceWalletDraftType;
}

export interface VoiceCategoryDraftItem {
  color: string;
  icon: string;
  kind: "EXPENSE" | "INCOME";
  name: string;
  reasoning?: string;
  tempId: string;
}

export interface VoiceFriendCandidate {
  friendCode: string | null;
  id: string;
  name: string;
}

export interface VoiceDraftItem {
  amount: number;
  categoryId: string | null;
  categoryName: string | null;
  confidence?: number;
  counterpartyFriendCode?: string | null;
  counterpartyFriendName?: string | null;
  counterpartyName: string | null;
  counterpartyUserId?: string | null;
  date: string;
  description: string;
  friendCandidates?: VoiceFriendCandidate[];
  isCoupleShared: boolean;
  newCategoryTempId?: string | null;
  newTargetWalletTempId?: string | null;
  newWalletTempId?: string | null;
  partnerShareAmount: number | null;
  partnerWalletId?: string | null;
  payerShareAmount: number | null;
  reasoning?: string;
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

export type VoiceSettlementAction =
  "MARK_PAID" | "SETTLE_EXTERNAL" | "CONFIRM" | "WAIT_DEBTOR" | "UNMATCHED";

export interface VoiceSettlementDraftItem {
  action: VoiceSettlementAction;
  amount: number;
  counterpartyName: string | null;
  counterpartyUserId: string | null;
  direction: "PAY_DEBT" | "RECEIVE_REPAYMENT";
  isPaired: boolean;
  matchedAmount: number | null;
  matchedDescription: string | null;
  reasoning?: string;
  tempId: string;
  transactionId: string | null;
  walletId: string | null;
  walletName: string | null;
}

export interface VoiceCategorizeResponse {
  categoryDrafts?: VoiceCategoryDraftItem[];
  drafts: VoiceDraftItem[];
  isOutOfContext?: boolean;
  latencyMs: number;
  model: string;
  settlementDrafts?: VoiceSettlementDraftItem[];
  summary: string;
  transcript: string;
  walletDrafts?: VoiceWalletDraftItem[];
}

export interface FileUploadResponse {
  backend?: string;
  contentType?: string;
  key: string;
  size?: number;
  url: string;
}

export interface RecurringTransactionItem {
  amount: number;
  category?: CategoryItem | null;
  categoryId: string | null;
  createdAt?: string;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  description: string;
  frequency: RecurringFrequency;
  id: string;
  isActive: boolean;
  lastRunDate: string | null;
  nextRunDate: string;
  targetWallet?: WalletItem | null;
  targetWalletId: string | null;
  type: RecurringTransactionType;
  updatedAt?: string;
  userId: string;
  wallet?: WalletItem | null;
  walletId: string | null;
}

export interface TransactionUndoSnapshot {
  amount: number;
  categoryId: string | null;
  counterpartyName: string | null;
  counterpartyUserId: string | null;
  coupleSpaceId: string | null;
  date: string;
  debtStatus: DebtStatusValue | null;
  description: string;
  id: string;
  isCoupleShared: boolean;
  linkedTransactionId: string | null;
  partnerShareAmount: number | null;
  partnerWalletId: string | null;
  payerShareAmount: number | null;
  receiptKey: string | null;
  settledAt: string | null;
  settlementProofKey: string | null;
  settlementWalletId: string | null;
  splitMode: SplitModeValue | null;
  targetWalletId: string | null;
  type: TransactionTypeValue;
  userId: string;
  walletId: string | null;
}

export interface ShowUndoToastPayload {
  message: string;
  onRestored?: () => void;
  snapshot: TransactionUndoSnapshot[];
}

export interface UndoToastState extends ShowUndoToastPayload {
  durationMs?: number;
  id: string;
}

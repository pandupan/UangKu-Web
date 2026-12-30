import type { SplitModeValue, TransactionTypeValue } from "../accounting";

export interface VoiceWalletContext {
  coupleSpaceId?: string | null;
  id: string;
  isSharedWithPartner?: boolean;
  name: string;
  type: "CASH" | "BANK" | "EWALLET" | "INVESTMENT" | "SHARED";
}

export interface VoiceCategoryContext {
  id: string;
  kind: "EXPENSE" | "INCOME";
  name: string;
}

export interface VoicePartnerContext {
  coupleSpaceId: string;
  defaultPartnerWalletId?: string | null;
  defaultPartnerWalletName?: string | null;
  partnerName: string | null;
  partnerUserId: string | null;
  partnerWallets?: readonly VoiceWalletContext[];
  spaceName?: string | null;
}

export interface VoiceFriendContext {
  friendCode: string | null;
  id: string;
  name: string;
}

export interface VoiceOpenDebtContext {
  amount: number;
  counterpartyName: string | null;
  counterpartyUserId: string | null;
  date: string;
  debtStatus: "UNPAID" | "PENDING_CONFIRMATION";
  description: string;
  id: string;
  isPaired: boolean;
  type: "DEBT" | "RECEIVABLE";
}

export type VoiceSettlementAction =
  "MARK_PAID" | "SETTLE_EXTERNAL" | "CONFIRM" | "WAIT_DEBTOR" | "UNMATCHED";

export interface RawVoiceSettlementDraft {
  action?: string | null;
  amount?: number | string | null;
  counterpartyName?: string | null;
  direction?: string | null;
  reasoning?: string | null;
  tempId?: string | null;
  transactionId?: string | null;
  walletId?: string | null;
  walletName?: string | null;
}

export interface VoiceSettlementDraft {
  action: VoiceSettlementAction;
  amount: number;
  counterpartyName: string | null;
  counterpartyUserId: string | null;
  direction: "PAY_DEBT" | "RECEIVE_REPAYMENT";
  isPaired: boolean;
  matchedAmount: number | null;
  matchedDescription: string | null;
  reasoning: string;
  tempId: string;
  transactionId: string | null;
  walletId: string | null;
  walletName: string | null;
}

export interface VoiceCategorizationContext {
  categories: readonly VoiceCategoryContext[];
  clientDate?: string;
  friends?: readonly VoiceFriendContext[];
  openDebts?: readonly VoiceOpenDebtContext[];
  partner?: VoicePartnerContext | null;
  wallets: readonly VoiceWalletContext[];
}

export type VoiceWalletDraftType = "CASH" | "BANK" | "EWALLET" | "INVESTMENT";

export interface VoiceWalletDraft {
  balance: number;
  color: string;
  icon: string;
  name: string;
  reasoning: string;
  tempId: string;
  type: VoiceWalletDraftType;
}

export interface VoiceCategoryDraft {
  color: string;
  icon: string;
  kind: "EXPENSE" | "INCOME";
  name: string;
  reasoning: string;
  tempId: string;
}

export interface VoiceDraftTransaction {
  amount: number;
  categoryId: string | null;
  categoryName: string | null;
  confidence: number;
  counterpartyFriendCode?: string | null;
  counterpartyFriendName?: string | null;
  counterpartyName: string | null;
  counterpartyUserId?: string | null;
  date: string;
  description: string;
  friendCandidates?: VoiceFriendContext[];
  isCoupleShared: boolean;
  newCategoryTempId?: string | null;
  newTargetWalletTempId?: string | null;
  newWalletTempId?: string | null;
  partnerShareAmount: number | null;
  partnerWalletId: string | null;
  partnerWalletName: string | null;
  payerShareAmount: number | null;
  reasoning: string;
  splitMode: SplitModeValue;
  targetWalletId: string | null;
  tempId: string;
  type: TransactionTypeValue;
  walletId: string | null;
  walletName: string | null;
}

export interface VoiceCategorizeResult {
  categoryDrafts?: VoiceCategoryDraft[];
  drafts: VoiceDraftTransaction[];
  isOutOfContext?: boolean;
  latencyMs: number;
  model: string;
  settlementDrafts?: VoiceSettlementDraft[];
  summary: string;
  transcript: string;
  walletDrafts?: VoiceWalletDraft[];
}

export interface VoiceTranscribeResult {
  latencyMs: number;
  model: string;
  provider: "cloudflare-whisper";
  transcript: string;
}

export interface RawVoiceWalletDraft {
  balance?: number | string | null;
  color?: string | null;
  icon?: string | null;
  name?: string | null;
  reasoning?: string | null;
  tempId?: string | null;
  type?: string | null;
}

export interface RawVoiceCategoryDraft {
  color?: string | null;
  icon?: string | null;
  kind?: string | null;
  name?: string | null;
  reasoning?: string | null;
  tempId?: string | null;
}

export interface RawVoiceDraft {
  amount?: number | string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  confidence?: number | null;
  counterpartyName?: string | null;
  date?: string | null;
  description?: string | null;
  isCoupleShared?: boolean | null;
  newCategoryTempId?: string | null;
  newTargetWalletTempId?: string | null;
  newWalletTempId?: string | null;
  partnerShareAmount?: number | string | null;
  partnerWalletId?: string | null;
  partnerWalletName?: string | null;
  payerShareAmount?: number | string | null;
  reasoning?: string | null;
  splitMode?: string | null;
  targetWalletId?: string | null;
  targetWalletName?: string | null;
  tempId?: string | null;
  type?: string | null;
  walletId?: string | null;
  walletName?: string | null;
}

export interface WhisperAiBinding {
  run: {
    (
      model: "@cf/openai/whisper-large-v3-turbo",
      inputs: {
        audio: string;
        initial_prompt?: string;
        language?: string;
        task?: string;
      }
    ): Promise<{ text?: string }>;
    (
      model: "@cf/openai/whisper",
      inputs: { audio: number[] }
    ): Promise<{ text?: string }>;
  };
}

export type VoiceErrorCode =
  | "AUDIO_TOO_LARGE"
  | "EMPTY_AUDIO"
  | "EMPTY_RECEIPT_IMAGE"
  | "EMPTY_TRANSCRIPT"
  | "EMPTY_TRANSCRIPT_INPUT"
  | "RECEIPT_IMAGE_TOO_LARGE"
  | "RECEIPT_SCAN_UNAVAILABLE"
  | "STT_UNAVAILABLE"
  | "TRANSCRIPT_TOO_LONG"
  | "UNSUPPORTED_AUDIO_FORMAT"
  | "UNSUPPORTED_RECEIPT_FORMAT"
  | "VOICE_VALIDATION_ERROR";

/**
 * Typed pipeline error (single class per Biome noExcessiveClassesPerFile).
 */
export class VoicePipelineError extends Error {
  readonly code: VoiceErrorCode;
  readonly status: number;

  constructor(
    message: string,
    options: { cause?: unknown; code: VoiceErrorCode; status: number }
  ) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = "VoicePipelineError";
    this.code = options.code;
    this.status = options.status;
  }
}

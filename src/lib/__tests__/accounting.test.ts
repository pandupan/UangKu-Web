import { describe, expect, test } from "bun:test";
import type { TransactionAccountingInput, WalletSnapshot } from "../accounting";
import {
  applyWalletDeltas,
  calculateBudgetProgress,
  calculateCoupleDashboardSummary,
  calculateCreationDeltas,
  calculateFullReversalDeltas,
  calculateOneWaySettlementDeltas,
  calculatePartnerSettlementConfirmDeltas,
  calculatePatunganSplit,
  calculatePersonalCashflow,
  formatIDR,
  formatIDRCompact,
  generateInviteCode,
  validatePartnerSettlementReject,
  validatePartnerSettlementRequest,
} from "../accounting";

const INVITE_CODE_REGEX = /^[A-HJ-NP-Z2-9]{8}$/u;

describe("IDR Formatting", () => {
  test("formats zero, positive, and negative integer IDR cleanly", () => {
    expect(formatIDR(0)).toBe("Rp 0");
    expect(formatIDR(25_000)).toBe("Rp 25.000");
    expect(formatIDR(1_900_000)).toBe("Rp 1.900.000");
    expect(formatIDR(-50_000)).toBe("-Rp 50.000");
  });

  test("formats compact IDR amounts", () => {
    expect(formatIDRCompact(500)).toBe("Rp 500");
    expect(formatIDRCompact(50_000)).toBe("Rp 50 rb");
    expect(formatIDRCompact(1_500_000)).toBe("Rp 1,5 jt");
    expect(formatIDRCompact(2_000_000)).toBe("Rp 2 jt");
    expect(formatIDRCompact(-1_200_000_000)).toBe("-Rp 1,2 M");
  });
});

describe("Multi-Wallet, Income, Expense, and Transfer Invariants", () => {
  test("INCOME credits wallet and EXPENSE deducts wallet", () => {
    let balances: Record<string, number> = {
      w_tunai: 100_000,
      w_gopay: 50_000,
    };

    const incomeDeltas = calculateCreationDeltas({
      userId: "user_a",
      walletId: "w_tunai",
      type: "INCOME",
      amount: 500_000,
    });
    balances = applyWalletDeltas(balances, incomeDeltas);
    expect(balances.w_tunai).toBe(600_000);

    const expenseDeltas = calculateCreationDeltas({
      userId: "user_a",
      walletId: "w_gopay",
      type: "EXPENSE",
      amount: 25_000,
    });
    balances = applyWalletDeltas(balances, expenseDeltas);
    expect(balances.w_gopay).toBe(25_000);
  });

  test("TRANSFER moves balance between wallets without counting as income or expense", () => {
    let balances: Record<string, number> = {
      w_bank: 1_000_000,
      w_gopay: 50_000,
    };

    const transferTx: TransactionAccountingInput = {
      userId: "user_a",
      walletId: "w_bank",
      targetWalletId: "w_gopay",
      type: "TRANSFER",
      amount: 200_000,
    };

    balances = applyWalletDeltas(balances, calculateCreationDeltas(transferTx));
    expect(balances.w_bank).toBe(800_000);
    expect(balances.w_gopay).toBe(250_000);
    expect(balances.w_bank + balances.w_gopay).toBe(1_050_000);

    const cashflow = calculatePersonalCashflow([transferTx], "user_a");
    expect(cashflow.totalIncome).toBe(0);
    expect(cashflow.totalExpense).toBe(0);
    expect(cashflow.netCashflow).toBe(0);
  });

  test("rejects TRANSFER to the same wallet", () => {
    expect(() =>
      calculateCreationDeltas({
        userId: "user_a",
        walletId: "w_bank",
        targetWalletId: "w_bank",
        type: "TRANSFER",
        amount: 50_000,
      })
    ).toThrow();
  });

  test("deleting/reverting a transaction accurately restores original balances", () => {
    const initial: Record<string, number> = {
      w_bank: 1_000_000,
      w_gopay: 100_000,
    };
    const transferTx: TransactionAccountingInput = {
      userId: "user_a",
      walletId: "w_bank",
      targetWalletId: "w_gopay",
      type: "TRANSFER",
      amount: 300_000,
    };

    const afterCreate = applyWalletDeltas(
      initial,
      calculateCreationDeltas(transferTx)
    );
    expect(afterCreate).toEqual({ w_bank: 700_000, w_gopay: 400_000 });

    const afterRevert = applyWalletDeltas(
      afterCreate,
      calculateFullReversalDeltas(transferTx)
    );
    expect(afterRevert).toEqual(initial);
  });
});

describe("External Debt & Receivable Accounting (ADR 0005 Skenario 3)", () => {
  test("External Piutang deducts wallet immediately and credits chosen wallet when settled", () => {
    let balances: Record<string, number> = {
      w_tunai: 200_000,
      w_bank: 500_000,
    };

    const piutangTx: TransactionAccountingInput = {
      userId: "user_a",
      walletId: "w_tunai",
      type: "RECEIVABLE",
      amount: 50_000,
      debtStatus: "UNPAID",
    };

    // On creation: deducts immediately from lender's wallet
    balances = applyWalletDeltas(balances, calculateCreationDeltas(piutangTx));
    expect(balances.w_tunai).toBe(150_000);
    expect(balances.w_bank).toBe(500_000);

    // Cashflow excludes Piutang from income/expense, tracks in unpaidReceivableTotal
    const summaryBefore = calculatePersonalCashflow([piutangTx], "user_a");
    expect(summaryBefore.totalExpense).toBe(0);
    expect(summaryBefore.unpaidReceivableTotal).toBe(50_000);

    // On settlement: credits chosen destination wallet (e.g. w_bank)
    const settleDeltas = calculateOneWaySettlementDeltas(piutangTx, "w_bank");
    balances = applyWalletDeltas(balances, settleDeltas);
    expect(balances.w_tunai).toBe(150_000);
    expect(balances.w_bank).toBe(550_000);

    // Reverting a settled Piutang restores BOTH wallets cleanly
    const settledTx: TransactionAccountingInput = {
      ...piutangTx,
      debtStatus: "SETTLED",
      settlementWalletId: "w_bank",
    };
    const afterFullRevert = applyWalletDeltas(
      balances,
      calculateFullReversalDeltas(settledTx)
    );
    expect(afterFullRevert).toEqual({ w_tunai: 200_000, w_bank: 500_000 });
  });

  test("External Hutang does NOT alter wallet on creation and deducts chosen wallet on settlement", () => {
    let balances: Record<string, number> = { w_bank: 500_000 };

    const hutangTx: TransactionAccountingInput = {
      userId: "user_a",
      type: "DEBT",
      amount: 120_000,
      debtStatus: "UNPAID",
    };

    // On creation: NO wallet change
    balances = applyWalletDeltas(balances, calculateCreationDeltas(hutangTx));
    expect(balances.w_bank).toBe(500_000);

    // On settlement: deducts from chosen payment wallet
    const settleDeltas = calculateOneWaySettlementDeltas(hutangTx, "w_bank");
    balances = applyWalletDeltas(balances, settleDeltas);
    expect(balances.w_bank).toBe(380_000);

    // Reverting settled Hutang restores wallet back to 500.000
    const settledTx: TransactionAccountingInput = {
      ...hutangTx,
      debtStatus: "SETTLED",
      settlementWalletId: "w_bank",
    };
    const afterFullRevert = applyWalletDeltas(
      balances,
      calculateFullReversalDeltas(settledTx)
    );
    expect(afterFullRevert.w_bank).toBe(500_000);
  });
});

describe("Patungan (Split Bill) & Two-Way Konfirmasi Pelunasan (PRD 3.4 Exact Scenario)", () => {
  test("calculates 50/50 split cleanly including odd Rupiah amounts", () => {
    expect(calculatePatunganSplit(100_000, "EQUAL")).toEqual({
      payerShareAmount: 50_000,
      partnerShareAmount: 50_000,
    });
    expect(calculatePatunganSplit(101, "EQUAL")).toEqual({
      payerShareAmount: 51,
      partnerShareAmount: 50,
    });
  });

  test("validates custom split sums strictly equal total amount", () => {
    expect(calculatePatunganSplit(100_000, "CUSTOM", 70_000, 30_000)).toEqual({
      payerShareAmount: 70_000,
      partnerShareAmount: 30_000,
    });
    expect(() =>
      calculatePatunganSplit(100_000, "CUSTOM", 60_000, 30_000)
    ).toThrow();
  });

  test("PRD 3.4 end-to-end couple scenario: ZERO double-counting before & after two-way settlement", () => {
    const coupleSpaceId = "space_1";
    const userA = "user_a";
    const userB = "user_b";

    // Initial state: A has Rp 1.000.000, B has Rp 1.000.000 (both shared)
    let balances: Record<string, number> = {
      wallet_a: 1_000_000,
      wallet_b: 1_000_000,
    };

    const getWallets = (): WalletSnapshot[] => [
      {
        id: "wallet_a",
        userId: userA,
        type: "BANK",
        balance: balances.wallet_a,
        isSharedWithPartner: true,
      },
      {
        id: "wallet_b",
        userId: userB,
        type: "BANK",
        balance: balances.wallet_b,
        isSharedWithPartner: true,
      },
    ];

    // Step 1: A pays Rp 100.000 dinner together (Patungan 50/50) from wallet_a
    const split = calculatePatunganSplit(100_000, "EQUAL");
    const parentExpense: TransactionAccountingInput = {
      userId: userA,
      walletId: "wallet_a",
      coupleSpaceId,
      isCoupleShared: true,
      type: "EXPENSE",
      amount: 100_000,
      splitMode: "EQUAL",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyUserId: userB,
    };

    // Paired Piutang (A) and Hutang (B) linked to parent expense
    const pairedReceivable: TransactionAccountingInput = {
      userId: userA,
      coupleSpaceId,
      isCoupleShared: true,
      type: "RECEIVABLE",
      amount: split.partnerShareAmount,
      counterpartyUserId: userB,
      debtStatus: "UNPAID",
      linkedTransactionId: "tx_parent_1",
    };

    const pairedDebt: TransactionAccountingInput = {
      userId: userB,
      coupleSpaceId,
      isCoupleShared: true,
      type: "DEBT",
      amount: split.partnerShareAmount,
      counterpartyUserId: userA,
      debtStatus: "UNPAID",
      linkedTransactionId: "tx_parent_1",
    };

    // Apply creation deltas for all 3 records
    balances = applyWalletDeltas(
      balances,
      calculateCreationDeltas(parentExpense)
    );
    balances = applyWalletDeltas(
      balances,
      calculateCreationDeltas(pairedReceivable)
    );
    balances = applyWalletDeltas(balances, calculateCreationDeltas(pairedDebt));

    // Wallet A -> 900.000, Wallet B -> 1.000.000
    expect(balances.wallet_a).toBe(900_000);
    expect(balances.wallet_b).toBe(1_000_000);

    // Dashboard Ruang Pasangan before settlement
    const beforeSettle = calculateCoupleDashboardSummary({
      coupleSpaceId,
      memberIds: [userA, userB],
      wallets: getWallets(),
      transactions: [parentExpense, pairedReceivable, pairedDebt],
    });
    expect(beforeSettle.totalSharedBalance).toBe(1_900_000);
    expect(beforeSettle.totalSharedExpense).toBe(100_000); // NOT 150k or 200k!
    expect(beforeSettle.netDebt).toEqual({
      debtorUserId: userB,
      creditorUserId: userA,
      netAmount: 50_000,
    });
    expect(beforeSettle.paidByMember[userA]).toBe(100_000);
    expect(beforeSettle.paidByMember[userB]).toBe(0);
    expect(beforeSettle.effectiveShareByMember[userA]).toBe(50_000);
    expect(beforeSettle.effectiveShareByMember[userB]).toBe(50_000);

    // Active partner debt MUST reject one-way settlement
    expect(() =>
      calculateOneWaySettlementDeltas(pairedDebt, "wallet_b", {
        coupleSpaceStatus: "ACTIVE",
      })
    ).toThrow();

    // Step 2: B clicks "Tandai Sudah Bayar" from wallet_b -> PENDING_CONFIRMATION, NO wallet change yet!
    const requestRes = validatePartnerSettlementRequest(pairedDebt, "wallet_b");
    expect(requestRes.nextStatus).toBe("PENDING_CONFIRMATION");
    expect(requestRes.walletDeltas).toEqual([]);
    balances = applyWalletDeltas(balances, requestRes.walletDeltas);
    expect(balances.wallet_a).toBe(900_000);
    expect(balances.wallet_b).toBe(1_000_000);

    const pendingDebt: TransactionAccountingInput = {
      ...pairedDebt,
      debtStatus: "PENDING_CONFIRMATION",
      settlementWalletId: "wallet_b",
    };
    const pendingReceivable: TransactionAccountingInput = {
      ...pairedReceivable,
      debtStatus: "PENDING_CONFIRMATION",
    };

    const duringPending = calculateCoupleDashboardSummary({
      coupleSpaceId,
      memberIds: [userA, userB],
      wallets: getWallets(),
      transactions: [parentExpense, pendingReceivable, pendingDebt],
    });
    expect(duringPending.pendingConfirmationCount).toBe(1);

    // Verify reject flow returns cleanly to UNPAID without altering wallets
    const rejectRes = validatePartnerSettlementReject(pendingDebt);
    expect(rejectRes.nextStatus).toBe("UNPAID");
    expect(rejectRes.walletDeltas).toEqual([]);

    // Step 3: A clicks "Konfirmasi Terima" into wallet_a -> both wallets update & become SETTLED
    const confirmRes = calculatePartnerSettlementConfirmDeltas({
      debtTx: pendingDebt,
      receivableTx: pendingReceivable,
      receiverWalletId: "wallet_a",
    });
    expect(confirmRes.nextStatus).toBe("SETTLED");
    balances = applyWalletDeltas(balances, confirmRes.walletDeltas);

    expect(balances.wallet_a).toBe(950_000);
    expect(balances.wallet_b).toBe(950_000);

    const settledDebt: TransactionAccountingInput = {
      ...pendingDebt,
      debtStatus: "SETTLED",
    };
    const settledReceivable: TransactionAccountingInput = {
      ...pendingReceivable,
      debtStatus: "SETTLED",
      settlementWalletId: "wallet_a",
    };

    // Dashboard Ruang Pasangan after settlement: Total Uang Bersama STILL 1.900.000, Total Pengeluaran STILL 100.000, netDebt 0!
    const afterSettle = calculateCoupleDashboardSummary({
      coupleSpaceId,
      memberIds: [userA, userB],
      wallets: getWallets(),
      transactions: [parentExpense, settledReceivable, settledDebt],
    });
    expect(afterSettle.totalSharedBalance).toBe(1_900_000);
    expect(afterSettle.totalSharedExpense).toBe(100_000);
    expect(afterSettle.netDebt).toEqual({
      debtorUserId: null,
      creditorUserId: null,
      netAmount: 0,
    });
    expect(afterSettle.pendingConfirmationCount).toBe(0);
  });

  test("Archived CoupleSpace allows manual one-way settlement of remaining partner debt", () => {
    const remainingDebt: TransactionAccountingInput = {
      userId: "user_b",
      type: "DEBT",
      amount: 50_000,
      counterpartyUserId: "user_a",
      debtStatus: "UNPAID",
    };

    const deltas = calculateOneWaySettlementDeltas(remainingDebt, "wallet_b", {
      coupleSpaceStatus: "ARCHIVED",
    });
    expect(deltas).toEqual([{ walletId: "wallet_b", delta: -50_000 }]);
  });

  test("nets mutual partner debts accurately in opposite directions", () => {
    const summary = calculateCoupleDashboardSummary({
      coupleSpaceId: "space_1",
      memberIds: ["user_a", "user_b"],
      wallets: [],
      transactions: [
        {
          userId: "user_b",
          coupleSpaceId: "space_1",
          type: "DEBT",
          amount: 80_000,
          counterpartyUserId: "user_a",
          debtStatus: "UNPAID",
        },
        {
          userId: "user_a",
          coupleSpaceId: "space_1",
          type: "DEBT",
          amount: 30_000,
          counterpartyUserId: "user_b",
          debtStatus: "UNPAID",
        },
      ],
    });

    expect(summary.netDebt).toEqual({
      debtorUserId: "user_b",
      creditorUserId: "user_a",
      netAmount: 50_000,
    });
  });

  test("EACH_PAYS deducts both wallets directly with zero debt, accurate couple dashboard, and clean reversal", () => {
    const coupleSpaceId = "space_1";
    const userA = "user_a";
    const userB = "user_b";

    let balances: Record<string, number> = {
      wallet_a: 1_000_000,
      wallet_b: 1_000_000,
    };

    const split = calculatePatunganSplit(100_000, "EACH_PAYS");
    expect(split).toEqual({
      payerShareAmount: 50_000,
      partnerShareAmount: 50_000,
    });

    const customEachPays = calculatePatunganSplit(
      100_000,
      "EACH_PAYS",
      60_000,
      40_000
    );
    expect(customEachPays).toEqual({
      payerShareAmount: 60_000,
      partnerShareAmount: 40_000,
    });

    expect(() =>
      calculatePatunganSplit(100_000, "EACH_PAYS", 70_000, 50_000)
    ).toThrow();

    const eachPaysTx: TransactionAccountingInput = {
      userId: userA,
      walletId: "wallet_a",
      partnerWalletId: "wallet_b",
      coupleSpaceId,
      isCoupleShared: true,
      type: "EXPENSE",
      amount: 100_000,
      splitMode: "EACH_PAYS",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyUserId: userB,
    };

    const creationDeltas = calculateCreationDeltas(eachPaysTx);
    expect(creationDeltas).toEqual([
      { walletId: "wallet_a", delta: -50_000 },
      { walletId: "wallet_b", delta: -50_000 },
    ]);

    balances = applyWalletDeltas(balances, creationDeltas);
    expect(balances).toEqual({
      wallet_a: 950_000,
      wallet_b: 950_000,
    });

    const wallets: WalletSnapshot[] = [
      {
        id: "wallet_a",
        userId: userA,
        type: "EWALLET",
        balance: balances.wallet_a,
        isSharedWithPartner: true,
      },
      {
        id: "wallet_b",
        userId: userB,
        type: "INVESTMENT",
        balance: balances.wallet_b,
        isSharedWithPartner: true,
      },
    ];

    const coupleSummary = calculateCoupleDashboardSummary({
      coupleSpaceId,
      memberIds: [userA, userB],
      wallets,
      transactions: [eachPaysTx],
    });

    expect(coupleSummary.totalSharedBalance).toBe(1_900_000);
    expect(coupleSummary.totalSharedExpense).toBe(100_000);
    expect(coupleSummary.paidByMember[userA]).toBe(50_000);
    expect(coupleSummary.paidByMember[userB]).toBe(50_000);
    expect(coupleSummary.effectiveShareByMember[userA]).toBe(50_000);
    expect(coupleSummary.effectiveShareByMember[userB]).toBe(50_000);
    expect(coupleSummary.netDebt).toEqual({
      debtorUserId: null,
      creditorUserId: null,
      netAmount: 0,
    });

    // Personal cashflow counts each member's actual share
    expect(calculatePersonalCashflow([eachPaysTx], userA).totalExpense).toBe(
      50_000
    );
    expect(calculatePersonalCashflow([eachPaysTx], userB).totalExpense).toBe(
      50_000
    );

    // Deleting/reversing refunds BOTH wallets cleanly
    const reversalDeltas = calculateFullReversalDeltas(eachPaysTx);
    expect(reversalDeltas).toEqual([
      { walletId: "wallet_a", delta: 50_000 },
      { walletId: "wallet_b", delta: 50_000 },
    ]);
    balances = applyWalletDeltas(balances, reversalDeltas);
    expect(balances).toEqual({
      wallet_a: 1_000_000,
      wallet_b: 1_000_000,
    });
  });
});

describe("Budget Progress & Invite Codes", () => {
  test("classifies budget warning thresholds per PRD 3.2 (<75% SAFE, 75-99% WARNING, >=100% EXCEEDED)", () => {
    expect(calculateBudgetProgress(740_000, 1_000_000).status).toBe("SAFE");
    expect(calculateBudgetProgress(750_000, 1_000_000).status).toBe("WARNING");
    expect(calculateBudgetProgress(999_999, 1_000_000).status).toBe("WARNING");
    expect(calculateBudgetProgress(1_000_000, 1_000_000).status).toBe(
      "EXCEEDED"
    );
    expect(calculateBudgetProgress(1_250_000, 1_000_000)).toEqual({
      spentAmount: 1_250_000,
      limitAmount: 1_000_000,
      remainingAmount: -250_000,
      percentage: 125,
      status: "EXCEEDED",
    });
  });

  test("generates unambiguous 6-8 character invite codes", () => {
    const code = generateInviteCode(8);
    expect(code).toHaveLength(8);
    expect(code).toMatch(INVITE_CODE_REGEX);
  });
});

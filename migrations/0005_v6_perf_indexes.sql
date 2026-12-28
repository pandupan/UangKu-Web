-- v6 Composite Performance Indexes (covering queries for dashboard recurring probe, friend filter, and friend balance reads)
CREATE INDEX IF NOT EXISTS "RecurringTransaction_userId_isActive_nextRunDate_idx"
  ON "RecurringTransaction"("userId", "isActive", "nextRunDate");

CREATE INDEX IF NOT EXISTS "Transaction_userId_counterpartyUserId_date_idx"
  ON "Transaction"("userId", "counterpartyUserId", "date");

CREATE INDEX IF NOT EXISTS "Transaction_userId_coupleSpaceId_debtStatus_idx"
  ON "Transaction"("userId", "coupleSpaceId", "debtStatus");

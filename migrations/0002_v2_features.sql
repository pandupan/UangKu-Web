-- AlterTable: user email recap preferences
ALTER TABLE "user" ADD COLUMN "emailWeeklyRecap" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "user" ADD COLUMN "emailMonthlyRecap" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: Transaction partnerWalletId for EACH_PAYS couple sharing
ALTER TABLE "Transaction" ADD COLUMN "partnerWalletId" TEXT REFERENCES "Wallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "Transaction_partnerWalletId_idx" ON "Transaction"("partnerWalletId");

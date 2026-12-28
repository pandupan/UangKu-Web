-- AlterTable: user friendCode for friend discovery and QR sharing
ALTER TABLE "user" ADD COLUMN "friendCode" TEXT;

-- CreateTable: Friendship
CREATE TABLE IF NOT EXISTS "Friendship" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "friendUserId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Friendship_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Friendship_friendUserId_fkey" FOREIGN KEY ("friendUserId") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex: user friendCode unique
CREATE UNIQUE INDEX IF NOT EXISTS "user_friendCode_key" ON "user"("friendCode");

-- CreateIndex: Friendship indexes
CREATE UNIQUE INDEX IF NOT EXISTS "Friendship_userId_friendUserId_key" ON "Friendship"("userId", "friendUserId");
CREATE INDEX IF NOT EXISTS "Friendship_userId_status_idx" ON "Friendship"("userId", "status");
CREATE INDEX IF NOT EXISTS "Friendship_friendUserId_status_idx" ON "Friendship"("friendUserId", "status");

-- CreateIndex: composite performance indexes
CREATE INDEX IF NOT EXISTS "session_expiresAt_idx" ON "session"("expiresAt");
CREATE INDEX IF NOT EXISTS "account_userId_providerId_idx" ON "account"("userId", "providerId");
CREATE INDEX IF NOT EXISTS "Wallet_userId_isArchived_idx" ON "Wallet"("userId", "isArchived");
CREATE INDEX IF NOT EXISTS "Wallet_userId_isSharedWithPartner_isArchived_idx" ON "Wallet"("userId", "isSharedWithPartner", "isArchived");
CREATE INDEX IF NOT EXISTS "Transaction_userId_type_date_idx" ON "Transaction"("userId", "type", "date");
CREATE INDEX IF NOT EXISTS "Transaction_coupleSpaceId_isCoupleShared_date_idx" ON "Transaction"("coupleSpaceId", "isCoupleShared", "date");
CREATE INDEX IF NOT EXISTS "Transaction_userId_debtStatus_idx" ON "Transaction"("userId", "debtStatus");

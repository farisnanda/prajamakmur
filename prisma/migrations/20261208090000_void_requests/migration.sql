-- CreateEnum
CREATE TYPE "VoidTarget" AS ENUM ('SIMPANAN', 'KAS_MANUAL', 'BELANJA');

-- CreateEnum
CREATE TYPE "VoidStatus" AS ENUM ('MENUNGGU', 'DISETUJUI', 'DITOLAK');

-- AlterTable
ALTER TABLE "savings_transactions" ADD COLUMN     "voidRequestId" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedById" TEXT;

-- AlterTable
ALTER TABLE "operational_expenses" ADD COLUMN     "voidRequestId" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedById" TEXT;

-- CreateTable
CREATE TABLE "void_requests" (
    "id" TEXT NOT NULL,
    "targetType" "VoidTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "VoidStatus" NOT NULL DEFAULT 'MENUNGGU',
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "snapshot" JSONB,

    CONSTRAINT "void_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "void_requests_status_requestedAt_idx" ON "void_requests"("status", "requestedAt");

-- CreateIndex
CREATE INDEX "void_requests_targetType_targetId_idx" ON "void_requests"("targetType", "targetId");

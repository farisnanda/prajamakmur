-- CreateEnum
CREATE TYPE "AccountCategory" AS ENUM ('ASET', 'KEWAJIBAN', 'EKUITAS', 'PENDAPATAN', 'BEBAN');

-- CreateEnum
CREATE TYPE "NormalBalance" AS ENUM ('DEBIT', 'KREDIT');

-- CreateEnum
CREATE TYPE "ReportType" AS ENUM ('NERACA', 'PHU');

-- CreateEnum
CREATE TYPE "CashFlowCategory" AS ENUM ('OPERASI', 'INVESTASI', 'PENDANAAN');

-- AlterTable
ALTER TABLE "cash_accounts" ADD COLUMN     "accountCode" TEXT;

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "AccountCategory" NOT NULL,
    "normalBalance" "NormalBalance" NOT NULL,
    "reportType" "ReportType" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journals" (
    "id" TEXT NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT,
    "ruleVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_details" (
    "id" TEXT NOT NULL,
    "journalId" TEXT NOT NULL,
    "accountCode" TEXT NOT NULL,
    "debit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "cashFlowCategory" "CashFlowCategory",

    CONSTRAINT "journal_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "posting_rules" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "cashFlowCategory" "CashFlowCategory",
    "lines" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "posting_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_code_key" ON "accounts"("code");

-- CreateIndex
CREATE UNIQUE INDEX "journals_referenceNo_key" ON "journals"("referenceNo");

-- CreateIndex
CREATE INDEX "journals_transactionDate_idx" ON "journals"("transactionDate");

-- CreateIndex
CREATE UNIQUE INDEX "journals_sourceType_sourceId_key" ON "journals"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "journal_details_journalId_idx" ON "journal_details"("journalId");

-- CreateIndex
CREATE INDEX "journal_details_accountCode_idx" ON "journal_details"("accountCode");

-- CreateIndex
CREATE UNIQUE INDEX "posting_rules_eventType_key" ON "posting_rules"("eventType");

-- AddForeignKey
ALTER TABLE "journal_details" ADD CONSTRAINT "journal_details_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_details" ADD CONSTRAINT "journal_details_accountCode_fkey" FOREIGN KEY ("accountCode") REFERENCES "accounts"("code") ON DELETE RESTRICT ON UPDATE CASCADE;


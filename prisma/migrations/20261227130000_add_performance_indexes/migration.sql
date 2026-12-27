-- CreateIndex
CREATE INDEX IF NOT EXISTS "cash_transactions_transactionDate_idx" ON "cash_transactions"("transactionDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "cash_transactions_type_transactionDate_idx" ON "cash_transactions"("type", "transactionDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "operational_expenses_voidedAt_transactionDate_idx" ON "operational_expenses"("voidedAt", "transactionDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "operational_expenses_accountId_idx" ON "operational_expenses"("accountId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "business_income_loanId_idx" ON "business_income"("loanId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "savings_withdrawal_requests_memberId_createdAt_idx" ON "savings_withdrawal_requests"("memberId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "loans_memberId_status_idx" ON "loans"("memberId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "loans_createdById_idx" ON "loans"("createdById");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "loan_payments_paymentDate_idx" ON "loan_payments"("paymentDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "void_requests_requestedById_requestedAt_idx" ON "void_requests"("requestedById", "requestedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "savings_transactions_voidedAt_transactionDate_idx" ON "savings_transactions"("voidedAt", "transactionDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "savings_transactions_memberId_savingsType_voidedAt_idx" ON "savings_transactions"("memberId", "savingsType", "voidedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "savings_transactions_createdById_idx" ON "savings_transactions"("createdById");

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_ACCOUNTS, DEFAULT_RULES } from "../src/server/ledger/defaults";
import { ensureLedgerSeed, findUnmappedCash, unmappedCashWarning } from "../src/server/ledger/seed";

// Idempotent: run after `prisma migrate deploy`; adds missing accounts/rules/cash mapping only.
async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    await ensureLedgerSeed(prisma);
    const [accounts, rules] = await Promise.all([prisma.account.count(), prisma.postingRule.count()]);
    console.log(
      `ledger seed ok: ${accounts} accounts (defaults ${DEFAULT_ACCOUNTS.length}), ${rules} posting rules (defaults ${DEFAULT_RULES.length})`,
    );
    const cash = await prisma.cashAccount.findMany({ select: { code: true, name: true, accountCode: true } });
    const warning = unmappedCashWarning(findUnmappedCash(cash));
    if (warning) console.warn(warning); // warn only: never blocks startup
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("ledger seed failed:", error);
  process.exit(1);
});

-- Belanja yang dibebankan ke dana koperasi (akun modal), bukan beban. Hanya menambah nilai enum.
ALTER TYPE "OperationalExpenseCategory" ADD VALUE IF NOT EXISTS 'DANA_PENDIDIKAN';
ALTER TYPE "OperationalExpenseCategory" ADD VALUE IF NOT EXISTS 'DANA_SOSIAL';
ALTER TYPE "OperationalExpenseCategory" ADD VALUE IF NOT EXISTS 'DANA_KESEJAHTERAAN';
ALTER TYPE "OperationalExpenseCategory" ADD VALUE IF NOT EXISTS 'DANA_MANAJER';
ALTER TYPE "OperationalExpenseCategory" ADD VALUE IF NOT EXISTS 'DANA_PEMBANGUNAN';

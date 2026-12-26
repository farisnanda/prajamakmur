/* Spesifikasi OpenAPI 3.0 untuk REST API v1. Sumber tunggal; disajikan di /api/v1/openapi.json. */

const err = (description: string) => ({ description, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } });
const paging = [
  { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
  { name: "perPage", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
];
const q = (name: string, description: string, schema: object = { type: "string" }) => ({ name, in: "query", description, schema });
const dateRange = [
  q("from", "Tanggal awal (YYYY-MM-DD, hari Jakarta, inklusif)"),
  q("to", "Tanggal akhir (YYYY-MM-DD, hari Jakarta, inklusif)"),
];
const list = (summary: string, tag: string, ref: string, params: object[] = [], extraErr: Record<string, object> = {}) => ({
  get: {
    tags: [tag],
    summary,
    parameters: [...params, ...paging],
    responses: {
      "200": {
        description: "Daftar",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: { data: { type: "array", items: { $ref: `#/components/schemas/${ref}` } }, meta: { $ref: "#/components/schemas/PageMeta" } },
            },
          },
        },
      },
      "400": err("Parameter tidak valid"),
      "401": err("Belum login"),
      "403": err("Peran tidak diizinkan"),
      ...extraErr,
    },
  },
});
const one = (summary: string, tag: string, ref: string, id = true) => ({
  get: {
    tags: [tag],
    summary,
    parameters: id ? [{ name: "id", in: "path", required: true, schema: { type: "string" } }] : [],
    responses: {
      "200": { description: "Objek", content: { "application/json": { schema: { type: "object", properties: { data: { $ref: `#/components/schemas/${ref}` } } } } } },
      "401": err("Belum login"),
      "403": err("Peran tidak diizinkan"),
      "404": err("Tidak ditemukan"),
    },
  },
});

const money = { type: "string", description: "Rupiah desimal sebagai string, mis. \"500000\"", example: "500000" };
const obj = (properties: Record<string, object>) => ({ type: "object", properties });
const date = { type: "string", format: "date-time" };

export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "API Koperasi Praja Makmur",
    version: "1.0.0",
    description:
      "REST API hanya-baca. Otentikasi memakai cookie sesi `praja-makmur.session-token` (login lewat aplikasi). " +
      "Semua nominal berupa string desimal; semua waktu ISO-8601 UTC. Daftar dipaginasi (`page`, `perPage` maks 100).",
  },
  servers: [{ url: "/prajamakmur/api/v1" }],
  security: [{ sessionCookie: [] }],
  tags: [{ name: "Akun" }, { name: "Anggota" }, { name: "Simpanan" }, { name: "Pinjaman" }, { name: "Akuntansi" }, { name: "Pembatalan" }],
  paths: {
    "/me": one("Profil akun yang login", "Akun", "Me", false),
    "/members": list("Daftar anggota (staf)", "Anggota", "Member", [
      q("q", "Cari nama, nomor anggota, atau NIP"),
      q("employmentStatus", "Status kepegawaian", { type: "string", enum: ["PNS", "PPPK"] }),
      q("includeInactive", "Sertakan anggota nonaktif", { type: "boolean" }),
    ]),
    "/members/{id}": one("Detail anggota + saldo simpanan (staf)", "Anggota", "MemberDetail"),
    "/savings": list("Transaksi simpanan (anggota biasa: miliknya saja)", "Simpanan", "Saving", [
      q("memberId", "Filter anggota (diabaikan untuk anggota biasa)"),
      q("type", "Jenis simpanan", { type: "string", enum: ["POKOK", "WAJIB", "SUKARELA"] }),
      q("transactionType", "Jenis transaksi", { type: "string", enum: ["SETORAN", "PENARIKAN"] }),
      q("includeVoided", "Sertakan transaksi yang dibatalkan", { type: "boolean" }),
      ...dateRange,
    ]),
    "/loans": list("Daftar pinjaman (anggota biasa: miliknya saja)", "Pinjaman", "Loan", [
      q("memberId", "Filter anggota (diabaikan untuk anggota biasa)"),
      q("status", "Status", { type: "string", enum: ["SUBMITTED", "SALARY_TREASURER_APPROVED", "FINAL_APPROVED", "ACTIVE", "REJECTED", "LUNAS"] }),
    ]),
    "/loans/{id}": one("Detail pinjaman + angsuran", "Pinjaman", "LoanDetail"),
    "/cash-transactions": list("Arus kas (staf)", "Akuntansi", "CashTransaction", [
      q("type", "Arah kas", { type: "string", enum: ["INFLOW", "OUTFLOW"] }),
      q("accountId", "ID rekening kas"),
      ...dateRange,
    ]),
    "/expenses": list("Belanja operasional dan pemakaian dana (staf)", "Akuntansi", "Expense", [
      q("category", "Kategori belanja atau DANA_*"),
      q("includeVoided", "Sertakan yang dibatalkan", { type: "boolean" }),
      ...dateRange,
    ]),
    "/accounts": { get: { tags: ["Akuntansi"], summary: "Bagan akun (staf)", parameters: [q("includeInactive", "Sertakan akun nonaktif", { type: "boolean" })], responses: { "200": { description: "Daftar akun", content: { "application/json": { schema: obj({ data: { type: "array", items: { $ref: "#/components/schemas/Account" } } }) } } }, "401": err("Belum login"), "403": err("Peran tidak diizinkan") } } },
    "/journals": list("Jurnal + baris debit/kredit (staf)", "Akuntansi", "Journal", [
      q("sourceType", "Jenis sumber, mis. SIMPANAN, ANGSURAN, KAS_MANUAL"),
      q("accountCode", "Hanya jurnal yang menyentuh akun ini"),
      ...dateRange,
    ]),
    "/reports/neraca": { get: { tags: ["Akuntansi"], summary: "Neraca per tanggal (staf)", parameters: [q("tanggal", "YYYY-MM-DD; kosong = hari ini")], responses: { "200": { description: "Neraca", content: { "application/json": { schema: obj({ data: { type: "object", additionalProperties: true } }) } } }, "400": err("Tanggal tidak valid"), "401": err("Belum login"), "403": err("Peran tidak diizinkan") } } },
    "/void-requests": list("Pengajuan pembatalan (SUPER_ADMIN, KETUA_KOPERASI, ADMIN_KOPERASI, BENDAHARA)", "Pembatalan", "VoidRequest", [
      q("status", "Status", { type: "string", enum: ["MENUNGGU", "DISETUJUI", "DITOLAK"] }),
      q("targetType", "Jenis target", { type: "string", enum: ["SIMPANAN", "KAS_MANUAL", "BELANJA"] }),
    ]),
  },
  components: {
    securitySchemes: { sessionCookie: { type: "apiKey", in: "cookie", name: "praja-makmur.session-token" } },
    schemas: {
      Error: obj({ error: obj({ code: { type: "string", example: "FORBIDDEN" }, message: { type: "string" } }) }),
      PageMeta: obj({ page: { type: "integer" }, perPage: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" } }),
      Me: obj({ id: { type: "string" }, name: { type: "string" }, email: { type: "string" }, role: { type: "string" }, memberId: { type: "string", nullable: true } }),
      Member: obj({ id: { type: "string" }, memberNumber: { type: "string" }, employeeNumber: { type: "string", nullable: true }, name: { type: "string" }, employmentStatus: { type: "string" }, phone: { type: "string", nullable: true }, address: { type: "string", nullable: true }, joinedAt: date, isActive: { type: "boolean" } }),
      MemberDetail: obj({ id: { type: "string" }, memberNumber: { type: "string" }, name: { type: "string" }, savingsBalance: obj({ POKOK: { type: "number" }, WAJIB: { type: "number" }, SUKARELA: { type: "number" } }) }),
      Saving: obj({ id: { type: "string" }, receiptNumber: { type: "string" }, memberId: { type: "string" }, savingsType: { type: "string" }, transactionType: { type: "string" }, amount: money, transactionDate: date, periodKey: { type: "string", nullable: true }, note: { type: "string", nullable: true }, voidedAt: { ...date, nullable: true } }),
      Loan: obj({ id: { type: "string" }, loanNumber: { type: "string" }, memberId: { type: "string" }, principalAmount: money, interestRate: { type: "string" }, tenureMonths: { type: "integer" }, monthlyPayment: { ...money, nullable: true }, status: { type: "string" }, purpose: { type: "string" }, applicationDate: date, disbursedAt: { ...date, nullable: true } }),
      LoanDetail: obj({ id: { type: "string" }, loanNumber: { type: "string" }, payments: { type: "array", items: obj({ receiptNumber: { type: "string" }, installmentNumber: { type: "integer" }, amount: money, principalComponent: money, interestComponent: money, paymentDate: date }) } }),
      CashTransaction: obj({ id: { type: "string" }, reference: { type: "string" }, type: { type: "string", enum: ["INFLOW", "OUTFLOW"] }, amount: money, transactionDate: date, description: { type: "string" }, account: obj({ code: { type: "string" }, name: { type: "string" } }) }),
      Expense: obj({ id: { type: "string" }, expenseNumber: { type: "string" }, category: { type: "string" }, amount: money, transactionDate: date, description: { type: "string" }, voidedAt: { ...date, nullable: true } }),
      Account: obj({ code: { type: "string", example: "1102" }, name: { type: "string" }, category: { type: "string" }, normalBalance: { type: "string" }, reportType: { type: "string" }, isActive: { type: "boolean" } }),
      Journal: obj({ id: { type: "string" }, referenceNo: { type: "string" }, transactionDate: date, description: { type: "string" }, sourceType: { type: "string" }, sourceId: { type: "string", nullable: true }, details: { type: "array", items: obj({ accountCode: { type: "string" }, debit: money, credit: money }) } }),
      VoidRequest: obj({ id: { type: "string" }, targetType: { type: "string" }, targetId: { type: "string" }, reason: { type: "string" }, status: { type: "string" }, requestedAt: date, decidedAt: { ...date, nullable: true } }),
    },
  },
} as const;

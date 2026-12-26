import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/server/auth";
import { prisma } from "@/server/prisma";
import { buildSaldoTemplate } from "@/server/saldoImport/template";

const allowedRoles = new Set(["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA"]);

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !allowedRoles.has(session.user.role)) {
    return new NextResponse("Tidak diizinkan.", { status: 403 });
  }
  const members = await prisma.member.findMany({
    where: { isActive: true },
    select: { name: true, employeeNumber: true },
    orderBy: { name: "asc" },
  });
  const buffer = await buildSaldoTemplate(members.map((m) => ({ name: m.name, nip: m.employeeNumber })));
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="template-impor-saldo-2025.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}

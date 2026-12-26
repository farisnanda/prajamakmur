import { ANY_ROLE, ok, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/** GET /api/v1/me — profil akun yang sedang login. */
export const GET = route(ANY_ROLE, async ({ user }) => {
  const account = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, name: true, email: true, role: true, memberId: true },
  });
  return ok(account);
});

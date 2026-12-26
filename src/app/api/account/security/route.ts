import { NextResponse } from "next/server";
import { getEnabledOAuthProviders } from "@/lib/auth";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrismaHttp } from "@/lib/db/prisma";

export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const prisma = getPrismaHttp();
  const accounts = await prisma.account.findMany({
    where: { userId: user.id },
    select: {
      providerId: true,
      password: true,
    },
  });

  const providers = Array.from(new Set(accounts.map((a) => a.providerId)));
  const hasPassword = accounts.some(
    (a) => a.providerId === "credential" && Boolean(a.password),
  );
  const oauth = getEnabledOAuthProviders();

  return NextResponse.json({
    hasPassword,
    providers,
    googleOAuthEnabled: oauth.google,
  });
}

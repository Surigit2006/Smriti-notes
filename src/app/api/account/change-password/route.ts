import { NextResponse } from "next/server";
import { APIError } from "better-auth/api";
import { getAuth } from "@/lib/auth";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      currentPassword?: unknown;
      newPassword?: unknown;
      revokeOtherSessions?: unknown;
    };

    const currentPassword =
      typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword =
      typeof body.newPassword === "string" ? body.newPassword : "";
    const revokeOtherSessions = Boolean(body.revokeOtherSessions);

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters." },
        { status: 400 },
      );
    }

    const prisma = getPrisma();
    const credentialAccount = await prisma.account.findFirst({
      where: { userId: user.id, providerId: "credential" },
      select: { password: true },
    });
    const hasPassword = Boolean(credentialAccount?.password);
    const auth = getAuth();

    if (hasPassword) {
      if (!currentPassword) {
        return NextResponse.json(
          { error: "Current password is required." },
          { status: 400 },
        );
      }
      await auth.api.changePassword({
        body: {
          currentPassword,
          newPassword,
          revokeOtherSessions,
        },
        headers: request.headers,
      });
      return NextResponse.json({ success: true, mode: "changed" });
    }

    await auth.api.setPassword({
      body: { newPassword },
      headers: request.headers,
    });
    return NextResponse.json({ success: true, mode: "set" });
  } catch (err) {
    if (err instanceof APIError) {
      const status =
        err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 400;
      return NextResponse.json(
        { error: err.message || "Unable to update password." },
        { status },
      );
    }
    console.error("Update password failed:", err);
    return NextResponse.json(
      { error: "Unable to update password right now." },
      { status: 500 },
    );
  }
}

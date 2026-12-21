import { NextResponse } from "next/server";
import { APIError } from "better-auth/api";
import { getAuth } from "@/lib/auth";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import {
  collectUserAssetStorageKeys,
  deleteR2KeysBestEffort,
} from "@/lib/accountCleanup";

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      password?: unknown;
      confirmEmail?: unknown;
    };
    const password = typeof body.password === "string" ? body.password : "";
    const confirmEmail =
      typeof body.confirmEmail === "string" ? body.confirmEmail.trim() : "";

    const prisma = getPrisma();
    const credentialAccount = await prisma.account.findFirst({
      where: { userId: user.id, providerId: "credential" },
      select: { password: true },
    });
    const hasPassword = Boolean(credentialAccount?.password);

    if (hasPassword && !password) {
      return NextResponse.json(
        { error: "Password is required to delete your account." },
        { status: 400 },
      );
    }

    if (
      !hasPassword &&
      confirmEmail.toLowerCase() !== (user.email || "").toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Please enter your account email to confirm deletion." },
        { status: 400 },
      );
    }

    const r2Keys = await collectUserAssetStorageKeys(user.id);
    const auth = getAuth();

    if (hasPassword) {
      await auth.api.deleteUser({
        body: { password },
        headers: request.headers,
      });
    } else {
      try {
        await auth.api.deleteUser({
          body: {},
          headers: request.headers,
        });
      } catch {
        // Fallback when an OAuth-only session is older than Better Auth's fresh-session window.
        await prisma.user.delete({ where: { id: user.id } });
      }
    }

    await deleteR2KeysBestEffort(r2Keys);
    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof APIError) {
      const status =
        err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 400;
      const msg =
        err.message || "Incorrect password or unable to delete account.";
      return NextResponse.json({ error: msg }, { status });
    }
    console.error("Delete account failed:", err);
    return NextResponse.json(
      { error: "Unable to delete account right now." },
      { status: 500 },
    );
  }
}

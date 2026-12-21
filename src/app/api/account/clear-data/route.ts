import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { clearUserCloudWorkspaceData } from "@/lib/accountCleanup";

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await clearUserCloudWorkspaceData(user.id);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Clear cloud workspace data failed:", err);
    return NextResponse.json(
      { error: "Unable to clear cloud data right now." },
      { status: 500 },
    );
  }
}

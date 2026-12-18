import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import { transferOwnershipAcid } from "@/lib/collab/acidPersistence";
import { handleAcidError } from "@/lib/collab/routeHelpers";

export async function POST(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noteId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      targetUserId?: string;
      previousOwnerRole?: "CO_OWNER" | "EDITOR";
    };

    if (!body.targetUserId) {
      return NextResponse.json(
        { error: "targetUserId is required." },
        { status: 400 },
      );
    }

    const previousOwnerRole =
      body.previousOwnerRole === "EDITOR" ? "EDITOR" : "CO_OWNER";

    const prisma = getPrisma();
    const result = await transferOwnershipAcid(prisma, {
      noteId,
      actorId: user.id,
      newOwnerId: body.targetUserId,
      previousOwnerRole,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleAcidError(error);
  }
}

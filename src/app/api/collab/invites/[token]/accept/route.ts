import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import { acceptShareInviteAcid } from "@/lib/collab/acidPersistence";
import { sha256Hex } from "@/lib/collab/permissions";
import { handleAcidError } from "@/lib/collab/routeHelpers";
import { isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const tokenHash = await sha256Hex(token);
    const prisma = getPrisma();

    const invite = await prisma.shareInvite.findUnique({
      where: { tokenHash },
      include: {
        inviter: { select: { name: true, email: true } },
        note: {
          select: {
            id: true,
            title: true,
            kind: true,
            sketchbookData: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!invite || !invite.note || invite.note.deletedAt !== null) {
      return NextResponse.json(
        { error: "Invite not found." },
        { status: 404 },
      );
    }

    const now = Date.now();
    const expired = invite.expiresAt.getTime() <= now;
    const revoked = invite.revokedAt !== null;
    const exhausted = invite.usedCount >= invite.maxUses;

    const surface = isWorkbenchSketchbook({
      kind: invite.note.kind === "sketchbook" ? "sketchbook" : "note",
      sketchbookData: invite.note.sketchbookData ?? undefined,
    })
      ? "workbench"
      : invite.note.kind === "sketchbook"
        ? "sketchbook"
        : "page";

    return NextResponse.json({
      noteId: invite.note.id,
      noteTitle: invite.note.title || "Untitled Document",
      surface,
      role: invite.role,
      membershipType: invite.membershipType,
      requireApproval: invite.requireApproval,
      inviterName: invite.inviter.name,
      expired,
      revoked,
      exhausted,
      valid: !expired && !revoked && !exhausted,
    });
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { token } = await context.params;
    const prisma = getPrisma();

    const result = await acceptShareInviteAcid(prisma, {
      token,
      userId: user.id,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleAcidError(error);
  }
}

import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import { updateCollabMessageAcid } from "@/lib/collab/acidPersistence";
import { canComment, resolveEffectiveRole } from "@/lib/collab/permissions";
import {
  handleAcidError,
  parseShareTokenFromRequest,
} from "@/lib/collab/routeHelpers";
import type { CollabThreadStatus } from "@/lib/collab/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ noteId: string; messageId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noteId, messageId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      expectedVersion?: number;
      body?: string;
      status?: CollabThreadStatus;
      softDelete?: boolean;
      shareToken?: string;
    };

    if (typeof body.expectedVersion !== "number") {
      return NextResponse.json(
        { error: "expectedVersion integer is required for OCC." },
        { status: 400 },
      );
    }

    const prisma = getPrisma();
    const shareToken =
      body.shareToken?.trim() || parseShareTokenFromRequest(request);
    const access = await resolveEffectiveRole(
      prisma,
      noteId,
      user.id,
      shareToken,
    );

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    if (!canComment(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updated = await updateCollabMessageAcid(prisma, {
      noteId,
      messageId,
      actorId: user.id,
      role: access.role!,
      expectedVersion: body.expectedVersion,
      body: body.body?.trim(),
      status: body.status,
      softDelete: Boolean(body.softDelete),
    });

    return NextResponse.json({ message: updated });
  } catch (error) {
    return handleAcidError(error);
  }
}

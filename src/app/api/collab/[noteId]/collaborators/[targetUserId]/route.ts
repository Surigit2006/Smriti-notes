import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import { mutateCollaboratorAcid } from "@/lib/collab/acidPersistence";
import {
  canManageSharing,
  resolveEffectiveRole,
} from "@/lib/collab/permissions";
import { handleAcidError } from "@/lib/collab/routeHelpers";
import type {
  CollaboratorMembershipType,
  CollaboratorRole,
} from "@/lib/collab/types";

const ASSIGNABLE_ROLES: ReadonlySet<CollaboratorRole> = new Set([
  "CO_OWNER",
  "EDITOR",
  "COMMENTER",
  "VIEWER",
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ noteId: string; targetUserId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noteId, targetUserId } = await context.params;
    const prisma = getPrisma();
    const access = await resolveEffectiveRole(prisma, noteId, user.id);

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    if (!canManageSharing(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      role?: CollaboratorRole;
      membershipType?: CollaboratorMembershipType;
      canReshare?: boolean;
      expiresAt?: string | null;
    };

    if (body.role && !ASSIGNABLE_ROLES.has(body.role)) {
      return NextResponse.json(
        { error: "Valid role (CO_OWNER, EDITOR, COMMENTER, VIEWER) is required." },
        { status: 400 },
      );
    }

    let parsedExpiresAt: Date | null | undefined;
    if (body.expiresAt !== undefined) {
      if (body.expiresAt === null || body.expiresAt === "") {
        parsedExpiresAt = null;
      } else {
        const dt = new Date(body.expiresAt);
        if (Number.isNaN(dt.getTime())) {
          return NextResponse.json(
            { error: "Invalid expiration timestamp." },
            { status: 400 },
          );
        }
        parsedExpiresAt = dt;
      }
    }

    const result = await mutateCollaboratorAcid(prisma, {
      noteId,
      actorId: user.id,
      targetUserId,
      action: "setRole",
      nextRole: body.role,
      membershipType: body.membershipType,
      canReshare: body.canReshare,
      expiresAt: parsedExpiresAt,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ noteId: string; targetUserId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noteId, targetUserId } = await context.params;
    const prisma = getPrisma();
    const access = await resolveEffectiveRole(prisma, noteId, user.id);

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    const isSelfLeave = user.id === targetUserId && access.role !== null;
    if (!canManageSharing(access.role) && !isSelfLeave) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const result = await mutateCollaboratorAcid(prisma, {
      noteId,
      actorId: user.id,
      targetUserId,
      action: "remove",
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleAcidError(error);
  }
}

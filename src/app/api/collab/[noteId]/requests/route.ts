import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import {
  requestAccessAcid,
  reviewAccessRequestAcid,
} from "@/lib/collab/acidPersistence";
import { canRead, resolveEffectiveRole } from "@/lib/collab/permissions";
import {
  handleAcidError,
  parseShareTokenFromRequest,
} from "@/lib/collab/routeHelpers";
import type {
  CollaboratorMembershipType,
  CollaboratorRole,
} from "@/lib/collab/types";

const REQUESTABLE_ROLES: ReadonlySet<CollaboratorRole> = new Set([
  "CO_OWNER",
  "EDITOR",
  "COMMENTER",
  "VIEWER",
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json(
        { error: "Sign in to request access." },
        { status: 401 },
      );
    }

    const { noteId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      requestedRole?: CollaboratorRole;
      requestedMembership?: CollaboratorMembershipType;
      message?: string;
      shareToken?: string;
    };

    const shareToken =
      body.shareToken?.trim() || parseShareTokenFromRequest(request);
    const prisma = getPrisma();
    const access = await resolveEffectiveRole(
      prisma,
      noteId,
      user.id,
      shareToken,
    );

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    if (!canRead(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const requestedRole: CollaboratorRole =
      body.requestedRole && REQUESTABLE_ROLES.has(body.requestedRole)
        ? body.requestedRole
        : "EDITOR";
    const requestedMembership: CollaboratorMembershipType =
      requestedRole === "CO_OWNER" || body.requestedMembership === "MEMBER"
        ? "MEMBER"
        : "GUEST";

    const created = await requestAccessAcid(prisma, {
      noteId,
      requesterId: user.id,
      requestedRole,
      requestedMembership,
      message: body.message,
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function PATCH(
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
      requestId?: string;
      decision?: "APPROVE" | "DECLINE";
      grantedRole?: CollaboratorRole;
      grantedMembership?: CollaboratorMembershipType;
      expiresInDays?: number | null;
    };

    if (
      !body.requestId ||
      (body.decision !== "APPROVE" && body.decision !== "DECLINE")
    ) {
      return NextResponse.json(
        { error: "requestId and decision (APPROVE or DECLINE) are required." },
        { status: 400 },
      );
    }

    const grantedRole =
      body.grantedRole && REQUESTABLE_ROLES.has(body.grantedRole)
        ? body.grantedRole
        : undefined;
    const grantedMembership =
      body.grantedMembership === "MEMBER" || body.grantedMembership === "GUEST"
        ? body.grantedMembership
        : undefined;

    const expiresAt =
      typeof body.expiresInDays === "number" && body.expiresInDays > 0
        ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
        : body.expiresInDays === null
          ? null
          : undefined;

    const prisma = getPrisma();
    const updated = await reviewAccessRequestAcid(prisma, {
      noteId,
      requestId: body.requestId,
      reviewerId: user.id,
      decision: body.decision,
      grantedRole,
      grantedMembership,
      expiresAt,
    });

    return NextResponse.json({ request: updated });
  } catch (error) {
    return handleAcidError(error);
  }
}

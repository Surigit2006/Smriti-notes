import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma, getPrismaHttp } from "@/lib/db/prisma";
import {
  canManageSharing,
  generateOpaqueToken,
  maxRole,
  resolveEffectiveRole,
  sha256Hex,
} from "@/lib/collab/permissions";
import { handleAcidError } from "@/lib/collab/routeHelpers";
import {
  pickCollaboratorColor,
  type CollaboratorMembershipType,
  type CollaboratorRole,
} from "@/lib/collab/types";

const INVITABLE_ROLES: ReadonlySet<CollaboratorRole> = new Set([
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
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noteId } = await context.params;
    const prisma = getPrisma();
    const access = await resolveEffectiveRole(prisma, noteId, user.id);

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    const canInviteAsDelegate = access.canReshare && !access.isLocked;
    if (!canManageSharing(access.role) && !canInviteAsDelegate) {
      return NextResponse.json(
        { error: "Only owners, co-owners, or reshare-enabled members can invite collaborators." },
        { status: 403 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      role?: CollaboratorRole;
      membershipType?: CollaboratorMembershipType;
      requireApproval?: boolean;
      maxUses?: number;
      expiresInDays?: number;
      guestExpiresInDays?: number | null;
    };

    const role: CollaboratorRole =
      body.role && INVITABLE_ROLES.has(body.role) ? body.role : "EDITOR";
    const membershipType: CollaboratorMembershipType =
      role === "CO_OWNER"
        ? "MEMBER"
        : body.membershipType === "MEMBER"
          ? "MEMBER"
          : "GUEST";

    if (role === "CO_OWNER" && !access.isPrimaryOwner) {
      return NextResponse.json(
        { error: "Only the primary owner can grant shared ownership (Co-owner)." },
        { status: 403 },
      );
    }

    if (!canManageSharing(access.role) && membershipType === "MEMBER") {
      return NextResponse.json(
        { error: "Only owners or co-owners can directly add Members. Guests can be invited or Member access requested." },
        { status: 403 },
      );
    }

    const normalizedEmail = body.email?.trim().toLowerCase() || null;
    const maxUses = Math.max(1, Math.min(100, Number(body.maxUses ?? 1)));
    const expiresInDays = Math.max(
      1,
      Math.min(30, Number(body.expiresInDays ?? 7)),
    );
    const expiresAt = new Date(
      Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
    );
    const guestExpiresAt =
      membershipType === "GUEST" &&
      typeof body.guestExpiresInDays === "number" &&
      body.guestExpiresInDays > 0
        ? new Date(Date.now() + body.guestExpiresInDays * 24 * 60 * 60 * 1000)
        : null;
    const requireApproval =
      typeof body.requireApproval === "boolean"
        ? body.requireApproval
        : membershipType === "MEMBER" && !normalizedEmail;

    const rawToken = generateOpaqueToken(24);
    const tokenHash = await sha256Hex(rawToken);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      let directCollaborator: {
        userId: string;
        name: string;
        email: string;
        role: CollaboratorRole;
        membershipType: CollaboratorMembershipType;
      } | null = null;

      if (normalizedEmail) {
        const matchedUser = await tx.user.findUnique({
          where: { email: normalizedEmail },
          select: { id: true, name: true, email: true },
        });

        if (matchedUser && matchedUser.id !== user.id) {
          const existing = await tx.noteCollaborator.findUnique({
            where: {
              noteId_userId: {
                noteId,
                userId: matchedUser.id,
              },
            },
          });

          const resolvedRole =
            maxRole(
              (existing?.role as CollaboratorRole | undefined) ?? null,
              role,
            ) ?? role;
          const resolvedMembership: CollaboratorMembershipType =
            existing?.membershipType === "MEMBER" || membershipType === "MEMBER"
              ? "MEMBER"
              : "GUEST";

          await tx.noteCollaborator.upsert({
            where: {
              noteId_userId: {
                noteId,
                userId: matchedUser.id,
              },
            },
            create: {
              noteId,
              userId: matchedUser.id,
              role: resolvedRole,
              membershipType: resolvedMembership,
              expiresAt: guestExpiresAt,
              invitedById: user.id,
              cursorColor: pickCollaboratorColor(matchedUser.id),
            },
            update: {
              role: resolvedRole,
              membershipType: resolvedMembership,
              ...(guestExpiresAt !== null ? { expiresAt: guestExpiresAt } : {}),
            },
          });

          await tx.note.update({
            where: { id: noteId },
            data: { updatedAt: now },
          });

          await tx.collabAuditLog.create({
            data: {
              noteId,
              actorId: user.id,
              action: "COLLABORATOR_ADDED",
              meta: {
                targetUserId: matchedUser.id,
                email: matchedUser.email,
                role: resolvedRole,
                membershipType: resolvedMembership,
              },
            },
          });

          directCollaborator = {
            userId: matchedUser.id,
            name: matchedUser.name,
            email: matchedUser.email,
            role: resolvedRole,
            membershipType: resolvedMembership,
          };
        }
      }

      const invite = directCollaborator
        ? null
        : await tx.shareInvite.create({
            data: {
              noteId,
              email: normalizedEmail,
              tokenHash,
              role,
              membershipType,
              requireApproval,
              inviterId: user.id,
              maxUses,
              expiresAt,
            },
          });

      if (invite) {
        await tx.collabAuditLog.create({
          data: {
            noteId,
            actorId: user.id,
            action: "INVITE_CREATED",
            meta: {
              inviteId: invite.id,
              email: normalizedEmail,
              role,
              membershipType,
              requireApproval,
              maxUses,
            },
          },
        });
      }

      return { directCollaborator, invite };
    });

    return NextResponse.json({
      directCollaborator: result.directCollaborator,
      invite: result.invite
        ? {
            id: result.invite.id,
            noteId: result.invite.noteId,
            email: result.invite.email,
            role: result.invite.role,
            membershipType: result.invite.membershipType,
            requireApproval: result.invite.requireApproval,
            maxUses: result.invite.maxUses,
            usedCount: result.invite.usedCount,
            expiresAt: result.invite.expiresAt.toISOString(),
            createdAt: result.invite.createdAt.toISOString(),
            inviteToken: rawToken,
            invitePath: `/invite/${rawToken}`,
          }
        : null,
    });
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noteId } = await context.params;
    const prisma = getPrismaHttp();
    const access = await resolveEffectiveRole(prisma, noteId, user.id);

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    if (!canManageSharing(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const url = new URL(request.url);
    const inviteId = url.searchParams.get("inviteId");
    if (!inviteId) {
      return NextResponse.json(
        { error: "inviteId query parameter is required." },
        { status: 400 },
      );
    }

    await prisma.shareInvite.updateMany({
      where: { id: inviteId, noteId, revokedAt: null },
      data: { revokedAt: new Date(), version: { increment: 1 } },
    });

    return NextResponse.json({ revoked: true });
  } catch (error) {
    return handleAcidError(error);
  }
}

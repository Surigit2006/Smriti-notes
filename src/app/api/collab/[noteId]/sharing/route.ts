import { NextResponse } from "next/server";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getAuthenticatedUser } from "@/lib/auth-session";
import {
  getPrisma,
  getPrismaHttp,
  isCloudflareWorkerRuntime,
} from "@/lib/db/prisma";
import {
  canManageSharing,
  canRead,
  generateOpaqueToken,
  resolveEffectiveRole,
  sha256Hex,
} from "@/lib/collab/permissions";
import {
  handleAcidError,
  parseShareTokenFromRequest,
} from "@/lib/collab/routeHelpers";
import {
  pickCollaboratorColor,
  type AccessRequestDTO,
  type CollabAuditLogDTO,
  type CollaboratorMembershipType,
  type CollaboratorRole,
  type LinkSharePolicy,
  type SharingSummaryDTO,
} from "@/lib/collab/types";

const VALID_POLICIES: ReadonlySet<LinkSharePolicy> = new Set([
  "PRIVATE",
  "VIEW",
  "COMMENT",
  "EDIT",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
  try {
    const { noteId } = await context.params;
    const user = await getAuthenticatedUser(request);
    const shareToken = parseShareTokenFromRequest(request);
    const prisma = getPrismaHttp();

    const access = await resolveEffectiveRole(
      prisma,
      noteId,
      user?.id ?? null,
      shareToken,
    );

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    if (!canRead(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const now = new Date();
    const isManager = canManageSharing(access.role);

    const [note, accessRequestRows, auditLogRows] = await Promise.all([
      prisma.note.findUnique({
        where: { id: noteId },
        select: {
          id: true,
          userId: true,
          sharePolicy: true,
          shareTokenHash: true,
          isPublic: true,
          publicAllowComments: true,
          publicAllowCopy: true,
          publicSearchIndex: true,
          publicExpiresAt: true,
          isLocked: true,
          requireMemberApproval: true,
          user: { select: { id: true, name: true, email: true } },
          folder: {
            select: {
              id: true,
              name: true,
              isPrivate: true,
              sharePolicy: true,
              isPublic: true,
            },
          },
          collaborators: {
            where: {
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
            orderBy: { createdAt: "asc" },
            include: {
              user: { select: { id: true, name: true, email: true } },
            },
          },
          shareInvites: {
            where: {
              revokedAt: null,
              expiresAt: { gt: now },
            },
            orderBy: { createdAt: "desc" },
          },
        },
      }),
      isManager
        ? prisma.accessRequest.findMany({
            where: { noteId, status: "PENDING" },
            orderBy: { createdAt: "desc" },
            include: { requester: { select: { name: true, email: true } } },
          })
        : user?.id
          ? prisma.accessRequest.findMany({
              where: { noteId, requesterId: user.id },
              include: { requester: { select: { name: true, email: true } } },
            })
          : Promise.resolve([]),
      isManager
        ? prisma.collabAuditLog.findMany({
            where: { noteId },
            orderBy: { createdAt: "desc" },
            take: 25,
          })
        : Promise.resolve([]),
    ]);

    if (!note) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    const actorIds = Array.from(new Set(auditLogRows.map((l) => l.actorId)));
    const actorRows =
      actorIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: actorIds } },
            select: { id: true, name: true },
          })
        : [];
    const actorNameMap = new Map(actorRows.map((a) => [a.id, a.name]));

    const mapReq = (r: {
      id: string;
      noteId: string;
      requesterId: string;
      requestedRole: string;
      requestedMembership: string;
      message: string | null;
      status: string;
      reviewedById: string | null;
      reviewedAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
      requester: { name: string; email: string };
    }): AccessRequestDTO => ({
      id: r.id,
      noteId: r.noteId,
      requesterId: r.requesterId,
      requesterName: r.requester.name,
      requesterEmail: r.requester.email,
      requestedRole: r.requestedRole as CollaboratorRole,
      requestedMembership: r.requestedMembership as CollaboratorMembershipType,
      message: r.message,
      status: r.status as AccessRequestDTO["status"],
      reviewedById: r.reviewedById,
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    });

    const pendingRequests: AccessRequestDTO[] = isManager
      ? accessRequestRows.map(mapReq)
      : [];
    const myPendingRequest: AccessRequestDTO | null =
      !isManager &&
      accessRequestRows.length > 0 &&
      accessRequestRows[0].status === "PENDING"
        ? mapReq(accessRequestRows[0])
        : null;

    const auditLogs: CollabAuditLogDTO[] = auditLogRows.map((log) => ({
      id: log.id,
      noteId: log.noteId,
      actorId: log.actorId,
      actorName: actorNameMap.get(log.actorId) ?? "Member",
      action: log.action,
      meta: (log.meta as Record<string, unknown> | null) ?? null,
      createdAt: log.createdAt.toISOString(),
    }));

    const summary: SharingSummaryDTO = {
      noteId: note.id,
      effectiveRole: access.role!,
      isPrimaryOwner: Boolean(user?.id && note.userId === user.id),
      membershipType: access.membershipType,
      canReshare: access.canReshare,
      sharePolicy: access.sharePolicy,
      hasShareLink: Boolean(note.shareTokenHash),
      isPublic: access.isPublic,
      publicAllowComments: note.publicAllowComments,
      publicAllowCopy: note.publicAllowCopy,
      publicSearchIndex: note.publicSearchIndex,
      publicExpiresAt: note.publicExpiresAt
        ? note.publicExpiresAt.toISOString()
        : null,
      isLocked: note.isLocked,
      requireMemberApproval: note.requireMemberApproval,
      isSharedOrPublic: access.isSharedOrPublic,
      folderInfo: note.folder
        ? {
            id: note.folder.id,
            name: note.folder.name,
            isPrivate: note.folder.isPrivate,
            sharePolicy: note.folder.sharePolicy as LinkSharePolicy,
            isPublic: note.folder.isPublic,
          }
        : null,
      owner: {
        userId: note.user.id,
        name: note.user.name,
        email: note.user.email,
      },
      collaborators: note.collaborators.map((c) => ({
        id: c.id,
        userId: c.userId,
        name: c.user.name,
        email: c.user.email,
        role: c.role as CollaboratorRole,
        membershipType:
          (c.membershipType as CollaboratorMembershipType) ?? "GUEST",
        canReshare:
          Boolean(c.canReshare) ||
          canManageSharing(c.role as CollaboratorRole),
        expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
        cursorColor: c.cursorColor ?? pickCollaboratorColor(c.userId),
        lastSeenAt: c.lastSeenAt ? c.lastSeenAt.toISOString() : null,
        createdAt: c.createdAt.toISOString(),
      })),
      pendingInvites: isManager
        ? note.shareInvites
            .filter((inv) => inv.usedCount < inv.maxUses)
            .map((inv) => ({
              id: inv.id,
              noteId: inv.noteId,
              email: inv.email,
              role: inv.role as CollaboratorRole,
              membershipType:
                (inv.membershipType as CollaboratorMembershipType) ?? "GUEST",
              requireApproval: inv.requireApproval,
              maxUses: inv.maxUses,
              usedCount: inv.usedCount,
              expiresAt: inv.expiresAt.toISOString(),
              createdAt: inv.createdAt.toISOString(),
            }))
        : [],
      pendingRequests,
      myPendingRequest,
      auditLogs,
    };

    return NextResponse.json(summary);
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
    const useHttpClient = isCloudflareWorkerRuntime();
    const prisma = useHttpClient ? getPrismaHttp() : getPrisma();
    const access = await resolveEffectiveRole(prisma, noteId, user.id);

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    if (!canManageSharing(access.role)) {
      return NextResponse.json(
        { error: "Only owners or co-owners can manage sharing settings." },
        { status: 403 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      sharePolicy?: LinkSharePolicy;
      rotateToken?: boolean;
      isPublic?: boolean;
      publicAllowComments?: boolean;
      publicAllowCopy?: boolean;
      publicSearchIndex?: boolean;
      publicExpiresAt?: string | null;
      isLocked?: boolean;
      requireMemberApproval?: boolean;
    };

    const sharePolicy = body.sharePolicy;
    if (sharePolicy && !VALID_POLICIES.has(sharePolicy)) {
      return NextResponse.json(
        { error: "Invalid link share policy." },
        { status: 400 },
      );
    }

    const current = await prisma.note.findUnique({
      where: { id: noteId },
      select: { sharePolicy: true, shareTokenHash: true, isPublic: true },
    });

    let rawToken: string | null = null;
    let nextTokenHash: string | null | undefined;
    const nextIsPublic = body.isPublic;
    let nextSharePolicy = sharePolicy;

    if (nextSharePolicy === "PRIVATE" && nextIsPublic !== true) {
      nextTokenHash = null;
    } else if (
      nextIsPublic === true &&
      !nextSharePolicy &&
      current?.sharePolicy === "PRIVATE"
    ) {
      nextSharePolicy = "VIEW";
    }

    if (
      body.rotateToken ||
      (nextSharePolicy &&
        nextSharePolicy !== "PRIVATE" &&
        !current?.shareTokenHash) ||
      (nextIsPublic === true && !current?.shareTokenHash)
    ) {
      rawToken = generateOpaqueToken(20);
      nextTokenHash = await sha256Hex(rawToken);
    }

    let parsedPublicExpiresAt: Date | null | undefined;
    if (body.publicExpiresAt !== undefined) {
      if (body.publicExpiresAt === null || body.publicExpiresAt === "") {
        parsedPublicExpiresAt = null;
      } else {
        const dt = new Date(body.publicExpiresAt);
        if (Number.isNaN(dt.getTime())) {
          return NextResponse.json(
            { error: "Invalid public expiry timestamp." },
            { status: 400 },
          );
        }
        parsedPublicExpiresAt = dt;
      }
    }

    const effectivePublicFlag =
      nextSharePolicy === "PRIVATE" && nextIsPublic !== true
        ? false
        : nextIsPublic;

    const applySharingPatch = async (
      tx: PrismaClient | Prisma.TransactionClient,
    ) => {
      const saved = await tx.note.update({
        where: { id: noteId },
        data: {
          ...(nextSharePolicy ? { sharePolicy: nextSharePolicy } : {}),
          ...(nextTokenHash !== undefined
            ? { shareTokenHash: nextTokenHash }
            : {}),
          ...(effectivePublicFlag !== undefined
            ? { isPublic: effectivePublicFlag }
            : {}),
          ...(body.publicAllowComments !== undefined
            ? { publicAllowComments: body.publicAllowComments }
            : {}),
          ...(body.publicAllowCopy !== undefined
            ? { publicAllowCopy: body.publicAllowCopy }
            : {}),
          ...(body.publicSearchIndex !== undefined
            ? { publicSearchIndex: body.publicSearchIndex }
            : {}),
          ...(parsedPublicExpiresAt !== undefined
            ? { publicExpiresAt: parsedPublicExpiresAt }
            : {}),
          ...(body.isLocked !== undefined ? { isLocked: body.isLocked } : {}),
          ...(body.requireMemberApproval !== undefined
            ? { requireMemberApproval: body.requireMemberApproval }
            : {}),
        },
        select: {
          id: true,
          sharePolicy: true,
          shareTokenHash: true,
          isPublic: true,
          publicAllowComments: true,
          publicAllowCopy: true,
          publicSearchIndex: true,
          publicExpiresAt: true,
          isLocked: true,
          requireMemberApproval: true,
        },
      });

      const action =
        body.isLocked !== undefined
          ? body.isLocked
            ? "DOC_LOCKED"
            : "DOC_UNLOCKED"
          : effectivePublicFlag !== undefined
            ? effectivePublicFlag
              ? "PUBLISHED_PUBLIC"
              : "UNPUBLISHED_PUBLIC"
            : "LINK_POLICY_CHANGED";

      await tx.collabAuditLog.create({
        data: {
          noteId,
          actorId: user.id,
          action,
          meta: {
            sharePolicy: saved.sharePolicy,
            isPublic: saved.isPublic,
            isLocked: saved.isLocked,
            rotatedToken: Boolean(rawToken),
          },
        },
      });

      return saved;
    };

    const updated = useHttpClient
      ? await applySharingPatch(prisma)
      : await prisma.$transaction(applySharingPatch);

    return NextResponse.json({
      noteId: updated.id,
      sharePolicy: updated.sharePolicy,
      isPublic: updated.isPublic,
      publicAllowComments: updated.publicAllowComments,
      publicAllowCopy: updated.publicAllowCopy,
      publicSearchIndex: updated.publicSearchIndex,
      publicExpiresAt: updated.publicExpiresAt
        ? updated.publicExpiresAt.toISOString()
        : null,
      isLocked: updated.isLocked,
      requireMemberApproval: updated.requireMemberApproval,
      hasShareLink: Boolean(updated.shareTokenHash),
      shareToken: rawToken,
    });
  } catch (error) {
    return handleAcidError(error);
  }
}

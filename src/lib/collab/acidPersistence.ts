import * as Y from "yjs";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  canManageSharing,
  maxRole,
  sha256Hex,
  withSerializableRetry,
} from "./permissions";
import {
  pickCollaboratorColor,
  type AccessRequestDTO,
  type CollabAnchorData,
  type CollabAnchorType,
  type CollabMessageDTO,
  type CollabThreadStatus,
  type CollaboratorMembershipType,
  type CollaboratorRole,
  type ProjectedNoteFields,
} from "./types";

export type { ProjectedNoteFields };

function toPrismaBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export class AcidConflictError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(code: string, message: string, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ProjectedNoteFields imported from ./types

async function acquireNoteAdvisoryLock(
  tx: Prisma.TransactionClient,
  noteId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${noteId}))`;
}

/**
 * Redeems a ShareInvite under Serializable isolation so single-use/bounded invites
 * cannot be race-redeemed above maxUses. Member or approval-gated invites enter
 * the Owner Acceptance Queue (AccessRequest PENDING) following Notion's Member model.
 */
export async function acceptShareInviteAcid(
  prisma: PrismaClient,
  params: {
    token: string;
    userId: string;
  },
): Promise<{
  status: "ACCEPTED" | "PENDING_APPROVAL";
  noteId: string;
  role: CollaboratorRole;
  membershipType: CollaboratorMembershipType;
}> {
  const tokenHash = await sha256Hex(params.token);
  const now = new Date();

  return withSerializableRetry(prisma, async (tx) => {
    const invite = await tx.shareInvite.findUnique({
      where: { tokenHash },
      include: {
        note: {
          select: {
            id: true,
            userId: true,
            deletedAt: true,
            requireMemberApproval: true,
          },
        },
      },
    });

    if (!invite || !invite.note || invite.note.deletedAt !== null) {
      throw new AcidConflictError(
        "invite_not_found",
        "This invite link is invalid or the document no longer exists.",
        404,
      );
    }

    if (invite.revokedAt !== null) {
      throw new AcidConflictError(
        "invite_revoked",
        "This invite link has been revoked.",
        410,
      );
    }

    if (invite.expiresAt.getTime() <= now.getTime()) {
      throw new AcidConflictError(
        "invite_expired",
        "This invite link has expired.",
        410,
      );
    }

    if (invite.usedCount >= invite.maxUses) {
      throw new AcidConflictError(
        "invite_exhausted",
        "This invite link has already reached its maximum number of uses.",
        409,
      );
    }

    if (invite.note.userId === params.userId) {
      return {
        status: "ACCEPTED",
        noteId: invite.noteId,
        role: "OWNER",
        membershipType: "MEMBER",
      };
    }

    const existingMember = await tx.noteCollaborator.findUnique({
      where: {
        noteId_userId: {
          noteId: invite.noteId,
          userId: params.userId,
        },
      },
    });

    const inviteRole = invite.role as CollaboratorRole;
    const inviteMembership =
      (invite.membershipType as CollaboratorMembershipType) ?? "GUEST";

    const alreadySatisfied =
      existingMember &&
      (!existingMember.expiresAt ||
        existingMember.expiresAt.getTime() > now.getTime()) &&
      (inviteMembership === "GUEST" ||
        existingMember.membershipType === "MEMBER") &&
      maxRole(existingMember.role as CollaboratorRole, inviteRole) ===
        (existingMember.role as CollaboratorRole);

    const requiresOwnerAcceptance =
      !alreadySatisfied &&
      (invite.requireApproval ||
        (inviteMembership === "MEMBER" && invite.note.requireMemberApproval));

    await tx.shareInvite.update({
      where: { id: invite.id },
      data: {
        usedCount: { increment: 1 },
        acceptedAt: now,
        acceptedById: params.userId,
        version: { increment: 1 },
      },
    });

    if (requiresOwnerAcceptance) {
      await tx.accessRequest.upsert({
        where: {
          noteId_requesterId: {
            noteId: invite.noteId,
            requesterId: params.userId,
          },
        },
        create: {
          noteId: invite.noteId,
          requesterId: params.userId,
          requestedRole: inviteRole,
          requestedMembership: inviteMembership,
          message:
            inviteMembership === "MEMBER"
              ? "Requested Member access via invite link"
              : "Requested access via invite link",
          status: "PENDING",
        },
        update: {
          requestedRole: inviteRole,
          requestedMembership: inviteMembership,
          status: "PENDING",
          reviewedById: null,
          reviewedAt: null,
        },
      });

      await tx.collabAuditLog.create({
        data: {
          noteId: invite.noteId,
          actorId: params.userId,
          action: "ACCESS_REQUESTED",
          meta: {
            inviteId: invite.id,
            requestedRole: inviteRole,
            requestedMembership: inviteMembership,
          },
        },
      });

      return {
        status: "PENDING_APPROVAL",
        noteId: invite.noteId,
        role: inviteRole,
        membershipType: inviteMembership,
      };
    }

    const nextRole =
      maxRole(
        (existingMember?.role as CollaboratorRole | undefined) ?? null,
        inviteRole,
      ) ?? inviteRole;

    const nextMembership: CollaboratorMembershipType =
      existingMember?.membershipType === "MEMBER" || inviteMembership === "MEMBER"
        ? "MEMBER"
        : "GUEST";

    await tx.noteCollaborator.upsert({
      where: {
        noteId_userId: {
          noteId: invite.noteId,
          userId: params.userId,
        },
      },
      create: {
        noteId: invite.noteId,
        userId: params.userId,
        role: nextRole,
        membershipType: nextMembership,
        invitedById: invite.inviterId,
        cursorColor: pickCollaboratorColor(params.userId),
        lastSeenAt: now,
      },
      update: {
        role: nextRole,
        membershipType: nextMembership,
        lastSeenAt: now,
      },
    });

    await tx.note.update({
      where: { id: invite.noteId },
      data: { updatedAt: now },
    });

    await tx.collabAuditLog.create({
      data: {
        noteId: invite.noteId,
        actorId: params.userId,
        action: "INVITE_ACCEPTED",
        meta: {
          inviteId: invite.id,
          grantedRole: nextRole,
          membershipType: nextMembership,
        },
      },
    });

    return {
      status: "ACCEPTED",
      noteId: invite.noteId,
      role: nextRole,
      membershipType: nextMembership,
    };
  });
}

/**
 * Updates or removes a collaborator inside a pessimistic-locked transaction
 * enforcing ownership & Co-Owner hierarchy invariants.
 */
export async function mutateCollaboratorAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    actorId: string;
    targetUserId: string;
    action: "setRole" | "remove";
    nextRole?: CollaboratorRole;
    membershipType?: CollaboratorMembershipType;
    canReshare?: boolean;
    expiresAt?: Date | null;
  },
): Promise<{
  removed?: boolean;
  role?: CollaboratorRole;
  membershipType?: CollaboratorMembershipType;
}> {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id FROM "NoteCollaborator"
      WHERE "noteId" = ${params.noteId}
      FOR UPDATE
    `;

    const note = await tx.note.findUnique({
      where: { id: params.noteId },
      select: { id: true, userId: true, deletedAt: true },
    });
    if (!note || note.deletedAt !== null) {
      throw new AcidConflictError("note_not_found", "Document not found.", 404);
    }

    if (params.targetUserId === note.userId) {
      throw new AcidConflictError(
        "last_owner_invariant",
        "The primary owner cannot be removed or downgraded. Use ownership transfer instead.",
        409,
      );
    }

    const actorIsPrimaryOwner = note.userId === params.actorId;
    const isSelfLeave =
      params.actorId === params.targetUserId && params.action === "remove";

    if (!actorIsPrimaryOwner && !isSelfLeave) {
      const actorMember = await tx.noteCollaborator.findUnique({
        where: {
          noteId_userId: {
            noteId: params.noteId,
            userId: params.actorId,
          },
        },
        select: { role: true },
      });
      if (!canManageSharing((actorMember?.role as CollaboratorRole) ?? null)) {
        throw new AcidConflictError(
          "forbidden",
          "Only owners or co-owners can manage collaborators.",
          403,
        );
      }
    }

    const existing = await tx.noteCollaborator.findUnique({
      where: {
        noteId_userId: {
          noteId: params.noteId,
          userId: params.targetUserId,
        },
      },
    });
    if (!existing) {
      throw new AcidConflictError(
        "collaborator_not_found",
        "Collaborator does not exist on this document.",
        404,
      );
    }

    if (
      !actorIsPrimaryOwner &&
      !isSelfLeave &&
      existing.role === "CO_OWNER"
    ) {
      throw new AcidConflictError(
        "primary_owner_required",
        "Only the primary owner can modify or remove a co-owner.",
        403,
      );
    }

    if (params.action === "remove") {
      await tx.noteCollaborator.delete({
        where: { id: existing.id },
      });
      await tx.note.update({
        where: { id: params.noteId },
        data: { updatedAt: now },
      });
      await tx.collabAuditLog.create({
        data: {
          noteId: params.noteId,
          actorId: params.actorId,
          action: isSelfLeave ? "COLLABORATOR_LEFT" : "COLLABORATOR_REMOVED",
          meta: { targetUserId: params.targetUserId },
        },
      });
      return { removed: true };
    }

    const nextRole = params.nextRole ?? (existing.role as CollaboratorRole);
    if (nextRole === "CO_OWNER" && !actorIsPrimaryOwner) {
      throw new AcidConflictError(
        "primary_owner_required",
        "Only the primary owner can grant shared ownership (Co-owner).",
        403,
      );
    }

    const nextMembership: CollaboratorMembershipType =
      nextRole === "CO_OWNER"
        ? "MEMBER"
        : (params.membershipType ??
          (existing.membershipType as CollaboratorMembershipType));

    const updated = await tx.noteCollaborator.update({
      where: { id: existing.id },
      data: {
        role: nextRole,
        membershipType: nextMembership,
        ...(params.canReshare !== undefined
          ? { canReshare: params.canReshare }
          : {}),
        ...(params.expiresAt !== undefined
          ? { expiresAt: params.expiresAt }
          : {}),
      },
    });
    await tx.note.update({
      where: { id: params.noteId },
      data: { updatedAt: now },
    });
    await tx.collabAuditLog.create({
      data: {
        noteId: params.noteId,
        actorId: params.actorId,
        action:
          nextRole === "CO_OWNER" && existing.role !== "CO_OWNER"
            ? "CO_OWNER_GRANTED"
            : existing.membershipType !== nextMembership
              ? "MEMBERSHIP_CHANGED"
              : "ROLE_CHANGED",
        meta: {
          targetUserId: params.targetUserId,
          previousRole: existing.role,
          nextRole,
          membershipType: nextMembership,
        },
      },
    });
    return {
      role: updated.role as CollaboratorRole,
      membershipType: updated.membershipType as CollaboratorMembershipType,
    };
  });
}

function serializeAccessRequest(
  row: {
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
  },
): AccessRequestDTO {
  return {
    id: row.id,
    noteId: row.noteId,
    requesterId: row.requesterId,
    requesterName: row.requester.name,
    requesterEmail: row.requester.email,
    requestedRole: row.requestedRole as CollaboratorRole,
    requestedMembership: row.requestedMembership as CollaboratorMembershipType,
    message: row.message,
    status: row.status as AccessRequestDTO["status"],
    reviewedById: row.reviewedById,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Creates or refreshes a pending access/member request for a user so an owner
 * or co-owner can accept or decline it cleanly.
 */
export async function requestAccessAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    requesterId: string;
    requestedRole: CollaboratorRole;
    requestedMembership: CollaboratorMembershipType;
    message?: string | null;
  },
): Promise<AccessRequestDTO> {
  return withSerializableRetry(prisma, async (tx) => {
    const note = await tx.note.findUnique({
      where: { id: params.noteId },
      select: { id: true, userId: true, deletedAt: true },
    });
    if (!note || note.deletedAt !== null) {
      throw new AcidConflictError("note_not_found", "Document not found.", 404);
    }
    if (note.userId === params.requesterId) {
      throw new AcidConflictError(
        "already_owner",
        "You already own this document.",
        409,
      );
    }

    const row = await tx.accessRequest.upsert({
      where: {
        noteId_requesterId: {
          noteId: params.noteId,
          requesterId: params.requesterId,
        },
      },
      create: {
        noteId: params.noteId,
        requesterId: params.requesterId,
        requestedRole: params.requestedRole,
        requestedMembership: params.requestedMembership,
        message: params.message?.trim() || null,
        status: "PENDING",
      },
      update: {
        requestedRole: params.requestedRole,
        requestedMembership: params.requestedMembership,
        message: params.message?.trim() || null,
        status: "PENDING",
        reviewedById: null,
        reviewedAt: null,
      },
      include: {
        requester: { select: { name: true, email: true } },
      },
    });

    await tx.collabAuditLog.create({
      data: {
        noteId: params.noteId,
        actorId: params.requesterId,
        action: "ACCESS_REQUESTED",
        meta: {
          requestedRole: params.requestedRole,
          requestedMembership: params.requestedMembership,
        },
      },
    });

    return serializeAccessRequest(row);
  });
}

/**
 * Allows the Owner or Co-owner to accept or decline a pending Member / Edit request.
 */
export async function reviewAccessRequestAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    requestId: string;
    reviewerId: string;
    decision: "APPROVE" | "DECLINE";
    grantedRole?: CollaboratorRole;
    grantedMembership?: CollaboratorMembershipType;
    expiresAt?: Date | null;
  },
): Promise<AccessRequestDTO> {
  const now = new Date();
  return withSerializableRetry(prisma, async (tx) => {
    await acquireNoteAdvisoryLock(tx, params.noteId);

    const reqRow = await tx.accessRequest.findUnique({
      where: { id: params.requestId },
      include: {
        note: { select: { id: true, userId: true, deletedAt: true } },
        requester: { select: { name: true, email: true } },
      },
    });

    if (
      !reqRow ||
      reqRow.noteId !== params.noteId ||
      !reqRow.note ||
      reqRow.note.deletedAt !== null
    ) {
      throw new AcidConflictError(
        "request_not_found",
        "Access request not found.",
        404,
      );
    }

    const isPrimaryOwner = reqRow.note.userId === params.reviewerId;
    if (!isPrimaryOwner) {
      const reviewer = await tx.noteCollaborator.findUnique({
        where: {
          noteId_userId: {
            noteId: params.noteId,
            userId: params.reviewerId,
          },
        },
        select: { role: true },
      });
      if (!canManageSharing((reviewer?.role as CollaboratorRole) ?? null)) {
        throw new AcidConflictError(
          "forbidden",
          "Only owners or co-owners can review access requests.",
          403,
        );
      }
    }

    if (params.decision === "APPROVE") {
      const finalRole =
        params.grantedRole ?? (reqRow.requestedRole as CollaboratorRole);
      if (finalRole === "CO_OWNER" && !isPrimaryOwner) {
        throw new AcidConflictError(
          "primary_owner_required",
          "Only the primary owner can approve Co-owner access.",
          403,
        );
      }
      const finalMembership =
        finalRole === "CO_OWNER"
          ? "MEMBER"
          : (params.grantedMembership ??
            (reqRow.requestedMembership as CollaboratorMembershipType));

      await tx.noteCollaborator.upsert({
        where: {
          noteId_userId: {
            noteId: params.noteId,
            userId: reqRow.requesterId,
          },
        },
        create: {
          noteId: params.noteId,
          userId: reqRow.requesterId,
          role: finalRole,
          membershipType: finalMembership,
          invitedById: params.reviewerId,
          expiresAt: params.expiresAt ?? null,
          cursorColor: pickCollaboratorColor(reqRow.requesterId),
          lastSeenAt: now,
        },
        update: {
          role: finalRole,
          membershipType: finalMembership,
          ...(params.expiresAt !== undefined
            ? { expiresAt: params.expiresAt }
            : {}),
          lastSeenAt: now,
        },
      });

      await tx.note.update({
        where: { id: params.noteId },
        data: { updatedAt: now },
      });
    }

    const updated = await tx.accessRequest.update({
      where: { id: reqRow.id },
      data: {
        status: params.decision === "APPROVE" ? "APPROVED" : "DECLINED",
        reviewedById: params.reviewerId,
        reviewedAt: now,
      },
      include: {
        requester: { select: { name: true, email: true } },
      },
    });

    await tx.collabAuditLog.create({
      data: {
        noteId: params.noteId,
        actorId: params.reviewerId,
        action:
          params.decision === "APPROVE"
            ? "REQUEST_APPROVED"
            : "REQUEST_DECLINED",
        meta: {
          requestId: reqRow.id,
          requesterId: reqRow.requesterId,
          grantedRole:
            params.decision === "APPROVE"
              ? (params.grantedRole ?? reqRow.requestedRole)
              : null,
          grantedMembership:
            params.decision === "APPROVE"
              ? (params.grantedMembership ?? reqRow.requestedMembership)
              : null,
        },
      },
    });

    return serializeAccessRequest(updated);
  });
}

/**
 * Transfers primary ownership of a document atomically inside a Serializable
 * advisory-locked transaction, optionally retaining the former owner as CO_OWNER or EDITOR.
 */
export async function transferOwnershipAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    actorId: string;
    newOwnerId: string;
    previousOwnerRole: "CO_OWNER" | "EDITOR";
  },
): Promise<{ newOwnerId: string; previousOwnerRole: "CO_OWNER" | "EDITOR" }> {
  const now = new Date();
  return withSerializableRetry(prisma, async (tx) => {
    await acquireNoteAdvisoryLock(tx, params.noteId);

    const note = await tx.note.findUnique({
      where: { id: params.noteId },
      select: { id: true, userId: true, deletedAt: true },
    });

    if (!note || note.deletedAt !== null) {
      throw new AcidConflictError("note_not_found", "Document not found.", 404);
    }

    if (note.userId !== params.actorId) {
      throw new AcidConflictError(
        "primary_owner_required",
        "Only the primary owner can transfer ownership.",
        403,
      );
    }

    if (params.newOwnerId === params.actorId) {
      throw new AcidConflictError(
        "invalid_target",
        "You are already the primary owner of this document.",
        400,
      );
    }

    const targetUser = await tx.user.findUnique({
      where: { id: params.newOwnerId },
      select: { id: true, name: true, email: true },
    });
    if (!targetUser) {
      throw new AcidConflictError("user_not_found", "Target user not found.", 404);
    }

    await tx.noteCollaborator.deleteMany({
      where: { noteId: params.noteId, userId: params.newOwnerId },
    });

    await tx.noteCollaborator.upsert({
      where: {
        noteId_userId: {
          noteId: params.noteId,
          userId: params.actorId,
        },
      },
      create: {
        noteId: params.noteId,
        userId: params.actorId,
        role: params.previousOwnerRole,
        membershipType: "MEMBER",
        invitedById: params.newOwnerId,
        cursorColor: pickCollaboratorColor(params.actorId),
        lastSeenAt: now,
      },
      update: {
        role: params.previousOwnerRole,
        membershipType: "MEMBER",
        lastSeenAt: now,
      },
    });

    await tx.note.update({
      where: { id: params.noteId },
      data: {
        userId: params.newOwnerId,
        updatedAt: now,
      },
    });

    await tx.collabAuditLog.create({
      data: {
        noteId: params.noteId,
        actorId: params.actorId,
        action: "OWNERSHIP_TRANSFERRED",
        meta: {
          fromUserId: params.actorId,
          toUserId: params.newOwnerId,
          toUserName: targetUser.name,
          previousOwnerRole: params.previousOwnerRole,
        },
      },
    });

    return {
      newOwnerId: params.newOwnerId,
      previousOwnerRole: params.previousOwnerRole,
    };
  });
}

/**
 * Loads merged Yjs binary state (snapshot + uncompacted update log) cleanly.
 * Uses direct read queries (no `$transaction` / advisory lock) so it works
 * identically with both `PrismaNeon` and stateless `PrismaNeonHttp`.
 */
export async function loadMergedCollabStateAcid(
  prisma: PrismaClient,
  noteId: string,
): Promise<{
  mergedUpdate: Uint8Array | null;
  stateVector: Uint8Array | null;
  lastUpdateId: string;
}> {
  const [snapshot, logs] = await Promise.all([
    prisma.collabDocState.findUnique({
      where: { noteId },
    }),
    prisma.collabUpdateLog.findMany({
      where: { noteId },
      orderBy: { id: "asc" },
    }),
  ]);

  if (!snapshot && logs.length === 0) {
    return {
      mergedUpdate: null,
      stateVector: null,
      lastUpdateId: "0",
    };
  }

  const chunks: Uint8Array[] = [];
  if (snapshot?.yjsState) {
    chunks.push(new Uint8Array(snapshot.yjsState));
  }
  for (const row of logs) {
    chunks.push(new Uint8Array(row.update));
  }

  const mergedUpdate =
    chunks.length === 1 ? chunks[0] : Y.mergeUpdates(chunks);
  const stateVector = Y.encodeStateVectorFromUpdate(mergedUpdate);
  const lastId = logs.length > 0 ? logs[logs.length - 1].id.toString() : "0";

  return {
    mergedUpdate,
    stateVector,
    lastUpdateId: lastId,
  };
}

/**
 * Loads and merges only incremental Yjs updates newer than `sinceLogId`,
 * avoiding full snapshot reads/merges during active SSE streaming.
 */
export async function loadIncrementalCollabUpdatesAcid(
  prisma: PrismaClient,
  noteId: string,
  sinceLogId: bigint,
): Promise<{
  mergedUpdate: Uint8Array | null;
  lastUpdateId: string;
}> {
  const logs = await prisma.collabUpdateLog.findMany({
    where: { noteId, id: { gt: sinceLogId } },
    orderBy: { id: "asc" },
  });

  if (logs.length === 0) {
    return {
      mergedUpdate: null,
      lastUpdateId: sinceLogId.toString(),
    };
  }

  const chunks = logs.map((row) => new Uint8Array(row.update));
  const mergedUpdate =
    chunks.length === 1 ? chunks[0] : Y.mergeUpdates(chunks);
  const lastUpdateId = logs[logs.length - 1].id.toString();

  return {
    mergedUpdate,
    lastUpdateId,
  };
}

/**
 * Cold-bootstraps CollabDocState exactly once using an advisory lock if no
 * collaborative binary state exists yet for an existing single-user document.
 */
export async function bootstrapCollabDocOnceAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    actorId: string | null;
    initialUpdate: Uint8Array;
  },
): Promise<{ bootstrapped: boolean }> {
  return prisma.$transaction(async (tx) => {
    await acquireNoteAdvisoryLock(tx, params.noteId);

    const [existingState, existingLogCount] = await Promise.all([
      tx.collabDocState.findUnique({
        where: { noteId: params.noteId },
        select: { noteId: true },
      }),
      tx.collabUpdateLog.count({
        where: { noteId: params.noteId },
      }),
    ]);

    if (existingState || existingLogCount > 0) {
      return { bootstrapped: false };
    }

    const stateVector = Y.encodeStateVectorFromUpdate(params.initialUpdate);
    await tx.collabDocState.create({
      data: {
        noteId: params.noteId,
        yjsState: toPrismaBytes(params.initialUpdate),
        stateVector: toPrismaBytes(stateVector),
        snapshotVersion: 1,
      },
    });

    if (params.actorId) {
      await tx.collabAuditLog.create({
        data: {
          noteId: params.noteId,
          actorId: params.actorId,
          action: "COLLAB_BOOTSTRAPPED",
        },
      });
    }

    return { bootstrapped: true };
  });
}

/**
 * Appends a Yjs CRDT binary delta inside a per-document Postgres advisory lock,
 * updates projected Note fields atomically, and compacts trailing logs once they
 * exceed compactThreshold.
 */
export async function appendYjsUpdateAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    actorId: string | null;
    update: Uint8Array;
    projected?: ProjectedNoteFields;
    compactThreshold?: number;
  },
): Promise<{
  logId: string;
  compacted: boolean;
  serverUpdatedAt: string;
}> {
  const threshold = params.compactThreshold ?? 40;
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      await acquireNoteAdvisoryLock(tx, params.noteId);

      let logId = "0";
      if (params.update.byteLength > 0) {
        const logRow = await tx.collabUpdateLog.create({
          data: {
            noteId: params.noteId,
            actorId: params.actorId,
            update: toPrismaBytes(params.update),
          },
          select: { id: true },
        });
        logId = logRow.id.toString();
      }

      const notePatch: Prisma.NoteUpdateInput = {
        updatedAt: now,
        ...(params.actorId ? { lastEditedById: params.actorId } : {}),
        ...(params.projected?.title !== undefined
          ? { title: params.projected.title }
          : {}),
        ...(params.projected?.content !== undefined
          ? { content: params.projected.content }
          : {}),
        ...(params.projected?.sketchbookData !== undefined
          ? { sketchbookData: params.projected.sketchbookData }
          : {}),
        ...(params.projected?.icon !== undefined
          ? { icon: params.projected.icon }
          : {}),
        ...(params.projected?.cover !== undefined
          ? { cover: params.projected.cover }
          : {}),
      };

      const updatedNote = await tx.note.update({
        where: { id: params.noteId },
        data: notePatch,
        select: { serverUpdatedAt: true },
      });

      let compacted = false;
      const logCount = await tx.collabUpdateLog.count({
        where: { noteId: params.noteId },
      });

      if (logCount >= threshold) {
        const [snapshot, allLogs] = await Promise.all([
          tx.collabDocState.findUnique({ where: { noteId: params.noteId } }),
          tx.collabUpdateLog.findMany({
            where: { noteId: params.noteId },
            orderBy: { id: "asc" },
          }),
        ]);

        const chunks: Uint8Array[] = [];
        if (snapshot?.yjsState) {
          chunks.push(new Uint8Array(snapshot.yjsState));
        }
        for (const row of allLogs) {
          chunks.push(new Uint8Array(row.update));
        }

        if (chunks.length > 0) {
          const merged =
            chunks.length === 1 ? chunks[0] : Y.mergeUpdates(chunks);
          const sv = Y.encodeStateVectorFromUpdate(merged);

          await tx.collabDocState.upsert({
            where: { noteId: params.noteId },
            create: {
              noteId: params.noteId,
              yjsState: toPrismaBytes(merged),
              stateVector: toPrismaBytes(sv),
              snapshotVersion: 1,
            },
            update: {
              yjsState: toPrismaBytes(merged),
              stateVector: toPrismaBytes(sv),
              snapshotVersion: { increment: 1 },
            },
          });

          const maxCompactedId = allLogs[allLogs.length - 1]?.id;
          if (maxCompactedId !== undefined) {
            await tx.collabUpdateLog.deleteMany({
              where: {
                noteId: params.noteId,
                id: { lte: maxCompactedId },
              },
            });
          }
          compacted = true;
        }
      }

      return {
        logId,
        compacted,
        serverUpdatedAt: updatedNote.serverUpdatedAt.toISOString(),
      };
    },
    { maxWait: 5000, timeout: 10000 },
  );
}

function serializeMessage(row: {
  id: string;
  noteId: string;
  threadRootId: string | null;
  authorId: string;
  author: { name: string; email: string };
  body: string;
  anchorType: string;
  anchorData: Prisma.JsonValue | null;
  mentions: string[];
  status: string;
  resolvedById: string | null;
  resolvedAt: Date | null;
  seq: number;
  clientMutationId: string;
  version: number;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): CollabMessageDTO {
  return {
    id: row.id,
    noteId: row.noteId,
    threadRootId: row.threadRootId,
    authorId: row.authorId,
    authorName: row.author.name,
    authorEmail: row.author.email,
    body: row.deletedAt ? "[Message deleted]" : row.body,
    anchorType: row.anchorType as CollabAnchorType,
    anchorData:
      row.anchorData && typeof row.anchorData === "object"
        ? (row.anchorData as unknown as CollabAnchorData)
        : null,
    mentions: row.mentions ?? [],
    status: row.status as CollabThreadStatus,
    resolvedById: row.resolvedById,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    seq: row.seq,
    clientMutationId: row.clientMutationId,
    version: row.version,
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Creates a chat message or anchored comment thread inside an ACID transaction:
 * deduplicated by (noteId, authorId, clientMutationId) with atomic per-note chatSeq.
 */
export async function createCollabMessageAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    authorId: string;
    body: string;
    threadRootId?: string | null;
    anchorType?: CollabAnchorType;
    anchorData?: CollabAnchorData | null;
    mentions?: string[];
    clientMutationId: string;
  },
): Promise<{ message: CollabMessageDTO; deduplicated: boolean }> {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.collabMessage.findUnique({
      where: {
        noteId_authorId_clientMutationId: {
          noteId: params.noteId,
          authorId: params.authorId,
          clientMutationId: params.clientMutationId,
        },
      },
      include: {
        author: { select: { name: true, email: true } },
      },
    });

    if (existing) {
      return {
        message: serializeMessage(existing),
        deduplicated: true,
      };
    }

    const updatedNote = await tx.note.update({
      where: { id: params.noteId },
      data: {
        chatSeq: { increment: 1 },
        lastChatAt: now,
      },
      select: { chatSeq: true },
    });

    const created = await tx.collabMessage.create({
      data: {
        noteId: params.noteId,
        threadRootId: params.threadRootId ?? null,
        authorId: params.authorId,
        body: params.body,
        anchorType: params.anchorType ?? "PAGE",
        anchorData: (params.anchorData ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
        mentions: params.mentions ?? [],
        status: "OPEN",
        seq: updatedNote.chatSeq,
        clientMutationId: params.clientMutationId,
        version: 1,
      },
      include: {
        author: { select: { name: true, email: true } },
      },
    });

    return {
      message: serializeMessage(created),
      deduplicated: false,
    };
  });
}

/**
 * Updates a chat message body, resolves/reopens a thread, or soft-deletes using
 * Optimistic Concurrency Control (version check -> 409 Conflict on stale write).
 */
export async function updateCollabMessageAcid(
  prisma: PrismaClient,
  params: {
    noteId: string;
    messageId: string;
    actorId: string;
    role: CollaboratorRole;
    expectedVersion: number;
    body?: string;
    status?: CollabThreadStatus;
    softDelete?: boolean;
  },
): Promise<CollabMessageDTO> {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.collabMessage.findFirst({
      where: {
        id: params.messageId,
        noteId: params.noteId,
      },
      select: {
        id: true,
        authorId: true,
        version: true,
        deletedAt: true,
      },
    });

    if (!existing) {
      throw new AcidConflictError(
        "message_not_found",
        "Message or thread not found.",
        404,
      );
    }

    if (
      (params.body !== undefined || params.softDelete) &&
      existing.authorId !== params.actorId &&
      params.role !== "OWNER"
    ) {
      throw new AcidConflictError(
        "forbidden",
        "Only the author or document owner can edit or delete this message.",
        403,
      );
    }

    const updatedNote = await tx.note.update({
      where: { id: params.noteId },
      data: {
        chatSeq: { increment: 1 },
        lastChatAt: now,
      },
      select: { chatSeq: true },
    });

    const data: Prisma.CollabMessageUpdateManyMutationInput = {
      version: { increment: 1 },
      seq: updatedNote.chatSeq,
      ...(params.body !== undefined
        ? { body: params.body, editedAt: now }
        : {}),
      ...(params.softDelete ? { deletedAt: now } : {}),
      ...(params.status === "RESOLVED"
        ? { status: "RESOLVED", resolvedById: params.actorId, resolvedAt: now }
        : {}),
      ...(params.status === "OPEN"
        ? { status: "OPEN", resolvedById: null, resolvedAt: null }
        : {}),
    };

    const result = await tx.collabMessage.updateMany({
      where: {
        id: params.messageId,
        noteId: params.noteId,
        version: params.expectedVersion,
      },
      data,
    });

    if (result.count === 0) {
      throw new AcidConflictError(
        "version_conflict",
        "This message was updated by another collaborator. Refreshing latest state.",
        409,
      );
    }

    if (params.status !== undefined) {
      await tx.collabAuditLog.create({
        data: {
          noteId: params.noteId,
          actorId: params.actorId,
          action:
            params.status === "RESOLVED"
              ? "THREAD_RESOLVED"
              : "THREAD_REOPENED",
          meta: { messageId: params.messageId },
        },
      });
    }

    const refreshed = await tx.collabMessage.findUniqueOrThrow({
      where: { id: params.messageId },
      include: {
        author: { select: { name: true, email: true } },
      },
    });

    return serializeMessage(refreshed);
  });
}

export async function listCollabMessagesAcid(
  prisma: PrismaClient,
  noteId: string,
  sinceSeq = 0,
): Promise<{ messages: CollabMessageDTO[]; chatSeq: number }> {
  const [noteRow, rows] = await Promise.all([
    prisma.note.findUnique({
      where: { id: noteId },
      select: { chatSeq: true },
    }),
    prisma.collabMessage.findMany({
      where: {
        noteId,
        seq: { gt: sinceSeq },
      },
      orderBy: { seq: "asc" },
      include: {
        author: { select: { name: true, email: true } },
      },
    }),
  ]);

  return {
    messages: rows.map(serializeMessage),
    chatSeq: noteRow?.chatSeq ?? 0,
  };
}

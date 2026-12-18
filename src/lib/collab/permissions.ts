import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  ROLE_RANK,
  canComment,
  canEdit,
  canManageSharing,
  canRead,
  isPrimaryOwnerRole,
  maxRole,
  type CollaboratorMembershipType,
  type CollaboratorRole,
  type LinkSharePolicy,
} from "./types";

export {
  ROLE_RANK,
  canComment,
  canEdit,
  canManageSharing,
  canRead,
  isPrimaryOwnerRole,
  maxRole,
};

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateOpaqueToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function linkPolicyToRole(
  policy: LinkSharePolicy,
  isAuthenticated: boolean,
): CollaboratorRole | null {
  if (policy === "PRIVATE") return null;
  if (policy === "VIEW") return "VIEWER";
  if (!isAuthenticated) {
    // Anonymous link visitors remain strictly read-only so authorship & ACID audit logs remain authenticated.
    return "VIEWER";
  }
  if (policy === "COMMENT") return "COMMENTER";
  if (policy === "EDIT") return "EDITOR";
  return null;
}

export interface EffectiveAccessResult {
  exists: boolean;
  role: CollaboratorRole | null;
  isPrimaryOwner: boolean;
  membershipType: CollaboratorMembershipType | null;
  canReshare: boolean;
  isLocked: boolean;
  isPublic: boolean;
  sharePolicy: LinkSharePolicy;
  publicAllowComments: boolean;
  publicAllowCopy: boolean;
  isSharedOrPublic: boolean;
  rootOwnerId: string | null;
  inheritedFromNoteId: string | null;
}

export function canModifyContent(access: EffectiveAccessResult): boolean {
  return (
    canEdit(access.role) &&
    (!access.isLocked || canManageSharing(access.role))
  );
}

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Resolves a user's highest effective role on a note across:
 * 1) Primary Ownership / Co-Ownership, 2) Explicit NoteCollaborator (with expiry),
 * 3) Collection/Folder collaboration & privacy, 4) Parent hierarchy inheritance,
 * and 5) Matching share-link or active public policy.
 */
export async function resolveEffectiveRole(
  db: DbClient,
  noteId: string,
  userId: string | null,
  shareToken?: string | null,
): Promise<EffectiveAccessResult> {
  const visited = new Set<string>();
  let cursorId: string | null = noteId;
  let noteExists = false;
  let rootOwnerId: string | null = null;
  let bestRole: CollaboratorRole | null = null;
  let bestMembershipType: CollaboratorMembershipType | null = null;
  let bestCanReshare = false;
  let inheritedFromNoteId: string | null = null;

  let rootIsLocked = false;
  let rootIsPublic = false;
  let rootSharePolicy: LinkSharePolicy = "PRIVATE";
  let rootPublicAllowComments = true;
  let rootPublicAllowCopy = true;
  let rootHasCollaborators = false;
  let rootFolderSharedOrPublic = false;

  const now = new Date();
  const tokenHash = shareToken ? await sha256Hex(shareToken) : null;

  for (let depth = 0; depth < 20 && cursorId; depth++) {
    if (visited.has(cursorId)) break;
    visited.add(cursorId);

    const noteRow: {
      id: string;
      userId: string;
      folderId?: string | null;
      parentId: string | null;
      deletedAt: Date | null;
      sharePolicy: LinkSharePolicy;
      shareTokenHash: string | null;
      isPublic?: boolean;
      publicAllowComments?: boolean;
      publicAllowCopy?: boolean;
      publicExpiresAt?: Date | null;
      isLocked?: boolean;
    } | null = await db.note.findUnique({
      where: { id: cursorId },
      select: {
        id: true,
        userId: true,
        folderId: true,
        parentId: true,
        deletedAt: true,
        sharePolicy: true,
        shareTokenHash: true,
        isPublic: true,
        publicAllowComments: true,
        publicAllowCopy: true,
        publicExpiresAt: true,
        isLocked: true,
      },
    });

    if (!noteRow || noteRow.deletedAt !== null) {
      if (depth === 0) {
        return {
          exists: false,
          role: null,
          isPrimaryOwner: false,
          membershipType: null,
          canReshare: false,
          isLocked: false,
          isPublic: false,
          sharePolicy: "PRIVATE",
          publicAllowComments: true,
          publicAllowCopy: true,
          isSharedOrPublic: false,
          rootOwnerId: null,
          inheritedFromNoteId: null,
        };
      }
      break;
    }

    const linkExpired =
      Boolean(noteRow.publicExpiresAt) &&
      noteRow.publicExpiresAt!.getTime() <= now.getTime();
    const activeSharePolicy: LinkSharePolicy = linkExpired
      ? "PRIVATE"
      : noteRow.sharePolicy;
    const activeIsPublic = Boolean(noteRow.isPublic) && !linkExpired;

    const collabDelegate = db.noteCollaborator as unknown as {
      findUnique: typeof db.noteCollaborator.findUnique;
      count?: typeof db.noteCollaborator.count;
    };

    if (depth === 0) {
      noteExists = true;
      rootOwnerId = noteRow.userId;
      rootIsLocked = Boolean(noteRow.isLocked);
      rootIsPublic = activeIsPublic;
      rootSharePolicy = activeSharePolicy;
      rootPublicAllowComments = noteRow.publicAllowComments ?? true;
      rootPublicAllowCopy = noteRow.publicAllowCopy ?? true;

      if (typeof collabDelegate.count === "function") {
        const activeCount = await collabDelegate.count({
          where: {
            noteId: noteRow.id,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        });
        rootHasCollaborators = activeCount > 0;
      }

      if (noteRow.folderId) {
        const folderDelegate = (db as unknown as {
          folder?: typeof db.folder;
          folderCollaborator?: typeof db.folderCollaborator;
        }).folder;
        const folderCollabDelegate = (db as unknown as {
          folderCollaborator?: typeof db.folderCollaborator;
        }).folderCollaborator;

        if (folderDelegate && typeof folderDelegate.findUnique === "function") {
          const folderRow = await folderDelegate.findUnique({
            where: { id: noteRow.folderId },
            select: {
              id: true,
              userId: true,
              isPrivate: true,
              sharePolicy: true,
              isPublic: true,
              deletedAt: true,
            },
          });
          if (folderRow && folderRow.deletedAt === null) {
            if (
              !folderRow.isPrivate ||
              folderRow.isPublic ||
              folderRow.sharePolicy !== "PRIVATE"
            ) {
              rootFolderSharedOrPublic = true;
            }
            if (
              folderRow.isPublic &&
              folderRow.sharePolicy !== "PRIVATE"
            ) {
              const pubRole = linkPolicyToRole(
                folderRow.sharePolicy as LinkSharePolicy,
                Boolean(userId),
              );
              const nextBest = maxRole(bestRole, pubRole);
              if (nextBest !== bestRole) {
                bestRole = nextBest;
              }
            }
            if (
              userId &&
              folderCollabDelegate &&
              typeof folderCollabDelegate.findUnique === "function"
            ) {
              const fc = await folderCollabDelegate.findUnique({
                where: {
                  folderId_userId: {
                    folderId: folderRow.id,
                    userId,
                  },
                },
                select: { role: true, membershipType: true },
              });
              if (fc) {
                rootFolderSharedOrPublic = true;
                const nextBest = maxRole(bestRole, fc.role as CollaboratorRole);
                if (nextBest !== bestRole) {
                  bestRole = nextBest;
                  bestMembershipType =
                    (fc.membershipType as CollaboratorMembershipType) ?? "MEMBER";
                }
              }
            }
          }
        }
      }
    }

    if (userId && noteRow.userId === userId) {
      const isSharedOrPublic = Boolean(
        rootHasCollaborators ||
          rootIsPublic ||
          rootSharePolicy !== "PRIVATE" ||
          rootFolderSharedOrPublic ||
          depth > 0,
      );
      return {
        exists: true,
        role: "OWNER",
        isPrimaryOwner: depth === 0,
        membershipType: "MEMBER",
        canReshare: true,
        isLocked: rootIsLocked,
        isPublic: rootIsPublic,
        sharePolicy: rootSharePolicy,
        publicAllowComments: rootPublicAllowComments,
        publicAllowCopy: rootPublicAllowCopy,
        isSharedOrPublic,
        rootOwnerId: rootOwnerId ?? noteRow.userId,
        inheritedFromNoteId: depth === 0 ? null : noteRow.id,
      };
    }

    if (userId) {
      const member = (await collabDelegate.findUnique({
        where: {
          noteId_userId: {
            noteId: noteRow.id,
            userId,
          },
        },
        select: {
          role: true,
          membershipType: true,
          canReshare: true,
          expiresAt: true,
        },
      })) as {
        role: string;
        membershipType?: string;
        canReshare?: boolean;
        expiresAt?: Date | null;
      } | null;

      const memberActive =
        member &&
        (!member.expiresAt || member.expiresAt.getTime() > now.getTime());

      if (memberActive) {
        const nextBest = maxRole(bestRole, member.role as CollaboratorRole);
        if (nextBest !== bestRole) {
          bestRole = nextBest;
          bestMembershipType =
            (member.membershipType as CollaboratorMembershipType) ?? "GUEST";
          bestCanReshare =
            Boolean(member.canReshare) ||
            canManageSharing(member.role as CollaboratorRole);
          inheritedFromNoteId = depth === 0 ? null : noteRow.id;
        }
      }
    }

    if (
      activeSharePolicy !== "PRIVATE" &&
      (activeIsPublic ||
        (tokenHash &&
          noteRow.shareTokenHash &&
          noteRow.shareTokenHash === tokenHash))
    ) {
      const policyRole = linkPolicyToRole(activeSharePolicy, Boolean(userId));
      const nextBest = maxRole(bestRole, policyRole);
      if (nextBest !== bestRole) {
        bestRole = nextBest;
        bestMembershipType = bestMembershipType ?? (userId ? "GUEST" : null);
        inheritedFromNoteId = depth === 0 ? null : noteRow.id;
      }
    }

    cursorId = noteRow.parentId;
  }

  const isSharedOrPublic = Boolean(
    rootHasCollaborators ||
      rootIsPublic ||
      rootSharePolicy !== "PRIVATE" ||
      rootFolderSharedOrPublic ||
      inheritedFromNoteId !== null ||
      (bestRole !== null && rootOwnerId !== userId),
  );

  return {
    exists: noteExists,
    role: bestRole,
    isPrimaryOwner: false,
    membershipType: bestMembershipType,
    canReshare: bestCanReshare || canManageSharing(bestRole),
    isLocked: rootIsLocked,
    isPublic: rootIsPublic,
    sharePolicy: rootSharePolicy,
    publicAllowComments: rootPublicAllowComments,
    publicAllowCopy: rootPublicAllowCopy,
    isSharedOrPublic,
    rootOwnerId,
    inheritedFromNoteId,
  };
}

function isRetryableSerializationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string }).code;
  if (code === "P2034" || code === "40001") return true;
  const message =
    error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("could not serialize access") ||
    message.includes("deadlock detected")
  );
}

/**
 * Runs a Prisma Serializable ACID transaction with bounded jittered retries
 * for serialization / deadlock errors (PostgreSQL 40001 / Prisma P2034).
 */
export async function withSerializableRetry<T>(
  prisma: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 10000,
      });
    } catch (error) {
      lastError = error;
      if (!isRetryableSerializationError(error) || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, 25 * attempt + Math.floor(Math.random() * 25)),
      );
    }
  }
  throw lastError;
}

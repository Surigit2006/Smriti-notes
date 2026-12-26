import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  AcidConflictError,
  acceptShareInviteAcid,
  appendYjsUpdateAcid,
  createCollabMessageAcid,
  loadIncrementalCollabUpdatesAcid,
  loadMergedCollabStateAcid,
  mutateCollaboratorAcid,
  transferOwnershipAcid,
  updateCollabMessageAcid,
} from "../acidPersistence";
import {
  canComment,
  canEdit,
  canManageSharing,
  canModifyContent,
  resolveEffectiveRole,
  sha256Hex,
  withSerializableRetry,
} from "../permissions";

describe("ACID persistence, RBAC permissions, and concurrency controls", () => {
  it("retries Serializable transactions on PostgreSQL serialization failures (40001 / P2034)", async () => {
    let attempts = 0;
    const fakePrisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<string>) => {
        attempts += 1;
        if (attempts < 3) {
          const err = new Error("could not serialize access due to concurrent update");
          (err as { code?: string }).code = "40001";
          throw err;
        }
        return fn({});
      }),
    } as unknown as PrismaClient;

    const result = await withSerializableRetry(fakePrisma, async () => "ok");
    expect(result).toBe("ok");
    expect(attempts).toBe(3);
  });

  it("enforces single-use ShareInvite limit under Serializable redemption", async () => {
    const token = "secret-invite-token";
    const tokenHash = await sha256Hex(token);
    const inviteState = {
      id: "inv-1",
      noteId: "note-1",
      tokenHash,
      role: "EDITOR",
      inviterId: "owner-1",
      maxUses: 1,
      usedCount: 0,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null as Date | null,
      note: { id: "note-1", userId: "owner-1", deletedAt: null },
    };

    const tx = {
      shareInvite: {
        findUnique: vi.fn(async () => ({ ...inviteState })),
        update: vi.fn(async () => {
          inviteState.usedCount += 1;
          return { ...inviteState };
        }),
      },
      noteCollaborator: {
        findUnique: vi.fn(async () => null),
        upsert: vi.fn(async () => ({ id: "mc-1" })),
      },
      note: {
        update: vi.fn(async () => ({})),
      },
      collabAuditLog: {
        create: vi.fn(async () => ({ id: "audit-1" })),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (arg: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaClient;

    const first = await acceptShareInviteAcid(prisma, {
      token,
      userId: "user-2",
    });
    expect(first).toEqual({
      status: "ACCEPTED",
      noteId: "note-1",
      role: "EDITOR",
      membershipType: "GUEST",
    });
    expect(inviteState.usedCount).toBe(1);

    await expect(
      acceptShareInviteAcid(prisma, { token, userId: "user-3" }),
    ).rejects.toMatchObject({
      code: "invite_exhausted",
      status: 409,
    });
  });

  it("enforces Owner Invariant (cannot remove or downgrade workspace owner)", async () => {
    const tx = {
      $queryRaw: vi.fn(async () => []),
      note: {
        findUnique: vi.fn(async () => ({
          id: "note-1",
          userId: "owner-1",
          deletedAt: null,
        })),
      },
      noteCollaborator: {
        findUnique: vi.fn(),
        delete: vi.fn(),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (arg: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaClient;

    await expect(
      mutateCollaboratorAcid(prisma, {
        noteId: "note-1",
        actorId: "owner-1",
        targetUserId: "owner-1",
        action: "remove",
      }),
    ).rejects.toMatchObject({
      code: "last_owner_invariant",
      status: 409,
    });
  });

  it("appends Yjs updates under pg_advisory_xact_lock and compacts snapshots atomically", async () => {
    const doc = new Y.Doc();
    doc.getMap("doc-meta").set("title", "Before");
    const u1 = Y.encodeStateAsUpdate(doc);
    doc.getMap("doc-meta").set("title", "After");
    const u2 = Y.encodeStateAsUpdate(doc);

    let executedAdvisoryLock = false;
    const deletedLogIds: bigint[] = [];
    let upsertedSnapshotBytes: Uint8Array | null = null;

    const tx = {
      $executeRaw: vi.fn(async () => {
        executedAdvisoryLock = true;
        return 1;
      }),
      collabUpdateLog: {
        create: vi.fn(async () => ({ id: BigInt(40) })),
        count: vi.fn(async () => 40),
        findMany: vi.fn(async () => [
          { id: BigInt(39), update: u1 },
          { id: BigInt(40), update: u2 },
        ]),
        deleteMany: vi.fn(
          async (args: { where: { id: { lte: bigint } } }) => {
            deletedLogIds.push(args.where.id.lte);
            return { count: 2 };
          },
        ),
      },
      note: {
        update: vi.fn(async () => ({
          serverUpdatedAt: new Date("2026-12-18T10:00:00Z"),
        })),
      },
      collabDocState: {
        findUnique: vi.fn(async () => null),
        upsert: vi.fn(
          async (args: { create: { yjsState: Uint8Array } }) => {
            upsertedSnapshotBytes = args.create.yjsState;
            return { noteId: "note-1" };
          },
        ),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (arg: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaClient;

    const result = await appendYjsUpdateAcid(prisma, {
      noteId: "note-1",
      actorId: "user-1",
      update: u2,
      projected: { title: "After" },
      compactThreshold: 40,
    });

    expect(executedAdvisoryLock).toBe(true);
    expect(result.compacted).toBe(true);
    expect(deletedLogIds).toEqual([BigInt(40)]);
    expect(upsertedSnapshotBytes).not.toBeNull();

    const restored = new Y.Doc();
    Y.applyUpdate(restored, upsertedSnapshotBytes!);
    expect(restored.getMap("doc-meta").get("title")).toBe("After");
  });

  it("deduplicates chat messages via idempotency key and enforces OCC version on edits", async () => {
    const existingMsg = {
      id: "msg-1",
      noteId: "note-1",
      threadRootId: null,
      authorId: "user-1",
      author: { name: "Alice", email: "alice@example.com" },
      body: "Hello team",
      anchorType: "PAGE",
      anchorData: null,
      mentions: [],
      status: "OPEN",
      resolvedById: null,
      resolvedAt: null,
      seq: 7,
      clientMutationId: "mut-1",
      version: 1,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-18T10:00:00Z"),
      updatedAt: new Date("2026-12-18T10:00:00Z"),
    };

    const tx = {
      collabMessage: {
        findUnique: vi.fn(async () => existingMsg),
        findFirst: vi.fn(async () => ({
          id: "msg-1",
          authorId: "user-1",
          version: 2,
          deletedAt: null,
        })),
        updateMany: vi.fn(async () => ({ count: 0 })),
      },
      note: {
        update: vi.fn(async () => ({ chatSeq: 8 })),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (arg: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaClient;

    const deduped = await createCollabMessageAcid(prisma, {
      noteId: "note-1",
      authorId: "user-1",
      body: "Hello team",
      clientMutationId: "mut-1",
    });

    expect(deduped.deduplicated).toBe(true);
    expect(deduped.message.seq).toBe(7);

    await expect(
      updateCollabMessageAcid(prisma, {
        noteId: "note-1",
        messageId: "msg-1",
        actorId: "user-1",
        role: "EDITOR",
        expectedVersion: 1,
        status: "RESOLVED",
      }),
    ).rejects.toBeInstanceOf(AcidConflictError);
  });

  it("resolves hierarchical permissions and clamps anonymous link access to VIEWER", async () => {
    const shareToken = "public-link-token";
    const tokenHash = await sha256Hex(shareToken);

    const db = {
      note: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          if (where.id === "child-note") {
            return {
              id: "child-note",
              userId: "owner-1",
              parentId: "parent-note",
              deletedAt: null,
              sharePolicy: "PRIVATE",
              shareTokenHash: null,
            };
          }
          if (where.id === "parent-note") {
            return {
              id: "parent-note",
              userId: "owner-1",
              parentId: null,
              deletedAt: null,
              sharePolicy: "EDIT",
              shareTokenHash: tokenHash,
            };
          }
          return null;
        }),
      },
      noteCollaborator: {
        findUnique: vi.fn(async ({ where }: { where: { noteId_userId: { noteId: string; userId: string } } }) => {
          if (
            where.noteId_userId.noteId === "parent-note" &&
            where.noteId_userId.userId === "collab-1"
          ) {
            return { role: "COMMENTER" };
          }
          return null;
        }),
      },
    } as unknown as PrismaClient;

    const collabAccess = await resolveEffectiveRole(db, "child-note", "collab-1");
    expect(collabAccess.role).toBe("COMMENTER");
    expect(collabAccess.inheritedFromNoteId).toBe("parent-note");
    expect(canComment(collabAccess.role)).toBe(true);
    expect(canEdit(collabAccess.role)).toBe(false);

    // Anonymous share-link access on EDIT policy stays strictly VIEWER
    const anonAccess = await resolveEffectiveRole(db, "child-note", null, shareToken);
    expect(anonAccess.role).toBe("VIEWER");
    expect(canEdit(anonAccess.role)).toBe(false);
    expect(canComment(anonAccess.role)).toBe(false);

    // Signed-in user with EDIT link token gets EDITOR
    const signedInLinkAccess = await resolveEffectiveRole(db, "child-note", "user-signed", shareToken);
    expect(signedInLinkAccess.role).toBe("EDITOR");
  });

  it("enforces Member invite owner-approval queue, guest expiry, lock, and Co-Owner / Ownership Transfer", async () => {
    const token = "member-invite-token";
    const tokenHash = await sha256Hex(token);

    const upsertedRequests: unknown[] = [];
    const tx = {
      $executeRaw: vi.fn(async () => 1),
      shareInvite: {
        findUnique: vi.fn(async () => ({
          id: "inv-member",
          noteId: "note-1",
          tokenHash,
          role: "EDITOR",
          membershipType: "MEMBER",
          requireApproval: true,
          inviterId: "owner-1",
          maxUses: 5,
          usedCount: 0,
          expiresAt: new Date(Date.now() + 86_400_000),
          revokedAt: null,
          note: {
            id: "note-1",
            userId: "owner-1",
            deletedAt: null,
            requireMemberApproval: true,
          },
        })),
        update: vi.fn(async () => ({})),
      },
      noteCollaborator: {
        findUnique: vi.fn(async () => null),
        deleteMany: vi.fn(async () => ({ count: 0 })),
        upsert: vi.fn(async () => ({})),
      },
      accessRequest: {
        upsert: vi.fn(async (arg: unknown) => {
          upsertedRequests.push(arg);
          return arg;
        }),
      },
      note: {
        findUnique: vi.fn(async () => ({
          id: "note-1",
          userId: "owner-1",
          deletedAt: null,
        })),
        update: vi.fn(async () => ({})),
      },
      user: {
        findUnique: vi.fn(async () => ({
          id: "member-2",
          name: "Sam Member",
          email: "sam@example.com",
        })),
      },
      collabAuditLog: { create: vi.fn(async () => ({})) },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (arg: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaClient;

    const pendingRes = await acceptShareInviteAcid(prisma, {
      token,
      userId: "member-2",
    });
    expect(pendingRes.status).toBe("PENDING_APPROVAL");
    expect(upsertedRequests).toHaveLength(1);

    const xfer = await transferOwnershipAcid(prisma, {
      noteId: "note-1",
      actorId: "owner-1",
      newOwnerId: "member-2",
      previousOwnerRole: "CO_OWNER",
    });
    expect(xfer.newOwnerId).toBe("member-2");
    expect(xfer.previousOwnerRole).toBe("CO_OWNER");

    const lockedEditor = {
      exists: true,
      role: "EDITOR" as const,
      isPrimaryOwner: false,
      membershipType: "MEMBER" as const,
      canReshare: false,
      isLocked: true,
      isPublic: false,
      sharePolicy: "PRIVATE" as const,
      publicAllowComments: true,
      publicAllowCopy: true,
      isSharedOrPublic: true,
      rootOwnerId: "owner-1",
      inheritedFromNoteId: null,
    };
    expect(canModifyContent(lockedEditor)).toBe(false);
    expect(canManageSharing("CO_OWNER")).toBe(true);
    expect(
      canModifyContent({ ...lockedEditor, role: "CO_OWNER" }),
    ).toBe(true);

    const expiredDb = {
      note: {
        findUnique: vi.fn(async () => ({
          id: "note-exp",
          userId: "owner-1",
          folderId: null,
          parentId: null,
          deletedAt: null,
          sharePolicy: "PRIVATE",
          shareTokenHash: null,
          isPublic: false,
          publicAllowComments: true,
          publicAllowCopy: true,
          publicExpiresAt: null,
          isLocked: false,
        })),
      },
      noteCollaborator: {
        findUnique: vi.fn(async () => ({
          role: "EDITOR",
          membershipType: "GUEST",
          canReshare: false,
          expiresAt: new Date(Date.now() - 10_000),
        })),
      },
    } as unknown as PrismaClient;

    const expiredAccess = await resolveEffectiveRole(
      expiredDb,
      "note-exp",
      "guest-1",
    );
    expect(expiredAccess.role).toBeNull();
    expect(canEdit(expiredAccess.role)).toBe(false);
  });

  it("loads merged CRDT state and incremental deltas without $transaction (stateless Neon HTTP compatible)", async () => {
    const doc1 = new Y.Doc();
    doc1.getText("content").insert(0, "Hello");
    const snapBytes = Y.encodeStateAsUpdate(doc1);

    const doc2 = new Y.Doc();
    Y.applyUpdate(doc2, snapBytes);
    doc2.getText("content").insert(5, " World");
    const deltaBytes = Y.encodeStateAsUpdate(doc2, Y.encodeStateVector(doc1));

    const httpPrisma = {
      $transaction: vi.fn(() => {
        throw new Error("Transactions are not supported in HTTP mode");
      }),
      collabDocState: {
        findUnique: vi.fn(async () => ({
          noteId: "note-http",
          yjsState: Buffer.from(snapBytes),
        })),
      },
      collabUpdateLog: {
        findMany: vi.fn(async ({ where }: { where?: { id?: { gt?: bigint } } }) => {
          if (where?.id?.gt !== undefined) {
            expect(where.id.gt).toBe(BigInt(5));
            return [{ id: BigInt(6), update: Buffer.from(deltaBytes) }];
          }
          return [{ id: BigInt(6), update: Buffer.from(deltaBytes) }];
        }),
      },
    } as unknown as PrismaClient;

    const merged = await loadMergedCollabStateAcid(httpPrisma, "note-http");
    expect(merged.lastUpdateId).toBe("6");
    expect(merged.mergedUpdate).not.toBeNull();
    const verifyDoc = new Y.Doc();
    Y.applyUpdate(verifyDoc, merged.mergedUpdate!);
    expect(verifyDoc.getText("content").toString()).toBe("Hello World");

    const inc = await loadIncrementalCollabUpdatesAcid(
      httpPrisma,
      "note-http",
      BigInt(5),
    );
    expect(inc.lastUpdateId).toBe("6");
    expect(inc.mergedUpdate).not.toBeNull();
    const targetDoc = new Y.Doc();
    Y.applyUpdate(targetDoc, snapBytes);
    Y.applyUpdate(targetDoc, inc.mergedUpdate!);
    expect(targetDoc.getText("content").toString()).toBe("Hello World");
  });
});

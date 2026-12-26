import * as Y from "yjs";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma, getPrismaHttp } from "@/lib/db/prisma";
import {
  appendYjsUpdateAcid,
  bootstrapCollabDocOnceAcid,
  listCollabMessagesAcid,
  loadMergedCollabStateAcid,
  type ProjectedNoteFields,
} from "@/lib/collab/acidPersistence";
import {
  pruneAndListRoomPresence,
  removeRoomPresence,
  upsertRoomPresence,
} from "@/lib/collab/awarenessStore";
import {
  canManageSharing,
  canModifyContent,
  canRead,
  resolveEffectiveRole,
} from "@/lib/collab/permissions";
import {
  base64ToUint8Array,
  handleAcidError,
  parseShareTokenFromRequest,
  uint8ArrayToBase64,
} from "@/lib/collab/routeHelpers";
import {
  pickCollaboratorColor,
  type CollabPresenceUser,
} from "@/lib/collab/types";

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
    const [note, collabState, chatState, snapRow, pendingRequestsCount] =
      await Promise.all([
        prisma.note.findUnique({
          where: { id: noteId },
          select: {
            id: true,
            userId: true,
            parentId: true,
            title: true,
            content: true,
            kind: true,
            icon: true,
            cover: true,
            sketchbookData: true,
            createdAt: true,
            updatedAt: true,
            serverUpdatedAt: true,
            user: { select: { name: true } },
            _count: {
              select: {
                collaborators: {
                  where: {
                    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
                  },
                },
              },
            },
          },
        }),
        loadMergedCollabStateAcid(prisma, noteId),
        listCollabMessagesAcid(prisma, noteId, 0),
        prisma.collabDocState.findUnique({
          where: { noteId },
          select: { snapshotVersion: true },
        }),
        canManageSharing(access.role)
          ? prisma.accessRequest.count({
              where: { noteId, status: "PENDING" },
            })
          : Promise.resolve(0),
      ]);

    if (!note) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    const presence = pruneAndListRoomPresence(noteId);

    return NextResponse.json({
      noteId,
      effectiveRole: access.role,
      access: {
        effectiveRole: access.role,
        isPrimaryOwner: access.isPrimaryOwner,
        membershipType: access.membershipType,
        canReshare: access.canReshare,
        isLocked: access.isLocked,
        isPublic: access.isPublic,
        sharePolicy: access.sharePolicy,
        publicAllowComments: access.publicAllowComments,
        publicAllowCopy: access.publicAllowCopy,
        isSharedOrPublic: access.isSharedOrPublic,
        collaboratorCount: note._count.collaborators,
        pendingRequestsCount,
      },
      note: {
        id: note.id,
        ownerId: note.userId,
        ownerName: note.user.name,
        parentId: note.parentId,
        title: note.title,
        content: note.content,
        kind: note.kind === "sketchbook" ? "sketchbook" : "note",
        icon: note.icon,
        cover: note.cover,
        sketchbookData: note.sketchbookData,
        createdAt: note.createdAt.toISOString(),
        updatedAt: note.updatedAt.toISOString(),
        serverUpdatedAt: note.serverUpdatedAt.toISOString(),
      },
      yjsStateBase64: collabState.mergedUpdate
        ? uint8ArrayToBase64(collabState.mergedUpdate)
        : null,
      stateVectorBase64: collabState.stateVector
        ? uint8ArrayToBase64(collabState.stateVector)
        : null,
      lastUpdateId: collabState.lastUpdateId,
      snapshotVersion: snapRow?.snapshotVersion ?? 0,
      messages: chatState.messages,
      chatSeq: chatState.chatSeq,
      presence,
    });
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
  try {
    const { noteId } = await context.params;
    const user = await getAuthenticatedUser(request);
    const body = (await request.json().catch(() => ({}))) as {
      clientId?: string;
      shareToken?: string;
      bootstrapUpdateBase64?: string;
      updateBase64?: string;
      stateVectorBase64?: string;
      leave?: boolean;
      presence?: Partial<CollabPresenceUser>;
      projected?: ProjectedNoteFields;
    };

    const shareToken =
      body.shareToken?.trim() || parseShareTokenFromRequest(request);
    // High-frequency presence heartbeats and leave notifications do not run DB
    // transactions; use stateless Neon HTTP client to avoid per-request WASM/WS overhead.
    const needsTransaction = Boolean(
      body.bootstrapUpdateBase64 || body.updateBase64 || body.projected,
    );
    const prisma = needsTransaction ? getPrisma() : getPrismaHttp();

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

    const clientId = body.clientId?.trim() || user?.id || "anon";

    if (body.leave) {
      removeRoomPresence(noteId, clientId);
      return NextResponse.json({ ok: true });
    }

    let presenceList: CollabPresenceUser[] | undefined;
    if (body.presence) {
      const displayName = user?.name || body.presence.name || "Guest viewer";
      const uid = user?.id || clientId;
      presenceList = upsertRoomPresence(noteId, {
        clientId,
        userId: uid,
        name: displayName,
        color: body.presence.color || pickCollaboratorColor(uid),
        role: access.role!,
        surface: body.presence.surface ?? "page",
        cursor: body.presence.cursor ?? null,
        tool: body.presence.tool ?? null,
        activeCardId: body.presence.activeCardId ?? null,
        isTyping: Boolean(body.presence.isTyping),
      });
    } else {
      presenceList = pruneAndListRoomPresence(noteId);
    }

    if (body.bootstrapUpdateBase64) {
      const initBytes = base64ToUint8Array(body.bootstrapUpdateBase64);
      if (initBytes.byteLength > 0 && canModifyContent(access)) {
        await bootstrapCollabDocOnceAcid(prisma, {
          noteId,
          actorId: user?.id ?? null,
          initialUpdate: initBytes,
        });
      }
    }

    let logId: string | undefined;
    let compacted = false;
    let serverUpdatedAt: string | undefined;

    if (body.updateBase64 || body.projected) {
      if (!canModifyContent(access)) {
        return NextResponse.json(
          {
            error: access.isLocked
              ? "This document is locked by the owner."
              : "Viewers and commenters cannot modify document content.",
          },
          { status: 403 },
        );
      }

      const updateBytes = body.updateBase64
        ? base64ToUint8Array(body.updateBase64)
        : new Uint8Array(0);

      const saved = await appendYjsUpdateAcid(prisma, {
        noteId,
        actorId: user?.id ?? null,
        update: updateBytes,
        projected: body.projected,
      });

      logId = saved.logId;
      compacted = saved.compacted;
      serverUpdatedAt = saved.serverUpdatedAt;

      if (user?.id) {
        await prisma.noteCollaborator.updateMany({
          where: { noteId, userId: user.id },
          data: { lastSeenAt: new Date() },
        });
      }
    }

    let diffBase64: string | null = null;
    let serverStateVectorBase64: string | null = null;

    if (body.stateVectorBase64 !== undefined) {
      const merged = await loadMergedCollabStateAcid(prisma, noteId);
      if (merged.mergedUpdate) {
        const clientSV = body.stateVectorBase64
          ? base64ToUint8Array(body.stateVectorBase64)
          : new Uint8Array(0);
        const diff =
          clientSV.byteLength > 0
            ? Y.diffUpdate(merged.mergedUpdate, clientSV)
            : merged.mergedUpdate;
        if (diff.byteLength > 2) {
          diffBase64 = uint8ArrayToBase64(diff);
        }
        serverStateVectorBase64 = merged.stateVector
          ? uint8ArrayToBase64(merged.stateVector)
          : null;
      }
    }

    return NextResponse.json({
      ok: true,
      effectiveRole: access.role,
      logId,
      compacted,
      serverUpdatedAt,
      diffBase64,
      stateVectorBase64: serverStateVectorBase64,
      presence: presenceList,
    });
  } catch (error) {
    return handleAcidError(error);
  }
}

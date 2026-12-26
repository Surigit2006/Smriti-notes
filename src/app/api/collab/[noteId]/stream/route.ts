import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import {
  getPrismaHttp,
  isCloudflareWorkerRuntime,
} from "@/lib/db/prisma";
import {
  listCollabMessagesAcid,
  loadMergedCollabStateAcid,
} from "@/lib/collab/acidPersistence";
import { pruneAndListRoomPresence } from "@/lib/collab/awarenessStore";
import {
  canManageSharing,
  canRead,
  resolveEffectiveRole,
} from "@/lib/collab/permissions";
import {
  parseShareTokenFromRequest,
  uint8ArrayToBase64,
} from "@/lib/collab/routeHelpers";

// Keep Worker stream invocations safely under Cloudflare's 100s edge idle
// timeout while minimizing SSE reconnect Worker requests and Neon poll queries.
const STREAM_WINDOW_MS = isCloudflareWorkerRuntime() ? 45_000 : 45_000;
const POLL_INTERVAL_MS = isCloudflareWorkerRuntime() ? 4_000 : 2_000;
const KEEPALIVE_MS = 10_000;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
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

  const url = new URL(request.url);
  let lastLogId = BigInt(url.searchParams.get("sinceLogId") || "0");
  let lastChatSeq = Number(url.searchParams.get("sinceChatSeq") || "0") || 0;
  let lastPresenceKey = "";

  const [initialSnap, collabCount, pendingReqCount] = await Promise.all([
    prisma.collabDocState.findUnique({
      where: { noteId },
      select: { snapshotVersion: true },
    }),
    prisma.noteCollaborator.count({
      where: {
        noteId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    }),
    canManageSharing(access.role)
      ? prisma.accessRequest.count({
          where: { noteId, status: "PENDING" },
        })
      : Promise.resolve(0),
  ]);

  const sinceSnapParam = url.searchParams.get("sinceSnapshotVersion");
  let lastSnapshotVersion =
    sinceSnapParam !== null
      ? Number(sinceSnapParam) || 0
      : (initialSnap?.snapshotVersion ?? 0);

  const initialAccessPayload = {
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
    collaboratorCount: collabCount,
    pendingRequestsCount: canManageSharing(access.role) ? pendingReqCount : 0,
    ownerId: access.rootOwnerId,
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        if (request.signal.aborted) return;
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(payload));
      };

      const startedAt = Date.now();
      let lastKeepaliveAt = startedAt;

      try {
        // Send initial access snapshot once per stream window instead of re-querying
        // full role/collaborator/request counts on every poll tick.
        sendEvent("access", initialAccessPayload);

        while (
          !request.signal.aborted &&
          Date.now() - startedAt < STREAM_WINDOW_MS
        ) {
          // Single lightweight query checks CRDT snapshot/log and chat sequence
          // before pulling payloads, cutting idle Neon traffic 3x.
          const noteVersions = await prisma.note.findUnique({
            where: { id: noteId },
            select: {
              chatSeq: true,
              deletedAt: true,
              collabDocState: { select: { snapshotVersion: true } },
              collabUpdates: {
                orderBy: { id: "desc" },
                take: 1,
                select: { id: true },
              },
            },
          });

          if (!noteVersions || noteVersions.deletedAt !== null) {
            break;
          }

          const currentSnapVersion =
            noteVersions.collabDocState?.snapshotVersion ?? 0;
          const currentLogId =
            noteVersions.collabUpdates[0]?.id ?? BigInt(0);
          const currentChatSeq = noteVersions.chatSeq ?? 0;

          if (
            currentSnapVersion !== lastSnapshotVersion ||
            currentLogId > lastLogId
          ) {
            lastSnapshotVersion = currentSnapVersion;
            lastLogId = currentLogId;

            const merged = await loadMergedCollabStateAcid(prisma, noteId);
            if (merged.mergedUpdate) {
              sendEvent("crdt", {
                lastUpdateId: merged.lastUpdateId,
                snapshotVersion: currentSnapVersion,
                yjsStateBase64: uint8ArrayToBase64(merged.mergedUpdate),
              });
            }
          }

          if (currentChatSeq > lastChatSeq) {
            const chatResult = await listCollabMessagesAcid(
              prisma,
              noteId,
              lastChatSeq,
            );
            if (chatResult.messages.length > 0) {
              lastChatSeq = chatResult.chatSeq;
              sendEvent("chat", {
                messages: chatResult.messages,
                chatSeq: chatResult.chatSeq,
              });
            }
          }

          const presence = pruneAndListRoomPresence(noteId);
          const presenceSignature = JSON.stringify(
            presence.map((p) => [
              p.clientId,
              p.cursor?.x,
              p.cursor?.y,
              p.tool,
              p.activeCardId,
              p.isTyping,
              p.surface,
            ]),
          );
          if (presenceSignature !== lastPresenceKey) {
            lastPresenceKey = presenceSignature;
            sendEvent("presence", { presence });
          }

          if (Date.now() - lastKeepaliveAt >= KEEPALIVE_MS) {
            lastKeepaliveAt = Date.now();
            controller.enqueue(encoder.encode(`: keepalive\n\n`));
          }

          await sleep(POLL_INTERVAL_MS, request.signal);
        }

        if (!request.signal.aborted) {
          sendEvent("reconnect", { reason: "window_complete" });
        }
      } catch (error) {
        if (!request.signal.aborted) {
          console.error("[Collab Stream Error]", error);
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Ignore already-closed controller
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

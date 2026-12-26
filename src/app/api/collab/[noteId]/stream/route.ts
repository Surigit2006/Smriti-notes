import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import {
  getPrismaHttp,
  isCloudflareWorkerRuntime,
} from "@/lib/db/prisma";
import {
  listCollabMessagesAcid,
  loadIncrementalCollabUpdatesAcid,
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
// timeout while polling adaptively (fast when active, backed off when idle).
const STREAM_WINDOW_MS = isCloudflareWorkerRuntime() ? 50_000 : 50_000;
const POLL_ACTIVE_MS = isCloudflareWorkerRuntime() ? 800 : 600;
const POLL_IDLE_MAX_MS = isCloudflareWorkerRuntime() ? 4_000 : 2_500;
const ACTIVE_GRACE_MS = 10_000;
const KEEPALIVE_MS = 12_000;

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
      let lastActivityAt = startedAt;
      let currentPollMs = POLL_ACTIVE_MS;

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
          let hadActivityThisTick = false;

          if (currentSnapVersion !== lastSnapshotVersion) {
            lastSnapshotVersion = currentSnapVersion;
            const merged = await loadMergedCollabStateAcid(prisma, noteId);
            lastLogId = BigInt(merged.lastUpdateId || "0");
            if (merged.mergedUpdate) {
              hadActivityThisTick = true;
              sendEvent("crdt", {
                lastUpdateId: merged.lastUpdateId,
                snapshotVersion: currentSnapVersion,
                yjsStateBase64: uint8ArrayToBase64(merged.mergedUpdate),
              });
            }
          } else if (currentLogId > lastLogId) {
            const delta = await loadIncrementalCollabUpdatesAcid(
              prisma,
              noteId,
              lastLogId,
            );
            lastLogId = BigInt(delta.lastUpdateId || currentLogId.toString());
            if (delta.mergedUpdate) {
              hadActivityThisTick = true;
              sendEvent("crdt", {
                lastUpdateId: delta.lastUpdateId,
                snapshotVersion: currentSnapVersion,
                yjsStateBase64: uint8ArrayToBase64(delta.mergedUpdate),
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
              hadActivityThisTick = true;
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
            hadActivityThisTick = true;
            lastPresenceKey = presenceSignature;
            sendEvent("presence", { presence });
          }

          const now = Date.now();
          if (hadActivityThisTick) {
            lastActivityAt = now;
            currentPollMs = POLL_ACTIVE_MS;
          } else if (now - lastActivityAt > ACTIVE_GRACE_MS) {
            currentPollMs = Math.min(
              Math.round(currentPollMs * 1.5),
              POLL_IDLE_MAX_MS,
            );
          }

          if (now - lastKeepaliveAt >= KEEPALIVE_MS) {
            lastKeepaliveAt = now;
            controller.enqueue(encoder.encode(`: keepalive\n\n`));
          }

          await sleep(currentPollMs, request.signal);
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

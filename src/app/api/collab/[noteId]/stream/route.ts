import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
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

const STREAM_WINDOW_MS = 50_000;
const POLL_INTERVAL_MS = 850;
const KEEPALIVE_MS = 15_000;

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
  const prisma = getPrisma();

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
  let lastAccessSignature = "";

  const initialSnap = await prisma.collabDocState.findUnique({
    where: { noteId },
    select: { snapshotVersion: true },
  });
  const sinceSnapParam = url.searchParams.get("sinceSnapshotVersion");
  let lastSnapshotVersion =
    sinceSnapParam !== null
      ? Number(sinceSnapParam) || 0
      : (initialSnap?.snapshotVersion ?? 0);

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
        while (
          !request.signal.aborted &&
          Date.now() - startedAt < STREAM_WINDOW_MS
        ) {
          const [snap, latestLog, chatResult, latestAccess, collabCount, pendingReqCount] =
            await Promise.all([
              prisma.collabDocState.findUnique({
                where: { noteId },
                select: { snapshotVersion: true },
              }),
              prisma.collabUpdateLog.findFirst({
                where: { noteId },
                orderBy: { id: "desc" },
                select: { id: true },
              }),
              listCollabMessagesAcid(prisma, noteId, lastChatSeq),
              resolveEffectiveRole(prisma, noteId, user?.id ?? null, shareToken),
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

          const accessPayload = {
            effectiveRole: latestAccess.role,
            isPrimaryOwner: latestAccess.isPrimaryOwner,
            membershipType: latestAccess.membershipType,
            canReshare: latestAccess.canReshare,
            isLocked: latestAccess.isLocked,
            isPublic: latestAccess.isPublic,
            sharePolicy: latestAccess.sharePolicy,
            publicAllowComments: latestAccess.publicAllowComments,
            publicAllowCopy: latestAccess.publicAllowCopy,
            isSharedOrPublic: latestAccess.isSharedOrPublic,
            collaboratorCount: collabCount,
            pendingRequestsCount: canManageSharing(latestAccess.role)
              ? pendingReqCount
              : 0,
            ownerId: latestAccess.rootOwnerId,
          };
          const accessSig = JSON.stringify(accessPayload);
          if (accessSig !== lastAccessSignature) {
            lastAccessSignature = accessSig;
            sendEvent("access", accessPayload);
          }

          if (!latestAccess.exists || !canRead(latestAccess.role)) {
            break;
          }

          const currentSnapVersion = snap?.snapshotVersion ?? 0;
          const currentLogId = latestLog?.id ?? BigInt(0);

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

          if (chatResult.messages.length > 0) {
            lastChatSeq = chatResult.chatSeq;
            sendEvent("chat", {
              messages: chatResult.messages,
              chatSeq: chatResult.chatSeq,
            });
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

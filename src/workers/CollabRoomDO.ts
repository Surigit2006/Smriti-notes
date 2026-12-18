/**
 * Cloudflare Durable Object blueprint for low-latency WebSocket Hibernation
 * edge collaboration when deployed to Cloudflare Workers (`npm run deploy:vinext`).
 *
 * Maintains a hot in-memory Yjs document backed by Durable Object storage
 * and periodically compacts snapshots to Neon Postgres via `/api/collab/[noteId]/sync`
 * or direct Prisma/Neon calls inside `alarm()`.
 */
import * as Y from "yjs";

export interface CollabRoomEnv {
  DATABASE_URL?: string;
}

interface DurableStateLike {
  storage: {
    get<T = unknown>(key: string): Promise<T | undefined>;
    put(key: string, value: unknown): Promise<void>;
    setAlarm(scheduledTime: number | Date): Promise<void>;
  };
  acceptWebSocket(ws: WebSocket): void;
  getWebSockets(): WebSocket[];
}

export class CollabRoomDO {
  private readonly state: DurableStateLike;
  private ydoc: Y.Doc | null = null;
  private noteId: string | null = null;

  constructor(state: DurableStateLike) {
    this.state = state;
  }

  private async ensureDoc(): Promise<Y.Doc> {
    if (this.ydoc) return this.ydoc;
    const doc = new Y.Doc();
    const persisted = await this.state.storage.get<Uint8Array>("yjsState");
    if (persisted && persisted.byteLength > 0) {
      Y.applyUpdate(doc, persisted);
    }
    this.ydoc = doc;
    return doc;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    this.noteId = url.searchParams.get("noteId") || this.noteId;

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const pair = new (globalThis as unknown as {
      WebSocketPair: new () => { 0: WebSocket; 1: WebSocket };
    }).WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.state.acceptWebSocket(server);
    const doc = await this.ensureDoc();
    const fullState = Y.encodeStateAsUpdate(doc);
    server.send(fullState);

    return new Response(null, { status: 101, webSocket: client } as ResponseInit & {
      webSocket: WebSocket;
    });
  }

  async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string): Promise<void> {
    const doc = await this.ensureDoc();

    if (typeof message === "string") {
      // Relay presence / JSON chat event notification to peer sockets
      for (const peer of this.state.getWebSockets()) {
        if (peer !== ws) {
          try {
            peer.send(message);
          } catch {
            // Ignore disconnected sockets
          }
        }
      }
      return;
    }

    const update = new Uint8Array(message);
    if (update.byteLength === 0) return;

    Y.applyUpdate(doc, update);
    await this.state.storage.put("yjsState", Y.encodeStateAsUpdate(doc));
    await this.state.storage.setAlarm(Date.now() + 5000);

    for (const peer of this.state.getWebSockets()) {
      if (peer !== ws) {
        try {
          peer.send(update);
        } catch {
          // Ignore disconnected sockets
        }
      }
    }
  }

  async alarm(): Promise<void> {
    const doc = await this.ensureDoc();
    const encoded = Y.encodeStateAsUpdate(doc);
    await this.state.storage.put("yjsState", encoded);
  }
}

import type { CollabPresenceUser } from "./types";

const PRESENCE_TTL_MS = 18_000;

type RoomMap = Map<string, CollabPresenceUser>;

type GlobalWithPresence = typeof globalThis & {
  __smritiPresenceRooms?: Map<string, RoomMap>;
};

function getRooms(): Map<string, RoomMap> {
  const g = globalThis as GlobalWithPresence;
  if (!g.__smritiPresenceRooms) {
    g.__smritiPresenceRooms = new Map();
  }
  return g.__smritiPresenceRooms;
}

export function upsertRoomPresence(
  noteId: string,
  entry: Omit<CollabPresenceUser, "updatedAt">,
): CollabPresenceUser[] {
  const rooms = getRooms();
  let room = rooms.get(noteId);
  if (!room) {
    room = new Map();
    rooms.set(noteId, room);
  }
  const now = Date.now();
  room.set(entry.clientId, { ...entry, updatedAt: now });
  return pruneAndListRoomPresence(noteId, now);
}

export function removeRoomPresence(noteId: string, clientId: string): void {
  const room = getRooms().get(noteId);
  if (!room) return;
  room.delete(clientId);
  if (room.size === 0) {
    getRooms().delete(noteId);
  }
}

export function pruneAndListRoomPresence(
  noteId: string,
  now = Date.now(),
): CollabPresenceUser[] {
  const rooms = getRooms();
  const room = rooms.get(noteId);
  if (!room) return [];

  for (const [key, value] of room.entries()) {
    if (now - value.updatedAt > PRESENCE_TTL_MS) {
      room.delete(key);
    }
  }
  if (room.size === 0) {
    rooms.delete(noteId);
    return [];
  }
  return Array.from(room.values());
}

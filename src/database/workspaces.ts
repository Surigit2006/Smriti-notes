import { db, type LocalWorkspace } from "@/database/dexie";
import {
  enqueueSyncMutation,
  notifyOutboxChanged,
  toSyncNotePayload,
  toSyncWorkspacePayload,
} from "@/database/syncOutbox";

function now(): string {
  return new Date().toISOString();
}

export async function getLocalWorkspaces(): Promise<LocalWorkspace[]> {
  const rows = await db.workspaces.toArray();
  return rows
    .filter((ws) => !ws.isTrashed)
    .sort((a, b) => {
      if (Boolean(a.isDefault) !== Boolean(b.isDefault)) {
        return a.isDefault ? -1 : 1;
      }
      return (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
    });
}

let ensureDefaultInFlight: Promise<LocalWorkspace> | null = null;

export async function ensureDefaultWorkspace(
  ownerName?: string | null,
): Promise<LocalWorkspace> {
  if (ensureDefaultInFlight) {
    return ensureDefaultInFlight;
  }

  ensureDefaultInFlight = (async () => {
    const existing = await getLocalWorkspaces();
    if (existing.length > 0) {
      return existing.find((w) => w.isDefault) ?? existing[0];
    }

    const cleanOwner = ownerName?.trim();
    const firstWord = cleanOwner ? cleanOwner.split(/\s+/)[0] : "";
    const defaultName = firstWord
      ? `${firstWord}'s Workspace`
      : "Personal Workspace";
    return createLocalWorkspace(defaultName, { isDefault: true });
  })();

  try {
    return await ensureDefaultInFlight;
  } finally {
    ensureDefaultInFlight = null;
  }
}

export async function createLocalWorkspace(
  name: string,
  options?: { icon?: string | null; isDefault?: boolean },
): Promise<LocalWorkspace> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error("Workspace name cannot be empty.");
  }

  const timestamp = now();
  let created!: LocalWorkspace;
  let reusedExisting = false;

  await db.transaction(
    "rw",
    [db.workspaces, db.syncOutbox, db.syncMeta],
    async () => {
      if (options?.isDefault) {
        const currentAll = await db.workspaces.toArray();
        const activeExisting = currentAll.filter((w) => !w.isTrashed);
        if (activeExisting.length > 0) {
          created =
            activeExisting.find((w) => w.isDefault) ?? activeExisting[0];
          reusedExisting = true;
          return;
        }
      }
      const ownerEntry = await db.syncMeta.get("activeUserId");
      created = {
        id: crypto.randomUUID(),
        ownerId: ownerEntry?.value ?? null,
        name: trimmedName,
        ...(options?.icon !== undefined ? { icon: options.icon } : {}),
        isDefault: Boolean(options?.isDefault),
        isTrashed: false,
        createdAt: timestamp,
        updatedAt: timestamp,
        syncStatus: "pending",
      };

      await db.workspaces.add(created);
      await enqueueSyncMutation(
        "workspace",
        created.id,
        "upsert",
        toSyncWorkspacePayload(created),
        timestamp,
      );
    },
  );

  if (!reusedExisting) {
    notifyOutboxChanged();
  }
  return created;
}

export async function updateLocalWorkspace(
  id: string,
  changes: Partial<Pick<LocalWorkspace, "name" | "icon" | "isDefault">>,
): Promise<void> {
  const existing = await db.workspaces.get(id);
  if (!existing || existing.isTrashed) {
    throw new Error("Workspace not found.");
  }

  const nextName =
    changes.name !== undefined ? changes.name.trim() : existing.name;
  if (!nextName) {
    throw new Error("Workspace name cannot be empty.");
  }

  const timestamp = now();
  await db.transaction("rw", [db.workspaces, db.syncOutbox], async () => {
    const patch: Partial<LocalWorkspace> = {
      ...changes,
      name: nextName,
      updatedAt: timestamp,
      syncStatus: "pending",
    };
    const updated: LocalWorkspace = { ...existing, ...patch };
    await db.workspaces.update(id, patch);
    await enqueueSyncMutation(
      "workspace",
      id,
      "upsert",
      toSyncWorkspacePayload(updated),
      timestamp,
    );
  });

  notifyOutboxChanged();
}

/**
 * Deletes a workspace (preventing deletion of the last remaining workspace).
 * Moves notes inside the deleted workspace to Trash and permanently removes its folders/stickies.
 */
export async function deleteLocalWorkspace(
  id: string,
): Promise<{ fallbackWorkspaceId: string }> {
  const all = await getLocalWorkspaces();
  if (all.length <= 1) {
    throw new Error("Cannot delete your only workspace.");
  }
  const target = all.find((w) => w.id === id);
  if (!target) {
    throw new Error("Workspace not found.");
  }

  const remaining = all.filter((w) => w.id !== id);
  const fallback = remaining.find((w) => w.isDefault) ?? remaining[0];
  const timestamp = now();

  await db.transaction(
    "rw",
    [db.workspaces, db.notes, db.folders, db.stickyNotes, db.syncOutbox],
    async () => {
      if (target.isDefault && fallback) {
        const promoted: LocalWorkspace = {
          ...fallback,
          isDefault: true,
          updatedAt: timestamp,
          syncStatus: "pending",
        };
        await db.workspaces.update(fallback.id, {
          isDefault: true,
          updatedAt: timestamp,
          syncStatus: "pending",
        });
        await enqueueSyncMutation(
          "workspace",
          fallback.id,
          "upsert",
          toSyncWorkspacePayload(promoted),
          timestamp,
        );
      }

      const [notes, folders, stickies] = await Promise.all([
        db.notes.toArray(),
        db.folders.toArray(),
        db.stickyNotes.toArray(),
      ]);

      for (const note of notes) {
        if ((note.workspaceId ?? null) === id && note.sharedRole !== "OWNER" && note.sharedRole) {
          continue;
        }
        if ((note.workspaceId ?? null) === id) {
          const patch = {
            isTrashed: true,
            trashedAt: timestamp,
            workspaceId: fallback.id,
            updatedAt: timestamp,
            syncStatus: "pending" as const,
          };
          await db.notes.update(note.id, patch);
          await enqueueSyncMutation(
            "note",
            note.id,
            "upsert",
            toSyncNotePayload({ ...note, ...patch }),
            timestamp,
          );
        }
      }

      for (const folder of folders) {
        if ((folder.workspaceId ?? null) === id) {
          await db.folders.delete(folder.id);
          await enqueueSyncMutation("folder", folder.id, "delete", null, timestamp);
        }
      }

      for (const sticky of stickies) {
        if ((sticky.workspaceId ?? null) === id) {
          await db.stickyNotes.delete(sticky.id);
          await enqueueSyncMutation("stickyNote", sticky.id, "delete", null, timestamp);
        }
      }

      await db.workspaces.delete(id);
      await enqueueSyncMutation("workspace", id, "delete", null, timestamp);
    },
  );

  notifyOutboxChanged();
  return { fallbackWorkspaceId: fallback.id };
}

export function belongsToWorkspace(
  itemWorkspaceId: string | null | undefined,
  activeWorkspaceId: string | null,
  defaultWorkspaceId: string | null,
): boolean {
  if (!activeWorkspaceId) return true;
  const resolved = itemWorkspaceId ?? defaultWorkspaceId;
  return resolved === activeWorkspaceId;
}

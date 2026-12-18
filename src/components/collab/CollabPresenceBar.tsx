"use client";

import React from "react";
import { Globe, Lock, MessageSquare, Users } from "lucide-react";
import { useOptionalCollab } from "./CollabContext";
import { roleLabel } from "@/lib/collab/types";

interface CollabPresenceBarProps {
  compact?: boolean;
}

/**
 * Unified topbar collaboration cluster (live presence avatars, role/lock badge,
 * Notion-inspired Share button, and Chat Sidebar toggle gated to Shared/Public docs).
 */
export function CollabPresenceBar({ compact = false }: CollabPresenceBarProps) {
  const collab = useOptionalCollab();
  if (!collab || !collab.noteId) return null;

  const {
    snapshot,
    isPublic,
    isLocked,
    isSharedOrPublic,
    canManageSharingDoc,
    pendingRequestsCount,
    chatOpen,
    toggleChat,
    setShareOpen,
    jumpToAnchor,
  } = collab;

  const effectiveRole = snapshot?.effectiveRole ?? "OWNER";
  const remoteUsers = snapshot?.remotePresence ?? [];

  // Deduplicate active collaborators by userId so multi-tab entries collapse cleanly
  const uniqueRemote = Array.from(
    new Map(remoteUsers.map((u) => [u.userId, u])).values(),
  );
  const visibleAvatars = uniqueRemote.slice(0, 3);
  const overflowCount = Math.max(0, uniqueRemote.length - 3);

  const openThreadsCount = (snapshot?.messages ?? []).filter(
    (m) => !m.threadRootId && !m.deletedAt && m.status === "OPEN",
  ).length;

  return (
    <div
      data-testid="collab-presence-bar"
      className="flex shrink-0 items-center gap-1.5"
    >
      {/* Lock badge when frozen */}
      {isLocked && (
        <span
          data-testid="collab-locked-badge"
          title="Document is locked against collaborator edits"
          className="hidden items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-500 sm:inline-flex"
        >
          <Lock className="h-2.5 w-2.5" />
          {!compact && <span>Locked</span>}
        </span>
      )}

      {/* Role indicator pill for non-owner collaborators */}
      {effectiveRole !== "OWNER" && (
        <span
          data-testid="collab-role-badge"
          className="hidden items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)] sm:inline-flex"
        >
          {roleLabel(effectiveRole)}
        </span>
      )}

      {/* Live remote presence avatars */}
      {visibleAvatars.length > 0 && (
        <div
          className="hidden items-center -space-x-1.5 pr-1 sm:flex"
          aria-label="Active collaborators"
        >
          {visibleAvatars.map((person) => (
            <button
              key={person.userId}
              type="button"
              title={`${person.name} (${roleLabel(person.role)})`}
              onClick={() => {
                if (person.cursor) {
                  jumpToAnchor("CANVAS_POINT", {
                    worldX: person.cursor.x,
                    worldY: person.cursor.y,
                    surface: person.surface,
                  });
                }
              }}
              style={{
                borderColor: person.color,
                backgroundColor: person.color,
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 text-[10px] font-semibold text-white ring-1 ring-[var(--surface)] transition-transform hover:z-10 hover:scale-110"
            >
              {person.name.charAt(0).toUpperCase() || "C"}
            </button>
          ))}
          {overflowCount > 0 && (
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] text-[10px] font-semibold text-[var(--foreground)] ring-1 ring-[var(--surface)]">
              +{overflowCount}
            </span>
          )}
        </div>
      )}

      {/* Share modal trigger */}
      <button
        type="button"
        data-testid="collab-share-btn"
        onClick={() => setShareOpen(true)}
        title="Share & manage collaborator permissions"
        aria-label="Share document"
        className="relative inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
      >
        {isPublic ? (
          <Globe className="h-3.5 w-3.5 text-emerald-500" />
        ) : isSharedOrPublic || uniqueRemote.length > 0 ? (
          <Users className="h-3.5 w-3.5 text-[var(--accent)]" />
        ) : (
          <Lock className="h-3.5 w-3.5 text-[var(--muted)]" />
        )}
        {!compact && (
          <span className="hidden sm:inline">
            {isPublic ? "Public" : "Share"}
          </span>
        )}
        {canManageSharingDoc && pendingRequestsCount > 0 && (
          <span
            data-testid="collab-pending-requests-badge"
            className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white"
          >
            {pendingRequestsCount}
          </span>
        )}
      </button>

      {/* Collaborator Chat & Threads toggle — hidden when document & its folder are Private */}
      {isSharedOrPublic && (
        <button
          type="button"
          data-testid="collab-chat-toggle"
          onClick={toggleChat}
          aria-pressed={chatOpen}
          aria-label="Toggle collaborator chat sidebar"
          title="Collaborator chat & threads (Ctrl+Shift+\)"
          className={`relative inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors ${
            chatOpen
              ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
              : "border-[var(--border)] bg-[var(--background)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {!compact && <span className="hidden md:inline">Chat</span>}
          {openThreadsCount > 0 && (
            <span
              data-testid="collab-chat-count"
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-semibold text-[var(--accent-foreground)]"
            >
              {openThreadsCount > 99 ? "99+" : openThreadsCount}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

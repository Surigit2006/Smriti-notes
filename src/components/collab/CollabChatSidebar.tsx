"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Clock,
  CornerDownRight,
  Film,
  MapPin,
  MessageSquare,
  RotateCcw,
  Send,
  Smile,
  Trash2,
  X,
} from "lucide-react";
import type { LocalCollabMessage } from "@/database/dexie";
import { useSyncStatus } from "@/components/SyncProvider";
import { useOptionalCollab } from "./CollabContext";
import { pickCollaboratorColor, type CollabAnchorData } from "@/lib/collab/types";
import { UnifiedEmojiPicker } from "@/components/emoji/UnifiedEmojiPicker";
import { ChatGifPicker } from "./ChatGifPicker";

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function renderAnchorLabel(msg: LocalCollabMessage): string | null {
  const anchor = msg.anchorData as CollabAnchorData | null;
  if (!anchor && msg.anchorType === "PAGE") return null;
  if (msg.anchorType === "TEXT_RANGE" && anchor?.quoteText) {
    return `"${anchor.quoteText.slice(0, 42)}${anchor.quoteText.length > 42 ? "..." : ""}"`;
  }
  if (msg.anchorType === "CANVAS_CARD" && anchor?.cardTitle) {
    return `Card · ${anchor.cardTitle}`;
  }
  if (
    msg.anchorType === "CANVAS_POINT" &&
    typeof anchor?.worldX === "number" &&
    typeof anchor?.worldY === "number"
  ) {
    return `Pin (${anchor.worldX}, ${anchor.worldY})`;
  }
  if (msg.anchorType === "BLOCK") return "Block comment";
  return null;
}

/**
 * Notion-inspired Collaborator Chat & Contextual Threads Sidebar shared cleanly
 * across Pages, Sketchbooks, and Workboards.
 */
export function CollabChatSidebar() {
  const collab = useOptionalCollab();
  const { user } = useSyncStatus();

  const [threadFilter, setThreadFilter] = useState<"OPEN" | "RESOLVED">("OPEN");
  const [composerText, setComposerText] = useState("");
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [composerTray, setComposerTray] = useState<"none" | "emoji" | "gif">("none");

  const listEndRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const messages = useMemo(
    () => collab?.snapshot?.messages ?? [],
    [collab?.snapshot?.messages],
  );
  const chatOpen = collab?.chatOpen ?? false;
  const chatTab = collab?.chatTab ?? "chat";

  useEffect(() => {
    if (chatOpen && chatTab === "chat") {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, chatOpen, chatTab]);

  // Extract mentionable collaborators from active presence + past authors
  const mentionCandidates = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const p of collab?.snapshot?.remotePresence ?? []) {
      map.set(p.userId, { id: p.userId, name: p.name });
    }
    for (const m of messages) {
      map.set(m.authorId, { id: m.authorId, name: m.authorName });
    }
    return Array.from(map.values()).filter((p) => p.id !== user?.id);
  }, [collab?.snapshot?.remotePresence, messages, user?.id]);

  const activeMentionQuery = useMemo(() => {
    const match = composerText.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
    return match ? match[1].toLowerCase() : null;
  }, [composerText]);

  const matchingMentions = useMemo(() => {
    if (activeMentionQuery === null) return [];
    return mentionCandidates
      .filter((c) => c.name.toLowerCase().includes(activeMentionQuery))
      .slice(0, 5);
  }, [mentionCandidates, activeMentionQuery]);

  if (!collab || !collab.chatOpen || !collab.isSharedOrPublic || !collab.noteId) {
    return null;
  }

  const {
    client,
    snapshot,
    canCommentDoc,
    pendingAnchor,
    clearPendingAnchor,
    jumpToAnchor,
  } = collab;

  const rootMessages = messages.filter((m) => !m.threadRootId);
  const repliesByRoot = new Map<string, LocalCollabMessage[]>();
  for (const m of messages) {
    if (m.threadRootId) {
      const arr = repliesByRoot.get(m.threadRootId) ?? [];
      arr.push(m);
      repliesByRoot.set(m.threadRootId, arr);
    }
  }

  const chatStream = rootMessages.filter(
    (m) => m.anchorType === "PAGE" && !m.deletedAt,
  );
  const threadList = rootMessages.filter(
    (m) =>
      m.anchorType !== "PAGE" && !m.deletedAt && m.status === threadFilter,
  );

  const typingPeers = (snapshot?.remotePresence ?? []).filter(
    (u) => u.isTyping,
  );

  const notifyTyping = (typing: boolean) => {
    if (!client) return;
    client.sendPresenceHeartbeat({ isTyping: typing });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (typing) {
      typingTimerRef.current = setTimeout(() => {
        client.sendPresenceHeartbeat({ isTyping: false });
      }, 2200);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed || !client || sending) return;
    setSending(true);
    setActionError(null);
    notifyTyping(false);

    const anchorSnapshot = pendingAnchor;
    setComposerText("");
    setComposerTray("none");
    clearPendingAnchor();

    const mentionMatches = Array.from(
      trimmed.matchAll(/@([a-zA-Z0-9._-]+)/g),
    ).map((m) => m[1]);

    try {
      await client.sendMessage({
        body: trimmed,
        anchorType: anchorSnapshot?.anchorType ?? "PAGE",
        anchorData: anchorSnapshot?.anchorData ?? null,
        mentions: mentionMatches,
      });
    } catch (err) {
      setComposerText(trimmed);
      setActionError(
        err instanceof Error ? err.message : "Failed to send message.",
      );
    } finally {
      setSending(false);
    }
  };

  const handleSendGif = async (gif: { url: string; title: string }) => {
    if (!client || sending) return;
    setSending(true);
    setActionError(null);
    notifyTyping(false);

    const caption = composerText.trim() || gif.title || "GIF";
    const anchorSnapshot = pendingAnchor;
    if (composerText.trim()) setComposerText("");
    setComposerTray("none");
    clearPendingAnchor();

    try {
      await client.sendMessage({
        body: caption,
        anchorType: anchorSnapshot?.anchorType ?? "PAGE",
        anchorData: {
          ...(anchorSnapshot?.anchorData ?? {}),
          gifUrl: gif.url,
          gifTitle: gif.title,
        },
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to send GIF.",
      );
    } finally {
      setSending(false);
    }
  };

  const handleSendReply = async (rootId: string) => {
    const trimmed = replyDraft.trim();
    if (!trimmed || !client) return;
    setActionError(null);
    try {
      await client.sendMessage({
        body: trimmed,
        threadRootId: rootId,
        anchorType: "PAGE",
      });
      setReplyDraft("");
      setReplyTargetId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Reply failed.");
    }
  };

  const handleToggleResolve = async (msg: LocalCollabMessage) => {
    if (!client) return;
    setActionError(null);
    try {
      await client.updateMessage({
        messageId: msg.id,
        expectedVersion: msg.version,
        status: msg.status === "OPEN" ? "RESOLVED" : "OPEN",
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Update failed.");
    }
  };

  const handleSaveEdit = async (msg: LocalCollabMessage) => {
    const trimmed = editingDraft.trim();
    if (!client || !trimmed) return;
    setActionError(null);
    try {
      await client.updateMessage({
        messageId: msg.id,
        expectedVersion: msg.version,
        body: trimmed,
      });
      setEditingMsgId(null);
      setEditingDraft("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Edit failed.");
    }
  };

  const handleSoftDelete = async (msg: LocalCollabMessage) => {
    if (!client) return;
    setActionError(null);
    try {
      await client.updateMessage({
        messageId: msg.id,
        expectedVersion: msg.version,
        softDelete: true,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const connLabel =
    snapshot?.connectionState === "live"
      ? "Live"
      : snapshot?.connectionState === "offline"
        ? "Offline"
        : snapshot?.connectionState === "local-only"
          ? "Local"
          : "Syncing";

  return (
    <aside
      data-testid="collab-chat-sidebar"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[360px] flex-col border-l border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl lg:static lg:z-auto lg:w-[340px] lg:shrink-0 lg:shadow-none"
    >
      {/* Sidebar Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[var(--accent)]" />
          <span className="text-xs font-semibold">Collaborator Chat</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
              snapshot?.connectionState === "live"
                ? "bg-emerald-500/15 text-emerald-500"
                : snapshot?.connectionState === "offline"
                  ? "bg-amber-500/15 text-amber-500"
                  : "bg-[var(--surface-subtle)] text-[var(--muted)]"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {connLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={() => collab.setChatOpen(false)}
          aria-label="Close collaborator chat"
          className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2">
        <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-0.5">
          <button
            type="button"
            data-testid="chat-tab-all"
            onClick={() => collab.setChatTab("chat")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              chatTab === "chat"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            Chat ({chatStream.length})
          </button>
          <button
            type="button"
            data-testid="chat-tab-threads"
            onClick={() => collab.setChatTab("threads")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              chatTab === "threads"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            Threads (
            {
              rootMessages.filter(
                (m) =>
                  m.anchorType !== "PAGE" &&
                  !m.deletedAt &&
                  m.status === "OPEN",
              ).length
            }
            )
          </button>
        </div>

        {chatTab === "threads" && (
          <div className="flex items-center gap-1 text-[11px]">
            <button
              type="button"
              onClick={() => setThreadFilter("OPEN")}
              className={`rounded px-1.5 py-0.5 font-medium ${
                threadFilter === "OPEN"
                  ? "bg-[var(--active)] text-[var(--foreground)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              Open
            </button>
            <button
              type="button"
              onClick={() => setThreadFilter("RESOLVED")}
              className={`rounded px-1.5 py-0.5 font-medium ${
                threadFilter === "RESOLVED"
                  ? "bg-[var(--active)] text-[var(--foreground)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              Resolved
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Message / Thread Stream */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
        {actionError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-400">
            {actionError}
          </div>
        )}

        {(chatTab === "chat" ? chatStream : threadList).length === 0 ? (
          <div className="py-10 text-center">
            <MessageSquare className="mx-auto mb-2 h-6 w-6 text-[var(--muted)] opacity-60" />
            <p className="text-xs font-medium text-[var(--foreground)]">
              {chatTab === "chat"
                ? "No collaborator messages yet"
                : threadFilter === "OPEN"
                  ? "No open comment threads"
                  : "No resolved threads"}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {chatTab === "chat"
                ? "Discuss edits, share updates, and @mention teammates."
                : "Pin a comment on a canvas card/spot or highlight text to start a thread."}
            </p>
          </div>
        ) : (
          (chatTab === "chat" ? chatStream : threadList).map((msg) => {
            const replies = repliesByRoot.get(msg.id) ?? [];
            const anchorLabel = renderAnchorLabel(msg);
            const isOwn = msg.authorId === user?.id;

            return (
              <div
                key={msg.id}
                data-testid={`collab-message-${msg.id}`}
                className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--background)]/75 p-2.5 transition-colors hover:border-[var(--border)]"
              >
                {/* Anchor Chip */}
                {anchorLabel && msg.anchorData && (
                  <button
                    type="button"
                    onClick={() =>
                      jumpToAnchor(
                        msg.anchorType,
                        msg.anchorData as CollabAnchorData,
                      )
                    }
                    className="mb-1.5 inline-flex max-w-full items-center gap-1 rounded-md bg-[var(--accent)]/12 px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)] hover:underline"
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{anchorLabel}</span>
                  </button>
                )}

                {/* Author Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      style={{
                        backgroundColor: pickCollaboratorColor(msg.authorId),
                      }}
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                    >
                      {msg.authorName.charAt(0).toUpperCase()}
                    </span>
                    <span className="truncate text-xs font-semibold">
                      {msg.authorName}
                    </span>
                    <span className="shrink-0 text-[10px] text-[var(--muted)]">
                      {formatRelativeTime(msg.createdAt)}
                      {msg.editedAt ? " · edited" : ""}
                    </span>
                    {msg.syncState === "pending" && (
                      <span title="Queued offline — waiting to sync">
                        <Clock className="h-3 w-3 text-amber-500" />
                      </span>
                    )}
                  </div>

                  {/* Quick Hover Actions */}
                  {canCommentDoc && (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      {msg.anchorType !== "PAGE" && (
                        <button
                          type="button"
                          onClick={() => void handleToggleResolve(msg)}
                          title={
                            msg.status === "OPEN"
                              ? "Resolve thread"
                              : "Reopen thread"
                          }
                          className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-emerald-500"
                        >
                          {msg.status === "OPEN" ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        title="Reply"
                        onClick={() => {
                          setReplyTargetId(
                            replyTargetId === msg.id ? null : msg.id,
                          );
                          setReplyDraft("");
                        }}
                        className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                      >
                        <CornerDownRight className="h-3.5 w-3.5" />
                      </button>
                      {isOwn && msg.syncState === "synced" && (
                        <>
                          <button
                            type="button"
                            title="Edit message"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingDraft(msg.body);
                            }}
                            className="rounded px-1 text-[10px] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            title="Delete message"
                            onClick={() => void handleSoftDelete(msg)}
                            className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-red-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Message Body or Inline Edit */}
                {editingMsgId === msg.id ? (
                  <div className="mt-1.5 space-y-1.5">
                    <textarea
                      value={editingDraft}
                      onChange={(e) => setEditingDraft(e.target.value)}
                      rows={2}
                      className="w-full rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-2 py-1 text-xs focus:outline-none"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingMsgId(null)}
                        className="rounded px-2 py-0.5 text-[11px] text-[var(--muted)] hover:bg-[var(--hover)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(msg)}
                        className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-foreground)]"
                      >
                        <Check className="h-3 w-3" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 space-y-1.5 pl-7">
                    {(msg.anchorData as CollabAnchorData | null)?.gifUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          data-testid="chat-message-gif"
                          src={(msg.anchorData as CollabAnchorData).gifUrl}
                          alt={(msg.anchorData as CollabAnchorData).gifTitle || msg.body}
                          className="max-h-40 w-auto max-w-full rounded-lg border border-[var(--border-subtle)] object-contain"
                        />
                        {msg.body &&
                          msg.body !== (msg.anchorData as CollabAnchorData).gifTitle && (
                            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)]">
                              {msg.body}
                            </p>
                          )}
                      </>
                    ) : (
                      <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)]">
                        {msg.body}
                      </p>
                    )}
                  </div>
                )}

                {/* Nested Thread Replies */}
                {replies.length > 0 && (
                  <div className="mt-2 space-y-1.5 border-l-2 border-[var(--border)] pl-2.5 ml-3">
                    {replies.map((reply) => (
                      <div key={reply.id} className="text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold">
                            {reply.authorName}
                          </span>
                          <span className="text-[10px] text-[var(--muted)]">
                            {formatRelativeTime(reply.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-[var(--foreground)]">
                          {reply.body}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Inline Reply Box */}
                {replyTargetId === msg.id && (
                  <div className="mt-2 flex items-center gap-1.5 pl-6">
                    <input
                      type="text"
                      autoFocus
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSendReply(msg.id);
                        }
                      }}
                      placeholder="Reply to thread..."
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSendReply(msg.id)}
                      className="rounded-lg bg-[var(--accent)] p-1.5 text-[var(--accent-foreground)] hover:opacity-90"
                    >
                      <Send className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Live Typing Indicator */}
      {typingPeers.length > 0 && (
        <div className="px-3.5 py-1 text-[11px] text-[var(--muted)]">
          {typingPeers.map((u) => u.name).join(", ")}{" "}
          {typingPeers.length === 1 ? "is" : "are"} typing...
        </div>
      )}

      {/* Composer Footer */}
      <div className="border-t border-[var(--border-subtle)] p-3">
        {pendingAnchor && (
          <div
            data-testid="chat-pending-anchor"
            className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2.5 py-1 text-[11px]"
          >
            <span className="truncate font-medium text-[var(--accent)]">
              Attaching to:{" "}
              {pendingAnchor.anchorData.cardTitle ||
                pendingAnchor.anchorData.quoteText ||
                `Canvas (${pendingAnchor.anchorData.worldX}, ${pendingAnchor.anchorData.worldY})`}
            </span>
            <button
              type="button"
              onClick={clearPendingAnchor}
              aria-label="Clear pending thread anchor"
              className="text-[var(--muted)] hover:text-[var(--foreground)]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {!user ? (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-xs">
            <span className="text-[var(--muted)]">
              {pendingAnchor
                ? "Sign in to post this comment"
                : "Sign in to join chat"}
            </span>
            <Link
              href="/login"
              className="font-medium text-[var(--accent)] hover:underline"
            >
              Sign in
            </Link>
          </div>
        ) : !canCommentDoc ? (
          <div className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-center text-[11px] text-[var(--muted)]">
            {collab.isPublic && !collab.publicAllowComments
              ? "Public comments are disabled by the owner."
              : "View-only access — commenting is disabled."}
          </div>
        ) : (
          <form onSubmit={handleSend} className="relative space-y-2">
            {/* Emoji / GIF Picker Popover */}
            {composerTray !== "none" && (
              <div className="absolute bottom-full left-0 right-0 z-30 mb-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-2xl">
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-0.5 text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setComposerTray("emoji")}
                      className={`rounded-md px-2 py-0.5 ${
                        composerTray === "emoji"
                          ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                          : "text-[var(--muted)]"
                      }`}
                    >
                      Emoji
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerTray("gif")}
                      className={`rounded-md px-2 py-0.5 ${
                        composerTray === "gif"
                          ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                          : "text-[var(--muted)]"
                      }`}
                    >
                      GIFs
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="Close picker"
                    onClick={() => setComposerTray("none")}
                    className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {composerTray === "emoji" ? (
                  <UnifiedEmojiPicker
                    maxHeightClass="h-44"
                    onSelect={(emoji) => {
                      setComposerText((prev) => `${prev}${emoji}`);
                      composerInputRef.current?.focus();
                    }}
                  />
                ) : (
                  <ChatGifPicker
                    onSelect={(gif) => void handleSendGif(gif)}
                    onClose={() => setComposerTray("none")}
                  />
                )}
              </div>
            )}

            {/* @mention autocomplete */}
            {matchingMentions.length > 0 && (
              <div className="absolute bottom-full left-0 right-0 z-20 mb-1.5 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl">
                {matchingMentions.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => {
                      const handle = person.name.replace(/\s+/g, "");
                      setComposerText((prev) =>
                        prev.replace(/@([a-zA-Z0-9_]*)$/, `@${handle} `),
                      );
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-[var(--hover)]"
                  >
                    <span
                      style={{
                        backgroundColor: pickCollaboratorColor(person.id),
                      }}
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                    >
                      {person.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="font-medium">{person.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-end gap-1 rounded-xl border border-[var(--border)] bg-[var(--background)] p-1.5 focus-within:border-[var(--accent)]">
              <button
                type="button"
                data-testid="chat-emoji-btn"
                title="Insert emoji"
                aria-label="Insert emoji"
                onClick={() =>
                  setComposerTray((t) => (t === "emoji" ? "none" : "emoji"))
                }
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  composerTray === "emoji"
                    ? "bg-[var(--active)] text-[var(--foreground)]"
                    : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                }`}
              >
                <Smile className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-testid="chat-gif-btn"
                title="Send GIF reaction"
                aria-label="Send GIF reaction"
                onClick={() =>
                  setComposerTray((t) => (t === "gif" ? "none" : "gif"))
                }
                className={`inline-flex h-7 shrink-0 items-center gap-0.5 rounded-lg px-1.5 text-[10px] font-bold transition-colors ${
                  composerTray === "gif"
                    ? "bg-[var(--active)] text-[var(--foreground)]"
                    : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                }`}
              >
                <Film className="h-3 w-3" />
                <span>GIF</span>
              </button>
              <textarea
                ref={composerInputRef}
                data-testid="collab-chat-input"
                value={composerText}
                onChange={(e) => {
                  setComposerText(e.target.value);
                  notifyTyping(e.target.value.trim().length > 0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={2}
                placeholder={
                  pendingAnchor
                    ? "Write a comment..."
                    : "Message collaborators... (@ to mention)"
                }
                className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="collab-chat-send"
                disabled={!composerText.trim() || sending}
                aria-label="Send message"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        )}
      </div>
    </aside>
  );
}

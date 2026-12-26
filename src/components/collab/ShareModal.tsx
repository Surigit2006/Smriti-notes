"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRightLeft,
  Check,
  Clock,
  Copy,
  Crown,
  FolderLock,
  Globe,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useSyncStatus } from "@/components/SyncProvider";
import { pushNoteToCloudNow } from "@/database/syncEngine";
import { useOptionalCollab } from "./CollabContext";
import {
  membershipLabel,
  pickCollaboratorColor,
  roleLabel,
  type CollaboratorMembershipType,
  type CollaboratorRole,
  type LinkSharePolicy,
  type SharingSummaryDTO,
} from "@/lib/collab/types";

interface ShareModalProps {
  noteTitle?: string;
}

type ShareTab = "people" | "public" | "activity";

function describeAuditAction(action: string, meta: Record<string, unknown> | null): string {
  switch (action) {
    case "COLLABORATOR_ADDED":
      return `Added collaborator (${String(meta?.membershipType ?? "GUEST")} · ${String(meta?.role ?? "EDITOR")})`;
    case "COLLABORATOR_REMOVED":
      return "Removed collaborator access";
    case "COLLABORATOR_LEFT":
      return "Left shared document";
    case "ROLE_CHANGED":
      return `Changed role (${String(meta?.previousRole ?? "")} → ${String(meta?.nextRole ?? "")})`;
    case "CO_OWNER_GRANTED":
      return "Granted Shared Ownership (Co-owner)";
    case "MEMBERSHIP_CHANGED":
      return `Updated membership to ${String(meta?.membershipType ?? "MEMBER")}`;
    case "OWNERSHIP_TRANSFERRED":
      return `Transferred primary ownership to ${String(meta?.toUserName ?? "member")}`;
    case "INVITE_CREATED":
      return `Created ${String(meta?.membershipType ?? "GUEST")} invite (${String(meta?.role ?? "EDITOR")})`;
    case "INVITE_ACCEPTED":
      return `Accepted invite (${String(meta?.membershipType ?? "GUEST")} · ${String(meta?.grantedRole ?? "")})`;
    case "ACCESS_REQUESTED":
      return `Requested ${String(meta?.requestedMembership ?? "MEMBER")} · ${String(meta?.requestedRole ?? "EDITOR")} access`;
    case "REQUEST_APPROVED":
      return `Accepted request (${String(meta?.grantedMembership ?? "MEMBER")} · ${String(meta?.grantedRole ?? "")})`;
    case "REQUEST_DECLINED":
      return "Declined access request";
    case "DOC_LOCKED":
      return "Locked document against collaborator edits";
    case "DOC_UNLOCKED":
      return "Unlocked document for editing";
    case "PUBLISHED_PUBLIC":
      return "Published document to Public";
    case "UNPUBLISHED_PUBLIC":
      return "Changed document visibility from Public";
    case "LINK_POLICY_CHANGED":
      return `Updated link access (${String(meta?.sharePolicy ?? "PRIVATE")})`;
    default:
      return action.replaceAll("_", " ").toLowerCase();
  }
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      // Non-JSON response (e.g., Cloudflare HTML/plain-text 5xx)
    }
  }
  if (res.status >= 500) {
    return `${fallback} (Server returned HTTP ${res.status}. Please retry in a moment.)`;
  }
  if (res.status === 429) {
    return `${fallback} (Rate limited — please wait a few seconds and retry.)`;
  }
  return res.status ? `${fallback} (HTTP ${res.status})` : fallback;
}

export function ShareModal({ noteTitle }: ShareModalProps) {
  const collab = useOptionalCollab();
  const { user, triggerSync } = useSyncStatus();

  const noteId = collab?.noteId ?? null;
  const open = collab?.shareOpen ?? false;
  const collabClient = collab?.client ?? null;
  const shareToken = collab?.shareToken ?? null;

  const [activeTab, setActiveTab] = useState<ShareTab>("people");
  const [summary, setSummary] = useState<SharingSummaryDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Invite controls
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<CollaboratorRole>("EDITOR");
  const [inviteMembership, setInviteMembership] =
    useState<CollaboratorMembershipType>("GUEST");
  const [guestExpiryDays, setGuestExpiryDays] = useState<string>("never");
  const [requireApproval, setRequireApproval] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);

  // Copy & link states
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareLinkUrl, setShareLinkUrl] = useState<string | null>(null);

  // Transfer ownership confirmation state
  const [transferTarget, setTransferTarget] = useState<{
    userId: string;
    name: string;
  } | null>(null);
  const [transferPrevRole, setTransferPrevRole] = useState<
    "CO_OWNER" | "EDITOR"
  >("CO_OWNER");
  const [transferring, setTransferring] = useState(false);

  // Access request form (for non-owners)
  const [requestRole, setRequestRole] = useState<CollaboratorRole>("EDITOR");
  const [requestMembership, setRequestMembership] =
    useState<CollaboratorMembershipType>("MEMBER");
  const [requestMessage, setRequestMessage] = useState("");
  const [requesting, setRequesting] = useState(false);

  const ensureNotePersisted = collab?.ensureNotePersisted;

  const fetchSharing = useCallback(async () => {
    if (!noteId || !user) return;
    setLoading(true);
    setError(null);
    try {
      await ensureNotePersisted?.();
      const qs = shareToken
        ? `?shareToken=${encodeURIComponent(shareToken)}`
        : "";
      let res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/sharing${qs}`,
        { credentials: "include" },
      );

      // Brief single automatic retry on transient edge/DB 5xx glitches
      if (res.status >= 500 && res.status < 600) {
        await new Promise((r) => setTimeout(r, 400));
        res = await fetch(
          `/api/collab/${encodeURIComponent(noteId)}/sharing${qs}`,
          { credentials: "include" },
        );
      }

      if (res.status === 404) {
        let syncErrMessage: string | null = null;
        await triggerSync();
        try {
          await pushNoteToCloudNow(noteId);
        } catch (syncErr) {
          syncErrMessage =
            syncErr instanceof Error
              ? syncErr.message
              : "Could not sync this document to the cloud.";
        }
        await collabClient?.ensureConnected();
        res = await fetch(
          `/api/collab/${encodeURIComponent(noteId)}/sharing${qs}`,
          { credentials: "include" },
        );
        if (res.status === 404 && syncErrMessage) {
          throw new Error(syncErrMessage);
        }
      }

      if (!res.ok) {
        const message = await readApiError(
          res,
          "Unable to load sharing details.",
        );
        throw new Error(message);
      }

      const data = (await res.json()) as SharingSummaryDTO;
      setSummary(data);
      const clientIsShared = Boolean(
        collabClient?.getSnapshot().isSharedOrPublic,
      );
      if (data.isSharedOrPublic || clientIsShared) {
        void collabClient?.refreshAccessState();
      } else {
        void collabClient?.ensureConnected();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load sharing state.",
      );
    } finally {
      setLoading(false);
    }
  }, [noteId, user, triggerSync, collabClient, shareToken, ensureNotePersisted]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setActiveTab("people");
      setCreatedInviteUrl(null);
      setTransferTarget(null);
      if (noteId && typeof window !== "undefined") {
        let savedUrl: string | null = null;
        try {
          savedUrl = window.localStorage.getItem(`smriti-share-link:${noteId}`);
        } catch {
          savedUrl = null;
        }
        setShareLinkUrl(savedUrl);
      } else {
        setShareLinkUrl(null);
      }
      void fetchSharing();
    });
    return () => {
      cancelled = true;
    };
  }, [open, noteId, fetchSharing]);

  useEffect(() => {
    if (!open || !collab) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        collab.setShareOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, collab]);

  if (!open || !collab || !noteId) return null;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const canManage =
    summary?.effectiveRole === "OWNER" ||
    summary?.effectiveRole === "CO_OWNER";
  const isPrimaryOwner = Boolean(summary?.isPrimaryOwner);
  const canInviteUsers = canManage || Boolean(summary?.canReshare);

  const assignableRoles: CollaboratorRole[] = isPrimaryOwner
    ? ["CO_OWNER", "EDITOR", "COMMENTER", "VIEWER"]
    : ["EDITOR", "COMMENTER", "VIEWER"];

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteId || inviting) return;
    setInviting(true);
    setError(null);
    setCreatedInviteUrl(null);

    try {
      const guestDays =
        inviteMembership === "GUEST" && guestExpiryDays !== "never"
          ? Number(guestExpiryDays)
          : null;

      const res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/invites`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: inviteEmail.trim() || undefined,
            role: inviteRole,
            membershipType: inviteMembership,
            requireApproval:
              requireApproval ||
              (inviteMembership === "MEMBER" && !inviteEmail.trim()),
            maxUses: inviteEmail.trim() ? 1 : 25,
            guestExpiresInDays: guestDays,
          }),
        },
      );

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        invite?: { invitePath: string };
      };

      if (!res.ok) {
        throw new Error(data.error || "Failed to send invite.");
      }

      if (data.invite?.invitePath && typeof window !== "undefined") {
        const full = `${window.location.origin}${data.invite.invitePath}`;
        setCreatedInviteUrl(full);
        await copyText(full, "invite");
      }

      setInviteEmail("");
      await fetchSharing();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite failed.");
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateCollaborator = async (
    targetUserId: string,
    patch: {
      role?: CollaboratorRole;
      membershipType?: CollaboratorMembershipType;
      canReshare?: boolean;
      expiresAt?: string | null;
    },
  ) => {
    if (!noteId) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/collaborators/${encodeURIComponent(targetUserId)}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Permission update failed.");
      }
      await fetchSharing();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permission update failed.");
    }
  };

  const handleRemoveCollaborator = async (targetUserId: string) => {
    if (!noteId) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/collaborators/${encodeURIComponent(targetUserId)}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Unable to remove collaborator.");
      }
      if (user && targetUserId === user.id) {
        collab.setShareOpen(false);
        await triggerSync();
        return;
      }
      await fetchSharing();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Remove failed.");
    }
  };

  const handleReviewRequest = async (
    requestId: string,
    decision: "APPROVE" | "DECLINE",
    grantedRole?: CollaboratorRole,
    grantedMembership?: CollaboratorMembershipType,
  ) => {
    if (!noteId) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/requests`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requestId,
            decision,
            grantedRole,
            grantedMembership,
          }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Could not process request.");
      }
      await fetchSharing();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request update failed.");
    }
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteId || requesting) return;
    setRequesting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/requests`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requestedRole: requestRole,
            requestedMembership: requestMembership,
            message: requestMessage.trim() || undefined,
            shareToken: collab.shareToken ?? undefined,
          }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Could not submit request.");
      }
      setRequestMessage("");
      await fetchSharing();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setRequesting(false);
    }
  };

  const handleTransferOwnership = async () => {
    if (!noteId || !transferTarget || transferring) return;
    setTransferring(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/transfer`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUserId: transferTarget.userId,
            previousOwnerRole: transferPrevRole,
          }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Ownership transfer failed.");
      }
      setTransferTarget(null);
      await triggerSync();
      await fetchSharing();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ownership transfer failed.",
      );
    } finally {
      setTransferring(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!noteId) return;
    await fetch(
      `/api/collab/${encodeURIComponent(noteId)}/invites?inviteId=${encodeURIComponent(inviteId)}`,
      {
        method: "DELETE",
        credentials: "include",
      },
    );
    await fetchSharing();
  };

  const updateSharingSettings = async (patch: {
    sharePolicy?: LinkSharePolicy;
    rotateToken?: boolean;
    isPublic?: boolean;
    publicAllowComments?: boolean;
    publicAllowCopy?: boolean;
    publicSearchIndex?: boolean;
    publicExpiresAt?: string | null;
    isLocked?: boolean;
    requireMemberApproval?: boolean;
  }) => {
    if (!noteId) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/collab/${encodeURIComponent(noteId)}/sharing`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        shareToken?: string | null;
        sharePolicy?: LinkSharePolicy;
        isPublic?: boolean;
      };
      if (!res.ok) {
        throw new Error(data.error || "Could not update sharing settings.");
      }
      if (data.shareToken && typeof window !== "undefined") {
        const nextUrl = `${window.location.origin}/?note=${encodeURIComponent(noteId)}&share=${encodeURIComponent(data.shareToken)}`;
        setShareLinkUrl(nextUrl);
        try {
          window.localStorage.setItem(`smriti-share-link:${noteId}`, nextUrl);
        } catch {
          // Ignore storage quota errors
        }
      } else if (patch.sharePolicy === "PRIVATE" && !patch.isPublic) {
        setShareLinkUrl(null);
        try {
          window.localStorage.removeItem(`smriti-share-link:${noteId}`);
        } catch {
          // Ignore storage errors
        }
      }
      await fetchSharing();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    }
  };

  const handleToggleFolderPrivacy = async () => {
    if (!summary?.folderInfo) return;
    const nextIsPrivate = !summary.folderInfo.isPrivate;
    const res = await fetch(
      `/api/folders/${encodeURIComponent(summary.folderInfo.id)}/sharing`,
      {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPrivate: nextIsPrivate,
          sharePolicy: nextIsPrivate ? "PRIVATE" : "VIEW",
        }),
      },
    );
    if (res.ok) {
      await triggerSync();
      await fetchSharing();
    }
  };

  const visibilityMode: "PRIVATE" | "SHARED" | "PUBLIC" = summary?.isPublic
    ? "PUBLIC"
    : summary?.isSharedOrPublic
      ? "SHARED"
      : "PRIVATE";

  return (
    <div
      data-testid="share-modal-backdrop"
      onClick={() => collab.setShareOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        data-testid="share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 id="share-modal-title" className="truncate text-sm font-semibold">
                Share {noteTitle?.trim() || "document"}
              </h2>
              {summary?.isLocked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-500">
                  <Lock className="h-2.5 w-2.5" />
                  Locked
                </span>
              )}
              {summary?.isPublic && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-500">
                  <Globe className="h-2.5 w-2.5" />
                  Public
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--muted)]">
              Guests, owner-approved Members, Shared Ownership &amp; Public controls
            </p>
          </div>
          <button
            type="button"
            onClick={() => collab.setShareOpen(false)}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {!user ? (
          <div className="px-6 py-8 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--accent)]">
              <Users className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium">Sign in to share &amp; collaborate</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Real-time co-editing, Guest/Member invitations, and Chat require a signed-in account.
            </p>
            <Link
              href="/login"
              className="mt-4 inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
            >
              Sign in to continue
            </Link>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Tabs */}
            <div className="flex items-center gap-1 border-b border-[var(--border-subtle)] px-5 py-2">
              <button
                type="button"
                onClick={() => setActiveTab("people")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeTab === "people"
                    ? "bg-[var(--active)] text-[var(--foreground)]"
                    : "text-[var(--muted)] hover:bg-[var(--hover)]"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>People</span>
                {summary && summary.pendingRequests.length > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {summary.pendingRequests.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                data-testid="share-tab-public"
                onClick={() => setActiveTab("public")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeTab === "public"
                    ? "bg-[var(--active)] text-[var(--foreground)]"
                    : "text-[var(--muted)] hover:bg-[var(--hover)]"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Public &amp; Rules</span>
              </button>

              {canManage && (
                <button
                  type="button"
                  onClick={() => setActiveTab("activity")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeTab === "activity"
                      ? "bg-[var(--active)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--hover)]"
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  <span>Activity</span>
                </button>
              )}
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {error && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  <span className="min-w-0 flex-1">{error}</span>
                  {!loading && (
                    <button
                      type="button"
                      onClick={() => void fetchSharing()}
                      className="shrink-0 rounded-md border border-red-500/40 px-2 py-0.5 text-[11px] font-medium text-red-300 transition-colors hover:bg-red-500/20"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {loading && !summary ? (
                <div className="flex items-center gap-2 py-6 text-xs text-[var(--muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading workspace permissions...</span>
                </div>
              ) : summary && activeTab === "people" ? (
                <>
                  {/* Invite Bar */}
                  {canInviteUsers && (
                    <form onSubmit={handleInviteSubmit} className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="email"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="Email address (or blank for invite link)"
                          className="min-w-[180px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <select
                          value={inviteMembership}
                          onChange={(e) => {
                            const nextM = e.target
                              .value as CollaboratorMembershipType;
                            setInviteMembership(nextM);
                            if (nextM === "MEMBER" && !inviteEmail.trim()) {
                              setRequireApproval(true);
                            }
                          }}
                          disabled={!canManage}
                          aria-label="Invite membership type"
                          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs font-medium focus:outline-none disabled:opacity-60"
                        >
                          <option value="GUEST">Guest</option>
                          {canManage && <option value="MEMBER">Member</option>}
                        </select>
                        <select
                          value={inviteRole}
                          onChange={(e) => {
                            const r = e.target.value as CollaboratorRole;
                            setInviteRole(r);
                            if (r === "CO_OWNER") setInviteMembership("MEMBER");
                          }}
                          aria-label="Invite permission role"
                          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs font-medium focus:outline-none"
                        >
                          {assignableRoles.map((r) => (
                            <option key={r} value={r}>
                              {roleLabel(r)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          disabled={inviting}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-60"
                        >
                          {inviting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <UserPlus className="h-3.5 w-3.5" />
                          )}
                          <span>Invite</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                        {inviteMembership === "GUEST" ? (
                          <label className="inline-flex items-center gap-1.5">
                            <Clock className="h-3 w-3" />
                            <span>Guest expiry:</span>
                            <select
                              value={guestExpiryDays}
                              onChange={(e) => setGuestExpiryDays(e.target.value)}
                              className="rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 text-[11px]"
                            >
                              <option value="never">No expiry</option>
                              <option value="1">24 hours</option>
                              <option value="7">7 days</option>
                              <option value="30">30 days</option>
                            </select>
                          </label>
                        ) : (
                          <span>
                            Member links enter the Owner acceptance queue
                          </span>
                        )}

                        {!inviteEmail.trim() && (
                          <label className="inline-flex cursor-pointer items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={
                                requireApproval || inviteMembership === "MEMBER"
                              }
                              onChange={(e) =>
                                setRequireApproval(e.target.checked)
                              }
                              className="rounded border-[var(--border)]"
                            />
                            <span>Require owner acceptance</span>
                          </label>
                        )}
                      </div>

                      {createdInviteUrl && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-2 text-xs">
                          <span className="truncate text-[var(--foreground)]">
                            {createdInviteUrl}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(createdInviteUrl, "invite")}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--surface)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--hover)]"
                          >
                            {copiedKey === "invite" ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-500" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </form>
                  )}

                  {/* Pending Owner Acceptance Queue */}
                  {canManage && summary.pendingRequests.length > 0 && (
                    <div
                      data-testid="pending-requests-queue"
                      className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/8 p-3"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-500">
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>
                          Awaiting your acceptance ({summary.pendingRequests.length})
                        </span>
                      </div>
                      <div className="space-y-2">
                        {summary.pendingRequests.map((req) => (
                          <div
                            key={req.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-medium">
                                <span className="truncate">
                                  {req.requesterName}
                                </span>
                                <span className="rounded-full border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                                  {membershipLabel(req.requestedMembership)} ·{" "}
                                  {roleLabel(req.requestedRole)}
                                </span>
                              </div>
                              <div className="truncate text-[11px] text-[var(--muted)]">
                                {req.requesterEmail}
                                {req.message ? ` — "${req.message}"` : ""}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                data-testid={`approve-request-${req.requesterEmail}`}
                                onClick={() =>
                                  void handleReviewRequest(
                                    req.id,
                                    "APPROVE",
                                    req.requestedRole,
                                    req.requestedMembership,
                                  )
                                }
                                className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleReviewRequest(req.id, "DECLINE")
                                }
                                className="rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--muted)] hover:bg-[var(--hover)]"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Transfer Ownership Inline Confirmation */}
                  {transferTarget && (
                    <div
                      data-testid="transfer-ownership-confirm"
                      className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2 font-semibold">
                        <Crown className="h-4 w-4 text-amber-500" />
                        <span>
                          Transfer Primary Ownership to {transferTarget.name}?
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--muted)]">
                        {transferTarget.name} will become the Primary Owner of
                        this document. Choose your role afterwards:
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={transferPrevRole}
                          onChange={(e) =>
                            setTransferPrevRole(
                              e.target.value as "CO_OWNER" | "EDITOR",
                            )
                          }
                          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                        >
                          <option value="CO_OWNER">
                            Keep me as Co-owner (Shared ownership)
                          </option>
                          <option value="EDITOR">Make me Editor</option>
                        </select>
                        <button
                          type="button"
                          disabled={transferring}
                          onClick={() => void handleTransferOwnership()}
                          className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-60"
                        >
                          {transferring ? "Transferring..." : "Confirm transfer"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTransferTarget(null)}
                          className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)] hover:bg-[var(--hover)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* People with access */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      People with access
                    </div>

                    <div className="space-y-1">
                      {/* Primary Owner Row */}
                      <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            style={{
                              backgroundColor: pickCollaboratorColor(
                                summary.owner.userId,
                              ),
                            }}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                          >
                            {summary.owner.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium">
                              {summary.owner.name}
                              {summary.owner.userId === user.id ? " (you)" : ""}
                            </div>
                            <div className="truncate text-[11px] text-[var(--muted)]">
                              {summary.owner.email}
                            </div>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
                          <Crown className="h-3 w-3 text-amber-500" />
                          Primary Owner
                        </span>
                      </div>

                      {/* Collaborator Rows */}
                      {summary.collaborators.map((person) => {
                        const isSelf = person.userId === user.id;
                        const canEditPerson =
                          canManage &&
                          (isPrimaryOwner || person.role !== "CO_OWNER");
                        return (
                          <div
                            key={person.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--surface-subtle)]"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                style={{ backgroundColor: person.cursorColor }}
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                              >
                                {person.name.charAt(0).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-medium">
                                  <span className="truncate">
                                    {person.name}
                                    {isSelf ? " (you)" : ""}
                                  </span>
                                  {canEditPerson && person.role !== "CO_OWNER" ? (
                                    <button
                                      type="button"
                                      title="Toggle Member / Guest"
                                      onClick={() =>
                                        void handleUpdateCollaborator(
                                          person.userId,
                                          {
                                            membershipType:
                                              person.membershipType === "MEMBER"
                                                ? "GUEST"
                                                : "MEMBER",
                                          },
                                        )
                                      }
                                      className="rounded-full border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--foreground)]"
                                    >
                                      {membershipLabel(person.membershipType)}
                                    </button>
                                  ) : (
                                    <span className="rounded-full border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                                      {membershipLabel(person.membershipType)}
                                    </span>
                                  )}
                                </div>
                                <div className="truncate text-[11px] text-[var(--muted)]">
                                  {person.email}
                                  {person.expiresAt
                                    ? ` · expires ${new Date(person.expiresAt).toLocaleDateString()}`
                                    : ""}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {canEditPerson ? (
                                <>
                                  <select
                                    value={person.role}
                                    onChange={(e) =>
                                      void handleUpdateCollaborator(
                                        person.userId,
                                        {
                                          role: e.target.value as CollaboratorRole,
                                        },
                                      )
                                    }
                                    aria-label={`Role for ${person.name}`}
                                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--background)] px-2 py-1 text-[11px] font-medium focus:outline-none"
                                  >
                                    {assignableRoles.map((r) => (
                                      <option key={r} value={r}>
                                        {roleLabel(r)}
                                      </option>
                                    ))}
                                  </select>

                                  {person.membershipType === "MEMBER" &&
                                    person.role !== "CO_OWNER" && (
                                      <button
                                        type="button"
                                        title={
                                          person.canReshare
                                            ? "Resharing guests enabled (click to disable)"
                                            : "Allow member to invite guests"
                                        }
                                        onClick={() =>
                                          void handleUpdateCollaborator(
                                            person.userId,
                                            { canReshare: !person.canReshare },
                                          )
                                        }
                                        className={`rounded p-1 text-[11px] ${
                                          person.canReshare
                                            ? "text-[var(--accent)] bg-[var(--accent)]/10"
                                            : "text-[var(--muted)] hover:bg-[var(--hover)]"
                                        }`}
                                      >
                                        <UserPlus className="h-3.5 w-3.5" />
                                      </button>
                                    )}

                                  {isPrimaryOwner && (
                                    <button
                                      type="button"
                                      data-testid={`transfer-owner-${person.email}`}
                                      title="Transfer primary ownership"
                                      onClick={() =>
                                        setTransferTarget({
                                          userId: person.userId,
                                          name: person.name,
                                        })
                                      }
                                      className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-amber-500"
                                    >
                                      <ArrowRightLeft className="h-3.5 w-3.5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    title="Remove access"
                                    onClick={() =>
                                      void handleRemoveCollaborator(
                                        person.userId,
                                      )
                                    }
                                    className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-red-500"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] text-[var(--muted)]">
                                    {roleLabel(person.role)}
                                  </span>
                                  {isSelf && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleRemoveCollaborator(
                                          person.userId,
                                        )
                                      }
                                      className="rounded border border-[var(--border)] px-2 py-0.5 text-[10px] text-red-400 hover:bg-red-500/10"
                                    >
                                      Leave
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Pending Invites */}
                      {canManage &&
                        summary.pendingInvites.map((inv) => (
                          <div
                            key={inv.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)]/60 px-2 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium">
                                {inv.email ?? "Invite link"}
                              </div>
                              <div className="text-[11px] text-[var(--muted)]">
                                {membershipLabel(inv.membershipType)} ·{" "}
                                {roleLabel(inv.role)} ·{" "}
                                {inv.requireApproval ? "Needs acceptance · " : ""}
                                {inv.usedCount}/{inv.maxUses} used
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleRevokeInvite(inv.id)}
                              className="rounded px-2 py-1 text-[11px] font-medium text-red-400 hover:bg-red-500/10"
                            >
                              Revoke
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Non-owner Request Member / Edit Access Card */}
                  {!canManage && summary.owner.userId !== user.id && (
                    <div
                      data-testid="request-access-card"
                      className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-3"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>Request Member or Elevated Access</span>
                      </div>
                      {summary.myPendingRequest ? (
                        <p className="text-[11px] text-amber-500">
                          Your request for{" "}
                          <strong>
                            {membershipLabel(
                              summary.myPendingRequest.requestedMembership,
                            )}{" "}
                            · {roleLabel(summary.myPendingRequest.requestedRole)}
                          </strong>{" "}
                          is awaiting owner acceptance.
                        </p>
                      ) : (
                        <form
                          onSubmit={handleRequestAccess}
                          className="space-y-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={requestMembership}
                              onChange={(e) =>
                                setRequestMembership(
                                  e.target.value as CollaboratorMembershipType,
                                )
                              }
                              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                            >
                              <option value="MEMBER">Request Member</option>
                              <option value="GUEST">Request Guest</option>
                            </select>
                            <select
                              value={requestRole}
                              onChange={(e) =>
                                setRequestRole(
                                  e.target.value as CollaboratorRole,
                                )
                              }
                              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                            >
                              <option value="EDITOR">Can edit</option>
                              <option value="COMMENTER">Can comment</option>
                              <option value="CO_OWNER">Co-owner</option>
                            </select>
                            <button
                              type="submit"
                              data-testid="submit-access-request-btn"
                              disabled={requesting}
                              className="ml-auto rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-60"
                            >
                              {requesting ? "Sending..." : "Send request"}
                            </button>
                          </div>
                          <input
                            type="text"
                            value={requestMessage}
                            onChange={(e) => setRequestMessage(e.target.value)}
                            placeholder="Optional note to owner (e.g. joining project team)"
                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs placeholder:text-[var(--muted)] focus:outline-none"
                          />
                        </form>
                      )}
                    </div>
                  )}
                </>
              ) : summary && activeTab === "public" ? (
                <div className="space-y-4">
                  {/* Visibility Mode Switcher */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Visibility (controls Chat availability)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-1">
                      {(
                        [
                          { id: "PRIVATE", label: "Private", icon: Lock },
                          { id: "SHARED", label: "Shared", icon: Users },
                          { id: "PUBLIC", label: "Public", icon: Globe },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = visibilityMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!canManage}
                            onClick={() => {
                              if (opt.id === "PRIVATE") {
                                void updateSharingSettings({
                                  sharePolicy: "PRIVATE",
                                  isPublic: false,
                                });
                              } else if (opt.id === "SHARED") {
                                void updateSharingSettings({
                                  isPublic: false,
                                  sharePolicy:
                                    summary.sharePolicy === "PRIVATE"
                                      ? "PRIVATE"
                                      : summary.sharePolicy,
                                });
                              } else {
                                void updateSharingSettings({
                                  isPublic: true,
                                  sharePolicy:
                                    summary.sharePolicy === "PRIVATE"
                                      ? "VIEW"
                                      : summary.sharePolicy,
                                });
                              }
                            }}
                            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                              active
                                ? "bg-[var(--active)] text-[var(--foreground)] shadow-xs"
                                : "text-[var(--muted)] hover:bg-[var(--hover)]"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-[var(--muted)]">
                      {visibilityMode === "PRIVATE"
                        ? "Private mode: only you have access and collaborator Chat is hidden."
                        : visibilityMode === "SHARED"
                          ? "Shared mode: invited Members/Guests or link holders have access and Chat is open."
                          : "Public mode: open on the web with configurable view/comment/edit & export rules."}
                    </p>
                  </div>

                  {/* Public & Link Settings */}
                  {(summary.isPublic || summary.sharePolicy !== "PRIVATE") && (
                    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">
                          {summary.isPublic
                            ? "Public visitor permission"
                            : "Anyone with link permission"}
                        </span>
                        <select
                          disabled={!canManage}
                          value={summary.sharePolicy}
                          onChange={(e) =>
                            void updateSharingSettings({
                              sharePolicy: e.target.value as LinkSharePolicy,
                            })
                          }
                          aria-label="General link access"
                          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium disabled:opacity-60"
                        >
                          <option value="PRIVATE">Invite only</option>
                          <option value="VIEW">Can view</option>
                          <option value="COMMENT">Can comment &amp; chat</option>
                          <option value="EDIT">Can edit (signed in)</option>
                        </select>
                      </div>

                      {summary.isPublic && (
                        <>
                          <label className="flex items-center justify-between gap-2 text-xs">
                            <span>Allow public chat &amp; comments</span>
                            <input
                              type="checkbox"
                              disabled={!canManage}
                              checked={summary.publicAllowComments}
                              onChange={(e) =>
                                void updateSharingSettings({
                                  publicAllowComments: e.target.checked,
                                })
                              }
                            />
                          </label>

                          <label className="flex items-center justify-between gap-2 text-xs">
                            <span>Allow public copy &amp; export</span>
                            <input
                              type="checkbox"
                              disabled={!canManage}
                              checked={summary.publicAllowCopy}
                              onChange={(e) =>
                                void updateSharingSettings({
                                  publicAllowCopy: e.target.checked,
                                })
                              }
                            />
                          </label>

                          <label className="flex items-center justify-between gap-2 text-xs">
                            <span>Allow search engine indexing</span>
                            <input
                              type="checkbox"
                              disabled={!canManage}
                              checked={summary.publicSearchIndex}
                              onChange={(e) =>
                                void updateSharingSettings({
                                  publicSearchIndex: e.target.checked,
                                })
                              }
                            />
                          </label>

                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span>Public auto-expire</span>
                            <select
                              disabled={!canManage}
                              value={
                                summary.publicExpiresAt ? "custom" : "never"
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === "never") {
                                  void updateSharingSettings({
                                    publicExpiresAt: null,
                                  });
                                } else {
                                  const days = Number(val);
                                  const exp = new Date(
                                    Date.now() + days * 24 * 60 * 60 * 1000,
                                  ).toISOString();
                                  void updateSharingSettings({
                                    publicExpiresAt: exp,
                                  });
                                }
                              }}
                              className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px]"
                            >
                              <option value="never">Never</option>
                              <option value="1">24 hours</option>
                              <option value="7">7 days</option>
                              <option value="30">30 days</option>
                              {summary.publicExpiresAt && (
                                <option value="custom">
                                  Until{" "}
                                  {new Date(
                                    summary.publicExpiresAt,
                                  ).toLocaleDateString()}
                                </option>
                              )}
                            </select>
                          </div>
                        </>
                      )}

                      {canManage && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              void updateSharingSettings({ rotateToken: true })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] hover:bg-[var(--hover)]"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Rotate link</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void updateSharingSettings({
                                sharePolicy: "PRIVATE",
                                isPublic: false,
                              })
                            }
                            className="rounded-md border border-red-500/30 px-2 py-1 text-[11px] text-red-400 hover:bg-red-500/10"
                          >
                            Make Private
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Document Safeguards */}
                  {canManage && (
                    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        Document Safeguards
                      </div>

                      <label className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          {summary.isLocked ? (
                            <Lock className="h-3.5 w-3.5 text-amber-500" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5 text-[var(--muted)]" />
                          )}
                          <span>Lock document (read-only for Members/Guests)</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={summary.isLocked}
                          onChange={(e) =>
                            void updateSharingSettings({
                              isLocked: e.target.checked,
                            })
                          }
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 text-xs">
                        <span>Require owner acceptance for Member invites</span>
                        <input
                          type="checkbox"
                          checked={summary.requireMemberApproval}
                          onChange={(e) =>
                            void updateSharingSettings({
                              requireMemberApproval: e.target.checked,
                            })
                          }
                        />
                      </label>
                    </div>
                  )}

                  {/* Parent Collection Privacy */}
                  {summary.folderInfo && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FolderLock className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            Collection: {summary.folderInfo.name}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {summary.folderInfo.isPrivate
                              ? "Private folder (Chat hidden unless document is shared/public)"
                              : "Shared/Public folder (Chat enabled for folder items)"}
                          </div>
                        </div>
                      </div>
                      {isPrimaryOwner && (
                        <button
                          type="button"
                          onClick={() => void handleToggleFolderPrivacy()}
                          className="shrink-0 rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--hover)]"
                        >
                          {summary.folderInfo.isPrivate
                            ? "Share folder"
                            : "Make private"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : summary && activeTab === "activity" ? (
                <div className="space-y-2">
                  {summary.auditLogs.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--muted)]">
                      No sharing or permission activity recorded yet.
                    </p>
                  ) : (
                    summary.auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--foreground)]">
                            {log.actorName}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {describeAuditAction(log.action, log.meta)}
                          </div>
                        </div>
                        <span className="shrink-0 text-[10px] text-[var(--muted)]">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>

            {/* Footer */}
            {summary && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
                <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                  {visibilityMode === "PRIVATE" ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : visibilityMode === "PUBLIC" ? (
                    <Globe className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Users className="h-3.5 w-3.5 text-[var(--accent)]" />
                  )}
                  <span>
                    {visibilityMode === "PRIVATE"
                      ? "Private · Only you"
                      : visibilityMode === "PUBLIC"
                        ? `Public · ${summary.sharePolicy}`
                        : `Shared · ${summary.collaborators.length + 1} people`}
                  </span>
                </div>

                <button
                  type="button"
                  data-testid="copy-share-link-btn"
                  onClick={() => {
                    if (typeof window === "undefined") return;
                    const url =
                      shareLinkUrl ??
                      `${window.location.origin}/?note=${encodeURIComponent(noteId)}`;
                    void copyText(url, "link");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--hover)]"
                >
                  {copiedKey === "link" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Link copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

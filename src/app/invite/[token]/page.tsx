"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  FileText,
  LayoutGrid,
  Loader2,
  PenTool,
  Users,
  XCircle,
} from "lucide-react";
import { useSyncStatus } from "@/components/SyncProvider";
import {
  membershipLabel,
  roleLabel,
  type CollaboratorMembershipType,
  type CollaboratorRole,
} from "@/lib/collab/types";

interface InvitePreview {
  noteId: string;
  noteTitle: string;
  surface: "page" | "sketchbook" | "workbench";
  role: CollaboratorRole;
  membershipType?: CollaboratorMembershipType;
  requireApproval?: boolean;
  inviterName: string;
  expired: boolean;
  revoked: boolean;
  exhausted: boolean;
  valid: boolean;
}

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { user, sessionPending, triggerSync } = useSyncStatus();
  const token = params?.token ?? "";

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`/api/collab/invites/${encodeURIComponent(token)}/accept`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as
          | InvitePreview
          | { error?: string };
        if (!res.ok) {
          throw new Error(
            (data as { error?: string }).error || "Invite link not found.",
          );
        }
        if (!cancelled) {
          setPreview(data as InvitePreview);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load invite.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!token || accepting) return;
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/collab/invites/${encodeURIComponent(token)}/accept`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        status?: "ACCEPTED" | "PENDING_APPROVAL";
        noteId?: string;
        error?: string;
      };
      if (!res.ok || !data.noteId) {
        throw new Error(data.error || "Could not accept invite.");
      }
      if (data.status === "PENDING_APPROVAL") {
        setPendingApproval(true);
        setAccepting(false);
        return;
      }
      await triggerSync();
      router.push(`/?note=${encodeURIComponent(data.noteId)}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to accept invite.",
      );
      setAccepting(false);
    }
  };

  const SurfaceIcon =
    preview?.surface === "workbench"
      ? LayoutGrid
      : preview?.surface === "sketchbook"
        ? PenTool
        : FileText;

  const redirectTarget = `/invite/${encodeURIComponent(token)}`;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-4 text-[var(--foreground)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xl">
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
            <p className="text-xs text-[var(--muted)]">
              Validating collaboration invite...
            </p>
          </div>
        ) : error || !preview ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <XCircle className="h-8 w-8 text-red-500" />
            <h1 className="text-base font-semibold">Invite unavailable</h1>
            <p className="text-xs text-[var(--muted)]">
              {error || "This invite link is invalid."}
            </p>
            <Link
              href="/"
              className="mt-2 rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium hover:bg-[var(--hover)]"
            >
              Return to workspace
            </Link>
          </div>
        ) : !preview.valid ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <XCircle className="h-8 w-8 text-amber-500" />
            <h1 className="text-base font-semibold">
              {preview.revoked
                ? "Invite revoked"
                : preview.expired
                  ? "Invite expired"
                  : "Invite already used"}
            </h1>
            <p className="text-xs text-[var(--muted)]">
              Ask {preview.inviterName} to generate a fresh invite link for{" "}
              <strong>{preview.noteTitle}</strong>.
            </p>
            <Link
              href="/"
              className="mt-2 rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium hover:bg-[var(--hover)]"
            >
              Back to Smriti Notes
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
                <SurfaceIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                  Collaboration Invite
                </p>
                <h1 className="truncate text-base font-semibold">
                  {preview.noteTitle}
                </h1>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center gap-2 text-[var(--foreground)]">
                <Users className="h-4 w-4 text-[var(--accent)]" />
                <span>
                  <strong>{preview.inviterName}</strong> invited you to
                  collaborate
                </span>
              </div>
              <div className="text-[var(--muted)]">
                Access level:{" "}
                <span className="font-semibold text-[var(--foreground)]">
                  {roleLabel(preview.role)}
                </span>
                {preview.membershipType && (
                  <span className="ml-1.5 rounded-full border border-[var(--border)] px-1.5 py-0.5 text-[10px]">
                    {membershipLabel(preview.membershipType)}
                  </span>
                )}
              </div>
              {(preview.requireApproval || preview.membershipType === "MEMBER") && (
                <p className="text-[11px] text-amber-500">
                  Member / guarded invites require the owner to accept your request.
                </p>
              )}
            </div>

            {pendingApproval ? (
              <div
                data-testid="invite-pending-approval"
                className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-center text-xs"
              >
                <Clock className="mx-auto h-6 w-6 text-amber-500" />
                <p className="font-semibold text-[var(--foreground)]">
                  Request sent to owner
                </p>
                <p className="text-[var(--muted)]">
                  Your request to join as{" "}
                  {membershipLabel(preview.membershipType ?? "MEMBER")} is
                  waiting for {preview.inviterName} or a co-owner to accept.
                  Once accepted, it will appear in Shared with me automatically.
                </p>
                <Link
                  href="/"
                  className="inline-block rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-medium hover:bg-[var(--hover)]"
                >
                  Open Smriti Notes
                </Link>
              </div>
            ) : sessionPending ? (
              <div className="flex items-center justify-center py-2 text-xs text-[var(--muted)]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Checking account session...
              </div>
            ) : !user ? (
              <div className="space-y-2.5">
                <p className="text-xs text-[var(--muted)]">
                  Sign in or create an account to join this collaborative
                  workspace.
                </p>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/login?redirect=${encodeURIComponent(redirectTarget)}`}
                    className="flex-1 rounded-lg bg-[var(--accent)] py-2 text-center text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
                  >
                    Sign in
                  </Link>
                  <Link
                    href={`/signup?redirect=${encodeURIComponent(redirectTarget)}`}
                    className="flex-1 rounded-lg border border-[var(--border)] py-2 text-center text-xs font-medium hover:bg-[var(--hover)]"
                  >
                    Create account
                  </Link>
                </div>
              </div>
            ) : (
              <button
                type="button"
                data-testid="accept-invite-btn"
                disabled={accepting}
                onClick={() => void handleAccept()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] py-2.5 text-xs font-semibold text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {accepting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Joining...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Accept & Open {preview.surface}</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

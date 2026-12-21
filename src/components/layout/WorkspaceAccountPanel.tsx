"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CloudOff,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
} from "lucide-react";

import type { LocalWorkspace } from "@/database/dexie";
import { useSyncStatus } from "@/components/SyncProvider";

interface WorkspaceAccountPanelProps {
  workspaces: LocalWorkspace[];
  activeWorkspace?: LocalWorkspace | null;
  onSelectWorkspace?: (workspaceId: string) => void;
  onCreateWorkspace?: (name: string) => Promise<void>;
  onRenameWorkspace?: (workspaceId: string, name: string) => Promise<void>;
  onDeleteWorkspace?: (workspaceId: string) => Promise<void>;
  onClose: () => void;
}

/**
 * Shared Notion-style Account, Sync, Settings, and Workspace CRUD panel
 * reused by both Desktop Sidebar's account menu and Mobile/Tablet Home Hub.
 * Intentionally renders zero page/workspace numeric counts.
 */
export function WorkspaceAccountPanel({
  workspaces,
  activeWorkspace,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onClose,
}: WorkspaceAccountPanelProps) {
  const router = useRouter();
  const {
    user: syncUser,
    state: syncState,
    pendingCount,
    triggerSync,
    signOut,
  } = useSyncStatus();

  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [renamingWorkspaceId, setRenamingWorkspaceId] = useState<string | null>(
    null,
  );
  const [renameWorkspaceValue, setRenameWorkspaceValue] = useState("");
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  return (
    <div className="text-[var(--foreground)]">
      {/* Active Workspace Header */}
      <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-xs font-semibold ring-1 ring-[var(--border)]">
          {(
            activeWorkspace?.name ||
            syncUser?.name ||
            syncUser?.email ||
            "S"
          )
            .charAt(0)
            .toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold">
            {activeWorkspace?.name ||
              (syncUser
                ? `${syncUser.name || "User"}'s Workspace`
                : "Personal Workspace")}
          </div>
          <div className="truncate text-[11px] text-[var(--muted)]">
            {syncUser ? "Cloud synced" : "Local-first"}
          </div>
        </div>
        {syncState === "offline" && (
          <CloudOff
            size={14}
            aria-label="Offline"
            className="shrink-0 text-[var(--muted)]"
          />
        )}
      </div>

      <div className="my-1 h-px bg-[var(--border-subtle)]" />

      {syncUser && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            void triggerSync();
          }}
          className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--hover)]"
        >
          <RefreshCw size={14} className="text-[var(--muted)]" />
          <span>{pendingCount > 0 ? "Sync pending changes" : "Sync now"}</span>
        </button>
      )}

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          window.dispatchEvent(new CustomEvent("smriti:open-settings"));
        }}
        className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--hover)]"
      >
        <Settings size={14} className="text-[var(--muted)]" />
        <span>Settings</span>
      </button>

      <div className="my-1.5 h-px bg-[var(--border-subtle)]" />

      {/* Workspaces List & CRUD */}
      <div data-testid="workspace-switcher-list" className="px-1">
        <div className="px-1.5 pb-1 text-[11px] font-medium text-[var(--muted)]">
          <span className="block truncate">
            {syncUser?.email || "Workspaces"}
          </span>
        </div>

        <div className="max-h-44 space-y-0.5 overflow-y-auto">
          {workspaces.map((ws) => {
            const isActive = activeWorkspace?.id === ws.id;
            const isRenaming = renamingWorkspaceId === ws.id;

            if (isRenaming) {
              return (
                <form
                  key={ws.id}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!onRenameWorkspace || !renameWorkspaceValue.trim()) {
                      return;
                    }
                    setWorkspaceBusy(true);
                    setWorkspaceError(null);
                    try {
                      await onRenameWorkspace(
                        ws.id,
                        renameWorkspaceValue.trim(),
                      );
                      setRenamingWorkspaceId(null);
                    } catch (err) {
                      setWorkspaceError(
                        err instanceof Error ? err.message : "Rename failed",
                      );
                    } finally {
                      setWorkspaceBusy(false);
                    }
                  }}
                  className="flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] p-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={renameWorkspaceValue}
                    onChange={(e) => setRenameWorkspaceValue(e.target.value)}
                    placeholder="Workspace name..."
                    data-testid={`workspace-rename-input-${ws.id}`}
                    className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--background)] px-2 py-1 text-xs outline-none"
                  />
                  <button
                    type="submit"
                    disabled={workspaceBusy}
                    className="rounded bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-[var(--accent-foreground)]"
                  >
                    Save
                  </button>
                </form>
              );
            }

            return (
              <div
                key={ws.id}
                className={`group flex items-center gap-1.5 rounded-[var(--radius-sm)] px-1.5 py-1 transition-colors ${
                  isActive ? "bg-[var(--active)]" : "hover:bg-[var(--hover)]"
                }`}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  data-testid={`workspace-option-${ws.id}`}
                  onClick={() => {
                    onSelectWorkspace?.(ws.id);
                    onClose();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--surface)] text-[10px] font-semibold ring-1 ring-[var(--border)]">
                    {ws.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {ws.name}
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                  {onRenameWorkspace && (
                    <button
                      type="button"
                      title="Rename workspace"
                      aria-label={`Rename ${ws.name}`}
                      data-testid={`workspace-rename-btn-${ws.id}`}
                      onClick={() => {
                        setRenamingWorkspaceId(ws.id);
                        setRenameWorkspaceValue(ws.name);
                        setWorkspaceError(null);
                      }}
                      className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
                    >
                      <Pencil size={11} />
                    </button>
                  )}
                  {onDeleteWorkspace && workspaces.length > 1 && (
                    <button
                      type="button"
                      title="Delete workspace"
                      aria-label={`Delete ${ws.name}`}
                      data-testid={`workspace-delete-btn-${ws.id}`}
                      onClick={async () => {
                        setWorkspaceBusy(true);
                        setWorkspaceError(null);
                        try {
                          await onDeleteWorkspace(ws.id);
                        } catch (err) {
                          setWorkspaceError(
                            err instanceof Error
                              ? err.message
                              : "Delete failed",
                          );
                        } finally {
                          setWorkspaceBusy(false);
                        }
                      }}
                      className="rounded p-1 text-[var(--muted)] hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>

                {isActive && (
                  <Check
                    size={13}
                    className="shrink-0 text-[var(--foreground)]"
                  />
                )}
              </div>
            );
          })}
        </div>

        {creatingWorkspace ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!onCreateWorkspace || !newWorkspaceName.trim()) return;
              setWorkspaceBusy(true);
              setWorkspaceError(null);
              try {
                await onCreateWorkspace(newWorkspaceName.trim());
                setNewWorkspaceName("");
                setCreatingWorkspace(false);
                onClose();
              } catch (err) {
                setWorkspaceError(
                  err instanceof Error
                    ? err.message
                    : "Could not create workspace.",
                );
              } finally {
                setWorkspaceBusy(false);
              }
            }}
            className="mt-1.5 flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] p-1"
          >
            <input
              type="text"
              autoFocus
              value={newWorkspaceName}
              onChange={(e) => setNewWorkspaceName(e.target.value)}
              placeholder="Workspace name..."
              data-testid="new-workspace-name-input"
              className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--background)] px-2 py-1 text-xs outline-none"
            />
            <button
              type="submit"
              disabled={workspaceBusy}
              data-testid="create-workspace-submit-btn"
              className="rounded bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-[var(--accent-foreground)]"
            >
              Create
            </button>
          </form>
        ) : (
          onCreateWorkspace && (
            <button
              type="button"
              data-testid="new-workspace-btn"
              onClick={() => {
                setCreatingWorkspace(true);
                setNewWorkspaceName("");
                setWorkspaceError(null);
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs font-medium text-[var(--accent)] transition-colors hover:bg-[var(--hover)]"
            >
              <Plus size={14} />
              <span>New workspace</span>
            </button>
          )
        )}

        {workspaceError && (
          <p className="px-2 pt-1 text-[11px] text-red-500">{workspaceError}</p>
        )}
      </div>

      <div className="my-1.5 h-px bg-[var(--border-subtle)]" />

      {syncUser ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            void signOut();
          }}
          className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-xs text-[var(--muted-strong)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
        >
          <LogOut size={14} className="text-[var(--muted)]" />
          <span>Log out</span>
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            router.push("/login");
          }}
          className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--accent)] transition-colors hover:bg-[var(--hover)]"
        >
          <LogIn size={14} />
          <span>Sign in to sync</span>
        </button>
      )}
    </div>
  );
}

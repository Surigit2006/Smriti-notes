"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronRight,
  FilePlus2,
  FileText,
  Link2,
  Trash2,
} from "lucide-react";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";

import type { LocalFolder, LocalNote, NoteKind } from "@/database/dexie";
import { extractConnectedPageIds } from "@/lib/noteNaming";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";

interface NotionPagesMenuProps {
  currentNote: LocalNote;
  notes: LocalNote[];
  folders?: LocalFolder[];
  align?: "left" | "right";
  compact?: boolean;
  onOpenNoteById?: (noteId: string) => void;
  onCreateSubpage?: (
    parentId: string,
    title?: string,
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
  onDeleteSubpage?: (noteId: string) => void | Promise<void>;
}

interface SubpageEntry {
  note: LocalNote;
  isConnected: boolean;
}

const COMPACT_LIMIT = 6;
const COLUMN_WIDTH = 244;

function PageIcon({ note }: { note: LocalNote }) {
  if (note.icon?.trim()) {
    return (
      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-sm leading-none">
        {note.icon}
      </span>
    );
  }
  if (isSketchbookNote(note)) {
    return <SketchPageIcon size={14} className="shrink-0 text-[var(--accent)]" />;
  }
  return <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />;
}

function getPageTitle(note: LocalNote): string {
  return (
    note.title?.trim() ||
    (isSketchbookNote(note) ? "Sketch Page" : "Untitled")
  );
}

export function NotionPagesMenu({
  currentNote,
  notes,
  align = "left",
  compact = false,
  onOpenNoteById,
  onCreateSubpage,
  onDeleteSubpage,
}: NotionPagesMenuProps) {
  const showItemCounts =
    useOptionalSmritiSettings()?.settings.showItemCounts ?? false;

  const [open, setOpen] = useState(false);
  const [menuScope, setMenuScope] = useState<"root" | string>("root");
  const [anchorPos, setAnchorPos] = useState({ left: 16, top: 48 });
  const [activePath, setActivePath] = useState<string[]>([]);
  const [columnTops, setColumnTops] = useState<Record<number, number>>({});
  const [expandedColumns, setExpandedColumns] = useState<Record<number, boolean>>({});

  const breadcrumbRef = useRef<HTMLDivElement>(null);
  const portalRootRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearHoverTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoverTimers, [clearHoverTimers]);

  const activeNotes = useMemo(() => {
    const seen = new Set<string>();
    const list: LocalNote[] = [];
    for (const note of notes) {
      if (note.isTrashed || isWorkbenchSketchbook(note) || seen.has(note.id)) {
        continue;
      }
      seen.add(note.id);
      list.push(note);
    }
    return list;
  }, [notes]);

  const noteMap = useMemo(
    () => new Map(activeNotes.map((n) => [n.id, n])),
    [activeNotes],
  );

  // Combines direct subpages (parentId) + connected pages referenced inside note content.
  const entriesByParent = useMemo(() => {
    const map = new Map<string, SubpageEntry[]>();
    const seenByParent = new Map<string, Set<string>>();

    const pushEntry = (parentId: string, note: LocalNote, isConnected: boolean) => {
      if (parentId === note.id) return;
      let seen = seenByParent.get(parentId);
      if (!seen) {
        seen = new Set<string>();
        seenByParent.set(parentId, seen);
      }
      if (seen.has(note.id)) return;
      seen.add(note.id);
      const list = map.get(parentId) ?? [];
      list.push({ note, isConnected });
      map.set(parentId, list);
    };

    for (const note of activeNotes) {
      if (note.parentId && noteMap.has(note.parentId)) {
        pushEntry(note.parentId, note, false);
      }
    }

    for (const parent of activeNotes) {
      const linkedIds = extractConnectedPageIds(parent.content);
      for (const targetId of linkedIds) {
        const target = noteMap.get(targetId);
        if (target) {
          pushEntry(parent.id, target, true);
        }
      }
    }

    return map;
  }, [activeNotes, noteMap]);

  const ancestorChain = useMemo(() => {
    const chain: LocalNote[] = [];
    const visited = new Set<string>([currentNote.id]);
    let cur: LocalNote | undefined = currentNote;
    while (cur?.parentId && !visited.has(cur.parentId)) {
      const parent = noteMap.get(cur.parentId);
      if (!parent) break;
      visited.add(parent.id);
      chain.unshift(parent);
      cur = parent;
    }
    return chain;
  }, [currentNote, noteMap]);

  const rootPages = useMemo<SubpageEntry[]>(
    () =>
      activeNotes
        .filter((n) => !n.parentId)
        .map((note) => ({ note, isConnected: false })),
    [activeNotes],
  );

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        portalRootRef.current?.contains(target) ||
        breadcrumbRef.current?.contains(target)
      ) {
        return;
      }
      clearHoverTimers();
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        clearHoverTimers();
        setOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [clearHoverTimers, open]);

  const openFlyoutFor = useCallback(
    (
      el: HTMLElement | null,
      scope: "root" | string,
      path: string[],
    ) => {
      if (el && typeof window !== "undefined") {
        const rect = el.getBoundingClientRect();
        const baseLeft = align === "right" ? rect.right - COLUMN_WIDTH : rect.left;
        setAnchorPos({
          left: Math.max(12, Math.min(baseLeft, window.innerWidth - COLUMN_WIDTH - 16)),
          top: Math.min(rect.bottom + 6, window.innerHeight - 280),
        });
      }
      setMenuScope(scope);
      setActivePath(path);
      setColumnTops({});
      setExpandedColumns({});
      setOpen(true);
    },
    [align],
  );

  const scheduleHoverOpen = useCallback(
    (el: HTMLElement, scope: "root" | string, path: string[]) => {
      clearHoverTimers();
      const delay = open ? 40 : 120;
      openTimerRef.current = window.setTimeout(() => {
        openFlyoutFor(el, scope, path);
      }, delay);
    },
    [clearHoverTimers, open, openFlyoutFor],
  );

  const scheduleHoverClose = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 220);
  }, []);

  // Build visible cascading columns based on scope ("root" pages or a parent page's subpage list)
  const columns = useMemo(() => {
    const scopeNote = menuScope !== "root" ? noteMap.get(menuScope) : null;
    const baseItems =
      menuScope === "root" || !scopeNote
        ? rootPages
        : entriesByParent.get(scopeNote.id) ?? [];

    const result: Array<{
      level: number;
      parentId: string | null;
      headerLabel: string;
      items: SubpageEntry[];
    }> = [
      {
        level: 0,
        parentId: scopeNote ? scopeNote.id : null,
        headerLabel: scopeNote ? getPageTitle(scopeNote) : "Pages",
        items: baseItems,
      },
    ];

    for (let i = 0; i < activePath.length; i++) {
      const parentId = activePath[i];
      const parentNote = noteMap.get(parentId);
      if (!parentNote) break;
      const kids = entriesByParent.get(parentId) ?? [];
      result.push({
        level: i + 1,
        parentId,
        headerLabel: getPageTitle(parentNote),
        items: kids,
      });
    }

    return result;
  }, [activePath, entriesByParent, menuScope, noteMap, rootPages]);

  const directParent = ancestorChain[ancestorChain.length - 1] ?? null;

  const getPathForAncestor = (idx: number) => {
    const target = ancestorChain[idx];
    const hasKids = (entriesByParent.get(target.id)?.length ?? 0) > 0;
    const trail = ancestorChain.slice(0, idx + 1).map((n) => n.id);
    return hasKids || onCreateSubpage ? trail : trail.slice(0, -1);
  };

  const getCurrentConfig = (): { scope: "root" | string; path: string[] } => {
    const hasOwnKids = (entriesByParent.get(currentNote.id)?.length ?? 0) > 0;
    if (directParent) {
      // Hovering/clicking a subpage shows sibling subpages inside its parent + its own nested/connected subpages.
      return {
        scope: directParent.id,
        path: hasOwnKids ? [currentNote.id] : [],
      };
    }
    return {
      scope: "root",
      path: hasOwnKids ? [currentNote.id] : [],
    };
  };

  return (
    <div
      ref={breadcrumbRef}
      data-testid="notion-breadcrumb"
      onMouseLeave={scheduleHoverClose}
      className={`flex min-w-0 items-center text-[13px] ${
        compact
          ? "flex-nowrap overflow-x-auto hide-scrollbar"
          : "flex-wrap"
      } ${align === "right" ? "justify-end" : "justify-start"}`}
    >
      {/* Ancestor parent segments (slash-separated, NO chevrons) */}
      {ancestorChain.map((ancestor, idx) => (
        <React.Fragment key={ancestor.id}>
          <button
            type="button"
            data-testid={`breadcrumb-parent-${idx}`}
            onMouseEnter={(e) =>
              scheduleHoverOpen(
                e.currentTarget,
                "root",
                getPathForAncestor(idx),
              )
            }
            onClick={() => {
              clearHoverTimers();
              setOpen(false);
              onOpenNoteById?.(ancestor.id);
            }}
            className="inline-flex min-w-0 shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 font-normal text-[var(--muted-strong)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            {ancestor.icon?.trim() && (
              <span className="shrink-0 text-sm leading-none">
                {ancestor.icon}
              </span>
            )}
            <span className="max-w-[140px] truncate">
              {getPageTitle(ancestor)}
            </span>
          </button>

          <span
            aria-hidden="true"
            className="select-none px-0.5 text-[var(--muted)] opacity-55"
          >
            /
          </span>
        </React.Fragment>
      ))}

      {/* Current page (or active subpage) — hover OR click opens Notion cascading menu */}
      <button
        type="button"
        data-testid="breadcrumb-current"
        onMouseEnter={(e) => {
          const cfg = getCurrentConfig();
          scheduleHoverOpen(e.currentTarget, cfg.scope, cfg.path);
        }}
        onClick={(e) => {
          clearHoverTimers();
          if (open) {
            setOpen(false);
          } else {
            const cfg = getCurrentConfig();
            openFlyoutFor(e.currentTarget, cfg.scope, cfg.path);
          }
        }}
        className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
      >
        {currentNote.icon?.trim() && (
          <span className="shrink-0 text-sm leading-none">
            {currentNote.icon}
          </span>
        )}
        <span className="max-w-[160px] truncate">
          {getPageTitle(currentNote)}
        </span>
      </button>

      {/* Cascading hover/click Notion Pages & Connected Subpages Menu */}
      {open &&
        createPortal(
          <div
            ref={portalRootRef}
            data-testid="notion-pages-flyout"
            className="pointer-events-none fixed inset-0 z-[10000]"
          >
            {columns.map((col, idx) => {
              const isExpanded = Boolean(expandedColumns[col.level]);
              const visibleItems =
                isExpanded || col.items.length <= COMPACT_LIMIT
                  ? col.items
                  : col.items.slice(0, COMPACT_LIMIT);
              const hiddenCount = col.items.length - visibleItems.length;

              const step = COLUMN_WIDTH + 6;
              const rawLeft =
                align === "right"
                  ? anchorPos.left - idx * step
                  : anchorPos.left + idx * step;
              const left =
                typeof window !== "undefined"
                  ? Math.max(
                      12,
                      Math.min(rawLeft, window.innerWidth - COLUMN_WIDTH - 12),
                    )
                  : rawLeft;
              const rawTop = columnTops[col.level] ?? anchorPos.top;
              const top =
                typeof window !== "undefined"
                  ? Math.max(12, Math.min(rawTop, window.innerHeight - 320))
                  : rawTop;

              return (
                <div
                  key={`${col.level}-${col.parentId ?? "root"}`}
                  onMouseEnter={clearHoverTimers}
                  onMouseLeave={scheduleHoverClose}
                  style={{
                    left,
                    top,
                    width: COLUMN_WIDTH,
                  }}
                  className="ds-popover ds-popover-enter pointer-events-auto fixed flex max-h-[340px] flex-col p-1.5"
                >
                  <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-[var(--muted)]">
                    <span className="truncate">{col.headerLabel}</span>
                    {showItemCounts && (
                      <span className="text-[10px] tabular-nums opacity-70">
                        {col.items.length}
                      </span>
                    )}
                  </div>

                  <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
                    {visibleItems.length === 0 ? (
                      <p className="px-2.5 py-2 text-xs text-[var(--muted)]">
                        No subpages yet
                      </p>
                    ) : (
                      visibleItems.map((entry) => {
                        const { note: item, isConnected } = entry;
                        const itemKids = entriesByParent.get(item.id) ?? [];
                        const hasKids = itemKids.length > 0;
                        const isActiveInPath = activePath[col.level] === item.id;
                        const isCurrent = item.id === currentNote.id;

                        return (
                          <div
                            key={`${item.id}-${isConnected ? "conn" : "sub"}`}
                            className={`group flex w-full items-center gap-1 rounded-lg pr-1 transition-colors ${
                              isActiveInPath || isCurrent
                                ? "bg-[var(--active)] text-[var(--foreground)]"
                                : "text-[var(--foreground)] hover:bg-[var(--hover)]"
                            }`}
                          >
                            <button
                              type="button"
                              onMouseEnter={(e) => {
                                const rowRect =
                                  e.currentTarget.getBoundingClientRect();
                                if (hasKids) {
                                  setActivePath((prev) => [
                                    ...prev.slice(0, col.level),
                                    item.id,
                                  ]);
                                  setColumnTops((prev) => ({
                                    ...prev,
                                    [col.level + 1]: Math.max(
                                      12,
                                      rowRect.top - 30,
                                    ),
                                  }));
                                } else {
                                  setActivePath((prev) => prev.slice(0, col.level));
                                }
                              }}
                              onClick={() => {
                                clearHoverTimers();
                                setOpen(false);
                                onOpenNoteById?.(item.id);
                              }}
                              className={`flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[13px] ${
                                isActiveInPath || isCurrent ? "font-medium" : ""
                              }`}
                            >
                              <PageIcon note={item} />
                              <span className="min-w-0 flex-1 truncate">
                                {getPageTitle(item)}
                              </span>
                              {isConnected && (
                                <span title="Connected page link">
                                  <Link2 className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                                </span>
                              )}
                              {hasKids && (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                              )}
                            </button>
                            {!isConnected && item.parentId && onDeleteSubpage && (
                              <button
                                type="button"
                                data-testid={`pages-menu-delete-${item.id}`}
                                title="Delete subpage permanently"
                                aria-label={`Delete subpage ${getPageTitle(item)}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onDeleteSubpage(item.id);
                                }}
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--muted)] opacity-0 transition-opacity hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}

                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedColumns((prev) => ({
                            ...prev,
                            [col.level]: true,
                          }))
                        }
                        className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                      >
                        {showItemCounts ? `${hiddenCount} more` : "Show more"}
                      </button>
                    )}
                  </div>

                  {col.parentId && onCreateSubpage && (
                    <>
                      <div className="my-1 border-t border-[var(--border)]" />
                      <button
                        type="button"
                        onClick={() => {
                          const targetParentId = col.parentId!;
                          clearHoverTimers();
                          setOpen(false);
                          void onCreateSubpage(targetParentId, "", {
                            openAfterCreate: true,
                            kind: "note",
                          });
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                      >
                        <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Add subpage</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const targetParentId = col.parentId!;
                          clearHoverTimers();
                          setOpen(false);
                          void onCreateSubpage(targetParentId, "", {
                            openAfterCreate: true,
                            kind: "sketchbook",
                          });
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--accent)] transition-colors hover:bg-[var(--hover)]"
                      >
                        <SketchPageIcon size={14} className="shrink-0" />
                        <span>Add sketch page</span>
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}

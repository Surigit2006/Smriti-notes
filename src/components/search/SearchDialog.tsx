"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  FileText,
  Folder,
  Home,
  LayoutGrid,
  Library,
  PenTool,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";

import type {
  LocalAsset,
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkbench,
} from "@/database/dexie";
import { getAllLocalAssets } from "@/database/assets";
import { useIsMounted } from "@/hooks/useIsMounted";
import { getFileTypeMeta } from "@/components/workbench/fileTypeIcons";
import {
  downloadLocalAsset,
  formatBytes,
  formatRelativeTime,
  resolveAssetOwner,
  stripHtml,
} from "@/lib/libraryHelpers";
import {
  getSketchbookSearchText,
  getSketchbookSummary,
  isSketchbookNote,
  isWorkbenchSketchbook,
} from "@/lib/sketchbookHelpers";

type SearchCategory =
  | "all"
  | "pages"
  | "sketchbooks"
  | "workbenches"
  | "files"
  | "collections"
  | "stickies";

const CATEGORIES: Array<{ id: SearchCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "pages", label: "Pages" },
  { id: "sketchbooks", label: "Sketchbooks" },
  { id: "workbenches", label: "Workbenches" },
  { id: "files", label: "Files" },
  { id: "collections", label: "Collections" },
  { id: "stickies", label: "Stickies" },
];

interface SearchResultItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export interface SearchDialogProps {
  open: boolean;
  onClose: () => void;
  notes: LocalNote[];
  folders: LocalFolder[];
  workbenches: LocalWorkbench[];
  stickyNotes: LocalStickyNote[];
  onOpenNote: (note: LocalNote) => void;
  onOpenWorkbenchById: (id: string) => void;
  onOpenCollection: (folderId: string) => void;
  onOpenHome: () => void;
  onOpenLibrary: () => void;
  onOpenWorkbench: () => void;
  onOpenTrash: () => void;
  onNewNote: () => void;
  onNewSketchbook?: () => void;
  onCreateWorkbench: () => void;
}

function getMatchSnippet(text: string, query: string): string {
  if (!text) return "";
  if (!query) return text.slice(0, 100);
  const idx = text.toLowerCase().indexOf(query);
  if (idx === -1) return text.slice(0, 100);
  const start = Math.max(0, idx - 30);
  const end = Math.min(text.length, idx + query.length + 70);
  const prefix = start > 0 ? "..." : "";
  const suffix = end < text.length ? "..." : "";
  return `${prefix}${text.slice(start, end)}${suffix}`;
}

function SearchDialogInner({
  onClose,
  notes,
  folders,
  workbenches,
  stickyNotes,
  onOpenNote,
  onOpenWorkbenchById,
  onOpenCollection,
  onOpenHome,
  onOpenLibrary,
  onOpenWorkbench,
  onOpenTrash,
  onNewNote,
  onNewSketchbook,
  onCreateWorkbench,
}: Omit<SearchDialogProps, "open">) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SearchCategory>("all");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [assets, setAssets] = useState<LocalAsset[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    inputRef.current?.focus();
    let cancelled = false;
    getAllLocalAssets()
      .then((list) => {
        if (!cancelled) setAssets(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const activeNotes = useMemo(
    () => notes.filter((n) => !n.isTrashed),
    [notes],
  );
  const activeFolders = useMemo(
    () => folders.filter((f) => !f.isTrashed),
    [folders],
  );

  const noteMap = useMemo(
    () => new Map(activeNotes.map((n) => [n.id, n])),
    [activeNotes],
  );
  const folderMap = useMemo(
    () => new Map(activeFolders.map((f) => [f.id, f])),
    [activeFolders],
  );
  const workbenchMap = useMemo(
    () => new Map(workbenches.map((wb) => [wb.id, wb])),
    [workbenches],
  );

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: SearchResultItem[] = [];
    const include = (cat: Exclude<SearchCategory, "all">) =>
      category === "all" || category === cat;

    // 1. Pages & Sketchbooks
    if (include("pages") || include("sketchbooks")) {
      const limit = q ? 20 : 8;
      let count = 0;
      for (const note of activeNotes) {
        if (count >= limit) break;
        if (isWorkbenchSketchbook(note)) continue;

        const isSketch = isSketchbookNote(note);
        if (category === "pages" && isSketch) continue;
        if (category === "sketchbooks" && !isSketch) continue;

        const defaultTitle = isSketch ? "Untitled Sketchbook" : "Untitled Page";
        const title = note.title?.trim() || defaultTitle;
        const body = isSketch
          ? getSketchbookSearchText(note)
          : stripHtml(note.content);
        const folderName = note.folderId
          ? folderMap.get(note.folderId)?.name
          : undefined;
        const matches =
          !q ||
          title.toLowerCase().includes(q) ||
          body.toLowerCase().includes(q) ||
          (folderName?.toLowerCase().includes(q) ?? false);
        if (!matches) continue;

        list.push({
          id: `${isSketch ? "sketchbook" : "page"}:${note.id}`,
          group: isSketch ? "Sketchbooks" : "Pages",
          title,
          subtitle: isSketch
            ? getMatchSnippet(body, q) ||
              getSketchbookSummary(note)
            : getMatchSnippet(body, q) ||
              folderName ||
              formatRelativeTime(note.updatedAt ?? note.createdAt),
          badge: folderName ?? (isSketch ? "Sketchbook" : "Page"),
          icon: isSketch ? (
            <PenTool className="h-4 w-4 text-[var(--accent)]" />
          ) : (
            <FileText className="h-4 w-4 text-[var(--muted)]" />
          ),
          onSelect: () => {
            onOpenNote(note);
            onClose();
          },
        });
        count += 1;
      }
    }

    // 2. Workbenches & Workbench items
    if (include("workbenches")) {
      const limit = q ? 20 : 5;
      let count = 0;
      for (const wb of workbenches) {
        if (count >= limit) break;
        const wbTitle = wb.title?.trim() || "Untitled Workbench";
        const boardMatch = !q || wbTitle.toLowerCase().includes(q);

        if (boardMatch) {
          list.push({
            id: `wb:${wb.id}`,
            group: "Workbenches",
            title: wbTitle,
            subtitle: `${wb.cards.length} ${wb.cards.length === 1 ? "item" : "items"} · ${formatRelativeTime(wb.updatedAt ?? wb.createdAt)}`,
            badge: "Workbench",
            icon: <LayoutGrid className="h-4 w-4 text-[var(--accent)]" />,
            onSelect: () => {
              onOpenWorkbenchById(wb.id);
              onClose();
            },
          });
          count += 1;
        }

        if (q) {
          for (const card of wb.cards) {
            if (count >= limit) break;
            const hay =
              `${card.title ?? ""} ${card.content ?? ""} ${card.fileName ?? ""} ${card.url ?? ""}`.toLowerCase();
            if (!hay.includes(q)) continue;
            list.push({
              id: `wb-card:${wb.id}:${card.id}`,
              group: "Workbenches",
              title: card.title?.trim() || card.fileName || "Workbench Card",
              subtitle: `In ${wbTitle}${card.content ? ` — ${getMatchSnippet(card.content, q)}` : ""}`,
              badge: card.type,
              icon: <LayoutGrid className="h-4 w-4 text-[var(--muted)]" />,
              onSelect: () => {
                onOpenWorkbenchById(wb.id);
                onClose();
              },
            });
            count += 1;
          }

          for (const stroke of wb.strokes) {
            if (count >= limit) break;
            if (!stroke.text || !stroke.text.toLowerCase().includes(q)) continue;
            list.push({
              id: `wb-text:${wb.id}:${stroke.id}`,
              group: "Workbenches",
              title: stroke.text,
              subtitle: `Sketch text in ${wbTitle}`,
              badge: "Sketch",
              icon: <LayoutGrid className="h-4 w-4 text-[var(--muted)]" />,
              onSelect: () => {
                onOpenWorkbenchById(wb.id);
                onClose();
              },
            });
            count += 1;
          }
        }
      }
    }

    // 3. Files & Media
    if (include("files")) {
      const limit = q ? 20 : 5;
      let count = 0;
      for (const asset of assets) {
        if (count >= limit) break;
        const fileName = asset.name || "Untitled File";
        const owner = resolveAssetOwner(asset, noteMap, workbenchMap);
        const ownerLabel =
          owner.kind === "workbench"
            ? owner.workbench.title || "Workbench"
            : owner.kind === "note"
              ? owner.note.title?.trim() || "Untitled Page"
              : "Local file";

        const matches =
          !q ||
          fileName.toLowerCase().includes(q) ||
          (asset.mime ?? "").toLowerCase().includes(q) ||
          ownerLabel.toLowerCase().includes(q);
        if (!matches) continue;

        const meta = getFileTypeMeta(asset.mime, fileName);
        const Icon = meta.icon;
        const sizeLabel = formatBytes(asset.size ?? asset.blob.size);

        list.push({
          id: `asset:${asset.id}`,
          group: "Files & Media",
          title: fileName,
          subtitle: `${ownerLabel}${sizeLabel ? ` · ${sizeLabel}` : ""}`,
          badge: meta.badge,
          icon: <Icon className={`h-4 w-4 ${meta.colorClass}`} />,
          onSelect: () => {
            if (owner.kind === "workbench") {
              onOpenWorkbenchById(owner.workbench.id);
            } else if (owner.kind === "note") {
              onOpenNote(owner.note);
            } else {
              downloadLocalAsset(asset);
            }
            onClose();
          },
        });
        count += 1;
      }
    }

    // 4. Collections
    if (include("collections")) {
      for (const folder of activeFolders) {
        if (q && !folder.name.toLowerCase().includes(q)) continue;
        list.push({
          id: `folder:${folder.id}`,
          group: "Collections",
          title: folder.name,
          subtitle: "Collection",
          badge: "Folder",
          icon: <Folder className="h-4 w-4 text-[var(--accent)]" />,
          onSelect: () => {
            onOpenCollection(folder.id);
            onClose();
          },
        });
      }
    }

    // 5. Sticky Notes
    if (include("stickies")) {
      const limit = q ? 15 : 4;
      let count = 0;
      for (const sticky of stickyNotes) {
        if (count >= limit) break;
        const text = sticky.content.trim();
        if (q && !text.toLowerCase().includes(q)) continue;
        list.push({
          id: `sticky:${sticky.id}`,
          group: "Sticky Notes",
          title: text ? getMatchSnippet(text, q) : "Empty sticky note",
          subtitle: sticky.isPinned ? "Pinned on Home" : "Home sticky note",
          badge: "Sticky",
          icon: <StickyNote className="h-4 w-4 text-amber-500" />,
          onSelect: () => {
            onOpenHome();
            onClose();
          },
        });
        count += 1;
      }
    }

    // 6. Quick Actions
    if (category === "all") {
      const actions: Array<{
        id: string;
        title: string;
        keywords: string;
        icon: React.ReactNode;
        run: () => void;
      }> = [
        {
          id: "action:new-page",
          title: "Create New Page",
          keywords: "new page note write create",
          icon: <Plus className="h-4 w-4 text-[var(--accent)]" />,
          run: () => {
            onNewNote();
            onClose();
          },
        },
        ...(onNewSketchbook
          ? [
              {
                id: "action:new-sketchbook",
                title: "Create New Sketchbook",
                keywords: "new sketchbook draw canvas sketch note",
                icon: <PenTool className="h-4 w-4 text-[var(--accent)]" />,
                run: () => {
                  onNewSketchbook();
                  onClose();
                },
              },
            ]
          : []),
        {
          id: "action:new-workbench",
          title: "Create New Workbench",
          keywords: "new workbench board canvas create",
          icon: <LayoutGrid className="h-4 w-4 text-[var(--accent)]" />,
          run: () => {
            onCreateWorkbench();
            onClose();
          },
        },
        {
          id: "action:library",
          title: "Open Library",
          keywords: "library assets files pages workbenches",
          icon: <Library className="h-4 w-4 text-[var(--muted)]" />,
          run: () => {
            onOpenLibrary();
            onClose();
          },
        },
        {
          id: "action:home",
          title: "Go to Home",
          keywords: "home dashboard stickies",
          icon: <Home className="h-4 w-4 text-[var(--muted)]" />,
          run: () => {
            onOpenHome();
            onClose();
          },
        },
        {
          id: "action:workbench",
          title: "Open Workbench",
          keywords: "workbench canvas board",
          icon: <LayoutGrid className="h-4 w-4 text-[var(--muted)]" />,
          run: () => {
            onOpenWorkbench();
            onClose();
          },
        },
        {
          id: "action:trash",
          title: "Open Trash",
          keywords: "trash deleted restore",
          icon: <Trash2 className="h-4 w-4 text-[var(--muted)]" />,
          run: () => {
            onOpenTrash();
            onClose();
          },
        },
      ];

      for (const action of actions) {
        if (
          q &&
          !action.title.toLowerCase().includes(q) &&
          !action.keywords.includes(q)
        ) {
          continue;
        }
        list.push({
          id: action.id,
          group: "Quick Actions",
          title: action.title,
          badge: "Action",
          icon: action.icon,
          onSelect: action.run,
        });
      }
    }

    return list;
  }, [
    activeFolders,
    activeNotes,
    assets,
    category,
    folderMap,
    noteMap,
    onClose,
    onCreateWorkbench,
    onNewNote,
    onNewSketchbook,
    onOpenCollection,
    onOpenHome,
    onOpenLibrary,
    onOpenNote,
    onOpenTrash,
    onOpenWorkbench,
    onOpenWorkbenchById,
    query,
    stickyNotes,
    workbenchMap,
    workbenches,
  ]);

  const activeIndex =
    results.length === 0
      ? -1
      : Math.max(0, Math.min(selectedIndex, results.length - 1));

  useEffect(() => {
    if (activeIndex >= 0) {
      itemRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          results.length === 0 ? 0 : Math.min(results.length - 1, prev + 1),
        );
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(0, prev - 1));
        return;
      }
      if (e.key === "Enter" && activeIndex >= 0 && results[activeIndex]) {
        e.preventDefault();
        results[activeIndex].onSelect();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, onClose, results]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search everything"
      className="fixed inset-0 z-[10000] flex items-start justify-center bg-black/50 p-4 pt-[10vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[75vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl">
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search pages, sketchbooks, workbenches, files, stickies..."
            aria-label="Search anything"
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search dialog"
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)] hover:text-[var(--foreground)]"
          >
            Esc
          </button>
        </div>

        {/* Category Filters */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] bg-[var(--background)]/40 px-4 py-2">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.id);
                  setSelectedIndex(0);
                }}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                    : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Results */}
        <div className="smriti-scroll min-h-0 flex-1 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-[var(--foreground)]">
                No matching items found
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Try another keyword or switch category filter.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {results.map((item, idx) => {
                const isSelected = idx === activeIndex;
                const prevGroup = idx > 0 ? results[idx - 1].group : null;
                const showGroupHeader = item.group !== prevGroup;

                return (
                  <React.Fragment key={item.id}>
                    {showGroupHeader && (
                      <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                        {item.group}
                      </div>
                    )}
                    <button
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={item.onSelect}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? "bg-[var(--hover)] text-[var(--foreground)]"
                          : "text-[var(--foreground)] hover:bg-[var(--hover)]/60"
                      }`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)]">
                        {item.icon}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold">
                            {item.title}
                          </span>
                          {item.badge && (
                            <span className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        {item.subtitle && (
                          <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                            {item.subtitle}
                          </p>
                        )}
                      </div>

                      <ArrowRight
                        className={`h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-opacity ${
                          isSelected ? "opacity-100" : "opacity-0"
                        }`}
                      />
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--background)]/40 px-4 py-2 text-[11px] text-[var(--muted)]">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Esc Close</span>
          </div>
          <span>Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}

export default function SearchDialog(props: SearchDialogProps) {
  const mounted = useIsMounted();
  if (!mounted || !props.open) return null;
  return createPortal(<SearchDialogInner {...props} />, document.body);
}


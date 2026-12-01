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
  ArrowUpRight,
  Eraser,
  ExternalLink,
  File as FileIcon,
  FileText,
  Film,
  Globe,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Minus,
  MousePointer2,
  Pen,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";

import type {
  LocalNote,
  LocalWorkbench,
  StickyColor,
  WorkbenchCard,
  WorkbenchCardType,
  WorkbenchEdge,
  WorkbenchStroke,
} from "@/database/dexie";
import { saveLocalAsset, useLocalAssetUrl } from "@/database/assets";
import {
  classifyUrl,
  extractYouTubeVideoId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
} from "@/lib/media/urlParser";

interface WorkbenchViewProps {
  workbenches: LocalWorkbench[];
  activeWorkbench: LocalWorkbench | null;
  notes: LocalNote[];
  onSelectWorkbench: (id: string) => void;
  onCreateWorkbench: (title?: string) => Promise<void>;
  onUpdateWorkbench: (
    id: string,
    changes: Partial<
      Pick<LocalWorkbench, "title" | "cards" | "edges" | "strokes" | "viewport">
    >,
  ) => void;
  onDeleteWorkbench: (id: string) => Promise<void>;
  onOpenNoteById: (noteId: string) => void;
}

type ToolMode = "select" | "pan" | "connect" | "pen" | "highlighter" | "eraser";

const STROKE_COLORS = [
  "#e2e8f0",
  "#f59e0b",
  "#10b981",
  "#38bdf8",
  "#f43f5e",
  "#a78bfa",
];

const CARD_TINTS: Record<StickyColor, { bg: string; border: string }> = {
  amber: {
    bg: "color-mix(in srgb, #f59e0b 12%, var(--surface))",
    border: "color-mix(in srgb, #f59e0b 35%, var(--border))",
  },
  sage: {
    bg: "color-mix(in srgb, #10b981 12%, var(--surface))",
    border: "color-mix(in srgb, #10b981 35%, var(--border))",
  },
  sky: {
    bg: "color-mix(in srgb, #0ea5e9 12%, var(--surface))",
    border: "color-mix(in srgb, #0ea5e9 35%, var(--border))",
  },
  rose: {
    bg: "color-mix(in srgb, #f43f5e 12%, var(--surface))",
    border: "color-mix(in srgb, #f43f5e 35%, var(--border))",
  },
  lavender: {
    bg: "color-mix(in srgb, #8b5cf6 12%, var(--surface))",
    border: "color-mix(in srgb, #8b5cf6 35%, var(--border))",
  },
  sand: {
    bg: "color-mix(in srgb, #a8a29e 12%, var(--surface))",
    border: "color-mix(in srgb, #a8a29e 35%, var(--border))",
  },
};

function formatBytes(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function pointsToSvgPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y + 0.1}`;
  }
  return points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
}

function AssetCardBody({
  card,
  onUpdateCard,
  onOpenNoteById,
  onPreviewPdf,
}: {
  card: WorkbenchCard;
  onUpdateCard: (id: string, changes: Partial<WorkbenchCard>) => void;
  onOpenNoteById: (noteId: string) => void;
  onPreviewPdf: (title: string, url: string) => void;
}) {
  const { url: localUrl } = useLocalAssetUrl(card.assetId || null);
  const resolvedUrl = localUrl || card.url || "";

  if (card.type === "sticky" || card.type === "note") {
    return (
      <div className="flex flex-1 flex-col gap-1.5 overflow-hidden">
        <textarea
          value={card.content ?? ""}
          onChange={(e) => onUpdateCard(card.id, { content: e.target.value })}
          placeholder={
            card.type === "note" ? "Summary or case notes..." : "Write a note..."
          }
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="w-full flex-1 resize-none bg-transparent text-xs leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:outline-none"
        />
        {card.noteId && (
          <button
            type="button"
            onClick={() => onOpenNoteById(card.noteId!)}
            onMouseDown={(e) => e.stopPropagation()}
            className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--background)]/70 px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <ExternalLink className="h-3 w-3" />
            Open Page
          </button>
        )}
      </div>
    );
  }

  if (card.type === "image") {
    return (
      <div className="flex flex-1 items-center justify-center overflow-hidden rounded-lg bg-black/20">
        {resolvedUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={resolvedUrl}
            alt={card.title}
            draggable={false}
            className="h-full w-full object-contain select-none"
          />
        ) : (
          <ImageIcon className="h-6 w-6 text-[var(--muted)]" />
        )}
      </div>
    );
  }

  if (card.type === "video") {
    const ytId = resolvedUrl ? extractYouTubeVideoId(resolvedUrl) : null;
    if (ytId) {
      return (
        <div className="relative flex-1 overflow-hidden rounded-lg bg-black">
          <iframe
            src={getYouTubeEmbedUrl(ytId)}
            title={card.title}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      );
    }

    return (
      <div className="flex flex-1 items-center justify-center overflow-hidden rounded-lg bg-black">
        {resolvedUrl ? (
          <video
            controls
            src={resolvedUrl}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="h-full w-full object-contain"
          />
        ) : (
          <Film className="h-6 w-6 text-[var(--muted)]" />
        )}
      </div>
    );
  }

  if (card.type === "pdf" || card.type === "file") {
    const isPdf =
      card.type === "pdf" ||
      card.mime === "application/pdf" ||
      card.fileName?.toLowerCase().endsWith(".pdf");

    return (
      <div className="flex flex-1 flex-col justify-between gap-2">
        <div className="flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] text-[var(--accent)]">
            <FileIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-[var(--foreground)]">
              {card.fileName || card.title}
            </p>
            <p className="text-[11px] text-[var(--muted)]">
              {isPdf ? "PDF Document" : card.mime || "File"}
              {card.fileSize ? ` · ${formatBytes(card.fileSize)}` : ""}
            </p>
          </div>
        </div>

        <textarea
          value={card.content ?? ""}
          onChange={(e) => onUpdateCard(card.id, { content: e.target.value })}
          placeholder="Add evidence notes..."
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          rows={2}
          className="w-full resize-none bg-transparent text-xs text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:outline-none"
        />

        {resolvedUrl && (
          <div className="flex items-center gap-1.5">
            {isPdf && (
              <button
                type="button"
                onClick={() => onPreviewPdf(card.title, resolvedUrl)}
                onMouseDown={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--accent)]"
              >
                <Maximize2 className="h-3 w-3" />
                Preview PDF
              </button>
            )}
            <a
              href={resolvedUrl}
              download={card.fileName || card.title}
              onMouseDown={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--foreground)]"
            >
              Download
            </a>
          </div>
        )}
      </div>
    );
  }

  // Web Clipping / Article / Link
  const ytId = card.url ? extractYouTubeVideoId(card.url) : null;
  let domain = "";
  try {
    if (card.url) domain = new URL(card.url).hostname.replace(/^www\./, "");
  } catch {}

  return (
    <div className="flex flex-1 flex-col justify-between gap-2 overflow-hidden">
      {ytId && (
        <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getYouTubeThumbnailUrl(ytId)}
            alt={card.title}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
        <Globe className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{domain || card.url || "Web Clipping"}</span>
      </div>

      <textarea
        value={card.content ?? ""}
        onChange={(e) => onUpdateCard(card.id, { content: e.target.value })}
        placeholder="Clipping excerpt or notes..."
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        rows={2}
        className="w-full flex-1 resize-none bg-transparent text-xs text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:outline-none"
      />

      {card.url && (
        <a
          href={card.url}
          target="_blank"
          rel="noopener noreferrer"
          onMouseDown={(e) => e.stopPropagation()}
          className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          <ExternalLink className="h-3 w-3" />
          Open Link
        </a>
      )}
    </div>
  );
}

export default function WorkbenchView({
  workbenches,
  activeWorkbench,
  notes,
  onSelectWorkbench,
  onCreateWorkbench,
  onUpdateWorkbench,
  onDeleteWorkbench,
  onOpenNoteById,
}: WorkbenchViewProps) {
  const [tool, setTool] = useState<ToolMode>("select");
  const [strokeColor, setStrokeColor] = useState(STROKE_COLORS[1]);
  const [strokeWidth, setStrokeWidth] = useState(3);

  const [cards, setCards] = useState<WorkbenchCard[]>(
    activeWorkbench?.cards ?? [],
  );
  const [edges, setEdges] = useState<WorkbenchEdge[]>(
    activeWorkbench?.edges ?? [],
  );
  const [strokes, setStrokes] = useState<WorkbenchStroke[]>(
    activeWorkbench?.strokes ?? [],
  );
  const [viewport, setViewport] = useState(
    activeWorkbench?.viewport ?? { x: 0, y: 0, zoom: 1 },
  );
  const [boardTitle, setBoardTitle] = useState(
    activeWorkbench?.title ?? "Untitled Workbench",
  );
  const [prevBoardId, setPrevBoardId] = useState(activeWorkbench?.id);

  if (activeWorkbench?.id !== prevBoardId) {
    setPrevBoardId(activeWorkbench?.id);
    setCards(activeWorkbench?.cards ?? []);
    setEdges(activeWorkbench?.edges ?? []);
    setStrokes(activeWorkbench?.strokes ?? []);
    setViewport(activeWorkbench?.viewport ?? { x: 0, y: 0, zoom: 1 });
    setBoardTitle(activeWorkbench?.title ?? "Untitled Workbench");
  }

  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [pointerWorld, setPointerWorld] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [activeStroke, setActiveStroke] = useState<WorkbenchStroke | null>(
    null,
  );
  const [isDragOver, setIsDragOver] = useState(false);

  // Modals
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkTitleInput, setLinkTitleInput] = useState("");
  const [pageModalOpen, setPageModalOpen] = useState(false);
  const [pageSearch, setPageSearch] = useState("");
  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    url: string;
  } | null>(null);
  const [editingEdge, setEditingEdge] = useState<WorkbenchEdge | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const dragCardRef = useRef<{
    cardId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const resizeCardRef = useRef<{
    cardId: string;
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const schedulePersist = useCallback(
    (
      next: Partial<
        Pick<LocalWorkbench, "title" | "cards" | "edges" | "strokes" | "viewport">
      >,
    ) => {
      if (!activeWorkbench) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const id = activeWorkbench.id;
      saveTimerRef.current = setTimeout(() => {
        onUpdateWorkbench(id, next);
      }, 250);
    },
    [activeWorkbench, onUpdateWorkbench],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 100, y: 100 };
      return {
        x: (clientX - rect.left - viewport.x) / viewport.zoom,
        y: (clientY - rect.top - viewport.y) / viewport.zoom,
      };
    },
    [viewport],
  );

  const addCard = useCallback(
    (partial: Omit<WorkbenchCard, "id">) => {
      const created: WorkbenchCard = {
        id: crypto.randomUUID(),
        ...partial,
      };
      setCards((prev) => {
        const next = [...prev, created];
        schedulePersist({ cards: next });
        return next;
      });
    },
    [schedulePersist],
  );

  const updateCard = useCallback(
    (id: string, changes: Partial<WorkbenchCard>) => {
      setCards((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, ...changes } : c));
        schedulePersist({ cards: next });
        return next;
      });
    },
    [schedulePersist],
  );

  const removeCard = useCallback(
    (id: string) => {
      setCards((prevCards) => {
        const nextCards = prevCards.filter((c) => c.id !== id);
        setEdges((prevEdges) => {
          const nextEdges = prevEdges.filter(
            (e) => e.fromCardId !== id && e.toCardId !== id,
          );
          schedulePersist({ cards: nextCards, edges: nextEdges });
          return nextEdges;
        });
        return nextCards;
      });
    },
    [schedulePersist],
  );

  const addEdge = useCallback(
    (fromCardId: string, toCardId: string) => {
      if (fromCardId === toCardId) return;
      setEdges((prev) => {
        if (
          prev.some(
            (e) => e.fromCardId === fromCardId && e.toCardId === toCardId,
          )
        ) {
          return prev;
        }
        const next: WorkbenchEdge[] = [
          ...prev,
          {
            id: crypto.randomUUID(),
            fromCardId,
            toCardId,
            color: strokeColor,
          },
        ];
        schedulePersist({ edges: next });
        return next;
      });
    },
    [schedulePersist, strokeColor],
  );

  const handleFilesDropOrUpload = useCallback(
    async (files: FileList | File[], worldPos?: { x: number; y: number }) => {
      if (!activeWorkbench) return;
      const basePos = worldPos ?? screenToWorld(window.innerWidth / 2, window.innerHeight / 2);

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const asset = await saveLocalAsset(
          `workbench_${activeWorkbench.id}`,
          file,
          file.type || "application/octet-stream",
          file.name,
        );

        let type: WorkbenchCardType = "file";
        let width = 280;
        let height = 210;

        if (file.type.startsWith("image/")) {
          type = "image";
          width = 300;
          height = 240;
        } else if (file.type.startsWith("video/")) {
          type = "video";
          width = 340;
          height = 240;
        } else if (
          file.type === "application/pdf" ||
          file.name.toLowerCase().endsWith(".pdf")
        ) {
          type = "pdf";
          width = 290;
          height = 220;
        }

        addCard({
          type,
          x: basePos.x + i * 28,
          y: basePos.y + i * 28,
          width,
          height,
          title: file.name,
          assetId: asset.id,
          mime: file.type,
          fileName: file.name,
          fileSize: file.size,
        });
      }
    },
    [activeWorkbench, screenToWorld, addCard],
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 1 || tool === "pan") {
      e.preventDefault();
      panStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        originX: viewport.x,
        originY: viewport.y,
      };
      return;
    }

    if (tool === "pen" || tool === "highlighter") {
      const pt = screenToWorld(e.clientX, e.clientY);
      setActiveStroke({
        id: crypto.randomUUID(),
        points: [pt],
        color: strokeColor,
        width: tool === "highlighter" ? strokeWidth * 4 : strokeWidth,
        tool,
      });
      return;
    }

    if (tool === "connect") {
      setConnectFromId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const worldPt = screenToWorld(e.clientX, e.clientY);
    if (connectFromId) {
      setPointerWorld(worldPt);
    }

    if (panStateRef.current) {
      const dx = e.clientX - panStateRef.current.startX;
      const dy = e.clientY - panStateRef.current.startY;
      const nextVp = {
        ...viewport,
        x: panStateRef.current.originX + dx,
        y: panStateRef.current.originY + dy,
      };
      setViewport(nextVp);
      schedulePersist({ viewport: nextVp });
      return;
    }

    if (dragCardRef.current) {
      const { cardId, startX, startY, origX, origY } = dragCardRef.current;
      const dx = (e.clientX - startX) / viewport.zoom;
      const dy = (e.clientY - startY) / viewport.zoom;
      updateCard(cardId, { x: origX + dx, y: origY + dy });
      return;
    }

    if (resizeCardRef.current) {
      const { cardId, startX, startY, origW, origH } = resizeCardRef.current;
      const dx = (e.clientX - startX) / viewport.zoom;
      const dy = (e.clientY - startY) / viewport.zoom;
      updateCard(cardId, {
        width: Math.max(200, origW + dx),
        height: Math.max(140, origH + dy),
      });
      return;
    }

    if (activeStroke) {
      setActiveStroke((prev) =>
        prev ? { ...prev, points: [...prev.points, worldPt] } : null,
      );
    }
  };

  const handleCanvasPointerUp = () => {
    panStateRef.current = null;
    dragCardRef.current = null;
    resizeCardRef.current = null;

    if (activeStroke) {
      const finished = activeStroke;
      setActiveStroke(null);
      setStrokes((prev) => {
        const next = [...prev, finished];
        schedulePersist({ strokes: next });
        return next;
      });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      const nextZoom = Math.min(2.5, Math.max(0.25, viewport.zoom * factor));
      const nextVp = { ...viewport, zoom: nextZoom };
      setViewport(nextVp);
      schedulePersist({ viewport: nextVp });
    } else {
      const nextVp = {
        ...viewport,
        x: viewport.x - e.deltaX,
        y: viewport.y - e.deltaY,
      };
      setViewport(nextVp);
      schedulePersist({ viewport: nextVp });
    }
  };

  const cardMap = useMemo(
    () => new Map(cards.map((c) => [c.id, c])),
    [cards],
  );

  const filteredPages = useMemo(() => {
    const q = pageSearch.trim().toLowerCase();
    return notes
      .filter((n) => !n.isTrashed)
      .filter((n) => (n.title || "Untitled Page").toLowerCase().includes(q))
      .slice(0, 15);
  }, [notes, pageSearch]);

  if (!activeWorkbench) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[var(--background)] p-6 text-center text-[var(--foreground)]">
        <div className="max-w-md space-y-3">
          <h2 className="text-lg font-semibold">Visual Workbench</h2>
          <p className="text-xs text-[var(--muted)]">
            Put notes, videos, PDFs, web clippings, and files on an infinite
            grid canvas and connect them visually.
          </p>
          <button
            type="button"
            onClick={() => void onCreateWorkbench("Case Board 1")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Create Workbench
          </button>
        </div>
      </div>
    );
  }

  const gridSize = 28 * viewport.zoom;

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      {/* Top Workbench Bar */}
      <div className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <select
            value={activeWorkbench.id}
            onChange={(e) => onSelectWorkbench(e.target.value)}
            aria-label="Select workbench"
            className="max-w-[160px] rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--foreground)] focus:outline-none"
          >
            {workbenches.map((wb) => (
              <option key={wb.id} value={wb.id}>
                {wb.title}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={boardTitle}
            onChange={(e) => {
              setBoardTitle(e.target.value);
              schedulePersist({ title: e.target.value });
            }}
            aria-label="Workbench title"
            className="min-w-[120px] max-w-[220px] rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-[var(--foreground)] hover:border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
          />

          <button
            type="button"
            onClick={() =>
              void onCreateWorkbench(`Workbench ${workbenches.length + 1}`)
            }
            title="New Workbench"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-xs text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Board</span>
          </button>
        </div>

        {/* Quick Add Cards */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const pt = screenToWorld(
                window.innerWidth / 2 - 120,
                window.innerHeight / 2 - 90,
              );
              addCard({
                type: "sticky",
                x: pt.x,
                y: pt.y,
                width: 240,
                height: 180,
                title: "Sticky Note",
                content: "",
                color: "amber",
              });
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--hover)]"
          >
            <StickyNote className="h-3.5 w-3.5 text-amber-500" />
            Sticky
          </button>

          <button
            type="button"
            onClick={() => {
              setPageSearch("");
              setPageModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--hover)]"
          >
            <FileText className="h-3.5 w-3.5 text-[var(--muted)]" />
            Page
          </button>

          <button
            type="button"
            onClick={() => {
              setLinkUrlInput("");
              setLinkTitleInput("");
              setLinkModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--hover)]"
          >
            <Link2 className="h-3.5 w-3.5 text-[var(--muted)]" />
            Web / Video
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
          >
            <Upload className="h-3.5 w-3.5" />
            Files / PDF
          </button>

          <button
            type="button"
            onClick={() => void onDeleteWorkbench(activeWorkbench.id)}
            title="Delete workbench"
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-red-500"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Hidden File Upload Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFilesDropOrUpload(e.target.files);
          }
          e.target.value = "";
        }}
      />

      {/* Left Floating Tool Rail (Reference Image Style) */}
      <div className="absolute left-3 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-1.5 shadow-xl backdrop-blur-md">
        {(
          [
            { id: "select", label: "Select & Move", icon: MousePointer2 },
            { id: "pan", label: "Pan Canvas", icon: Hand },
            { id: "connect", label: "Connect Cards", icon: ArrowUpRight },
            { id: "pen", label: "Draw (Pen)", icon: Pen },
            { id: "highlighter", label: "Highlighter", icon: Highlighter },
            { id: "eraser", label: "Erase Stroke", icon: Eraser },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => {
                setTool(item.id);
                setConnectFromId(null);
              }}
              className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                active
                  ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                  : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}

        <div className="my-1 h-px w-5 bg-[var(--border)]" />

        {/* Color Swatches */}
        <div className="flex flex-col items-center gap-1.5 py-0.5">
          {STROKE_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              title="Stroke / Connector Color"
              onClick={() => setStrokeColor(color)}
              style={{ backgroundColor: color }}
              className={`h-4 w-4 rounded-full transition-transform hover:scale-125 ${
                strokeColor === color
                  ? "ring-2 ring-[var(--foreground)] ring-offset-1 ring-offset-[var(--surface)]"
                  : "opacity-75"
              }`}
            />
          ))}
        </div>

        <div className="my-1 h-px w-5 bg-[var(--border)]" />

        {/* Stroke Width */}
        <div className="flex flex-col items-center gap-1">
          {[2, 4, 7].map((w) => (
            <button
              key={w}
              type="button"
              title={`Stroke width ${w}px`}
              onClick={() => setStrokeWidth(w)}
              className={`flex h-6 w-6 items-center justify-center rounded-lg ${
                strokeWidth === w
                  ? "bg-[var(--active)]"
                  : "hover:bg-[var(--hover)]"
              }`}
            >
              <span
                style={{ width: w + 3, height: w + 3 }}
                className="rounded-full bg-[var(--foreground)]"
              />
            </button>
          ))}
        </div>

        {strokes.length > 0 && (
          <>
            <div className="my-1 h-px w-5 bg-[var(--border)]" />
            <button
              type="button"
              title="Undo last stroke"
              onClick={() => {
                setStrokes((prev) => {
                  const next = prev.slice(0, -1);
                  schedulePersist({ strokes: next });
                  return next;
                });
              }}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <Undo2 className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Infinite Grid Canvas */}
      <div
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onWheel={handleWheel}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const worldPt = screenToWorld(e.clientX, e.clientY);

          if (e.dataTransfer.files?.length) {
            void handleFilesDropOrUpload(e.dataTransfer.files, worldPt);
            return;
          }

          const droppedUrl =
            e.dataTransfer.getData("text/uri-list") ||
            e.dataTransfer.getData("text/plain");
          if (droppedUrl) {
            const classified = classifyUrl(droppedUrl.trim());
            if (classified) {
              addCard({
                type:
                  classified.category === "video"
                    ? "video"
                    : classified.category === "image"
                      ? "image"
                      : "link",
                x: worldPt.x,
                y: worldPt.y,
                width: classified.category === "video" ? 320 : 280,
                height: classified.category === "video" ? 220 : 190,
                title: classified.url,
                url: classified.url,
              });
            }
          }
        }}
        style={{
          backgroundImage: `linear-gradient(to right, color-mix(in srgb, var(--border) 45%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--border) 45%, transparent) 1px, transparent 1px)`,
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          cursor:
            tool === "pan"
              ? "grab"
              : tool === "pen" || tool === "highlighter"
                ? "crosshair"
                : "default",
        }}
        className={`relative flex-1 overflow-hidden select-none ${
          isDragOver ? "ring-2 ring-inset ring-[var(--accent)]" : ""
        }`}
      >
        {/* World Transform Container */}
        <div
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
            transformOrigin: "0 0",
          }}
          className="absolute inset-0 overflow-visible"
        >
          {/* SVG Layer: Edges & Freehand Strokes */}
          <svg
            className="pointer-events-none absolute -left-[4000px] -top-[4000px] h-[8000px] w-[8000px] overflow-visible"
            viewBox="-4000 -4000 8000 8000"
          >
            <defs>
              <marker
                id="wb-arrow"
                markerWidth="10"
                markerHeight="7"
                refX="9"
                refY="3.5"
                orient="auto"
              >
                <polygon points="0 0, 10 3.5, 0 7" fill="currentColor" />
              </marker>
            </defs>

            {/* Connected Card Arrows */}
            {edges.map((edge) => {
              const fromCard = cardMap.get(edge.fromCardId);
              const toCard = cardMap.get(edge.toCardId);
              if (!fromCard || !toCard) return null;

              const x1 = fromCard.x + fromCard.width / 2;
              const y1 = fromCard.y + fromCard.height / 2;
              const x2 = toCard.x + toCard.width / 2;
              const y2 = toCard.y + toCard.height / 2;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              const dx = Math.abs(x2 - x1) * 0.4;
              const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

              return (
                <g
                  key={edge.id}
                  style={{ color: edge.color || "var(--accent)" }}
                  className="pointer-events-auto cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingEdge(edge);
                  }}
                >
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    markerEnd="url(#wb-arrow)"
                  />
                  {edge.label && (
                    <g transform={`translate(${mx}, ${my})`}>
                      <rect
                        x={-40}
                        y={-11}
                        width={80}
                        height={22}
                        rx={6}
                        fill="var(--surface)"
                        stroke="var(--border)"
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="var(--foreground)"
                        fontSize={11}
                      >
                        {edge.label.slice(0, 14)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Live Connection Preview */}
            {connectFromId && pointerWorld && cardMap.get(connectFromId) && (
              <line
                x1={
                  cardMap.get(connectFromId)!.x +
                  cardMap.get(connectFromId)!.width / 2
                }
                y1={
                  cardMap.get(connectFromId)!.y +
                  cardMap.get(connectFromId)!.height / 2
                }
                x2={pointerWorld.x}
                y2={pointerWorld.y}
                stroke={strokeColor}
                strokeWidth={2}
                strokeDasharray="5 5"
              />
            )}

            {/* Freehand Strokes */}
            {strokes.map((stroke) => (
              <path
                key={stroke.id}
                d={pointsToSvgPath(stroke.points)}
                fill="none"
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={stroke.tool === "highlighter" ? 0.35 : 0.95}
                className={
                  tool === "eraser"
                    ? "pointer-events-auto cursor-pointer hover:opacity-30"
                    : ""
                }
                onClick={() => {
                  if (tool !== "eraser") return;
                  setStrokes((prev) => {
                    const next = prev.filter((s) => s.id !== stroke.id);
                    schedulePersist({ strokes: next });
                    return next;
                  });
                }}
              />
            ))}

            {activeStroke && (
              <path
                d={pointsToSvgPath(activeStroke.points)}
                fill="none"
                stroke={activeStroke.color}
                strokeWidth={activeStroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={activeStroke.tool === "highlighter" ? 0.35 : 0.95}
              />
            )}
          </svg>

          {/* Cards Layer */}
          {cards.map((card) => {
            const tint = card.color ? CARD_TINTS[card.color] : null;
            const isConnectSource = connectFromId === card.id;

            return (
              <div
                key={card.id}
                style={{
                  left: card.x,
                  top: card.y,
                  width: card.width,
                  height: card.height,
                  backgroundColor: tint?.bg ?? "var(--surface)",
                  borderColor: isConnectSource
                    ? "var(--accent)"
                    : tint?.border ?? "var(--border)",
                }}
                onClick={(e) => {
                  if (tool === "connect") {
                    e.stopPropagation();
                    if (!connectFromId) {
                      setConnectFromId(card.id);
                    } else {
                      addEdge(connectFromId, card.id);
                      setConnectFromId(null);
                    }
                  }
                }}
                className={`group absolute flex flex-col rounded-2xl border p-3 shadow-md transition-shadow hover:shadow-lg ${
                  isConnectSource ? "ring-2 ring-[var(--accent)]" : ""
                }`}
              >
                {/* Card Header (Drag Handle) */}
                <div
                  onPointerDown={(e) => {
                    if (tool === "connect") return;
                    e.stopPropagation();
                    dragCardRef.current = {
                      cardId: card.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: card.x,
                      origY: card.y,
                    };
                  }}
                  className="mb-2 flex cursor-grab items-center justify-between gap-2 active:cursor-grabbing"
                >
                  <input
                    type="text"
                    value={card.title}
                    onChange={(e) =>
                      updateCard(card.id, { title: e.target.value })
                    }
                    onMouseDown={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="min-w-0 flex-1 truncate bg-transparent text-xs font-semibold text-[var(--foreground)] focus:outline-none"
                  />

                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      title="Connect to another card"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTool("connect");
                        setConnectFromId(card.id);
                      }}
                      className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--accent)]"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Remove card"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeCard(card.id);
                      }}
                      className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-red-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Card Body */}
                <AssetCardBody
                  card={card}
                  onUpdateCard={updateCard}
                  onOpenNoteById={onOpenNoteById}
                  onPreviewPdf={(title, url) => setPdfPreview({ title, url })}
                />

                {/* Bottom-Right Resize Handle */}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    resizeCardRef.current = {
                      cardId: card.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origW: card.width,
                      origH: card.height,
                    };
                  }}
                  title="Drag to resize"
                  className="absolute bottom-1.5 right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border-b-2 border-r-2 border-[var(--muted)]/50 opacity-0 transition-opacity group-hover:opacity-100"
                />
              </div>
            );
          })}
        </div>

        {/* Empty Canvas Hint */}
        {cards.length === 0 && strokes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/75 px-6 py-5 text-center backdrop-blur-sm">
              <p className="text-sm font-medium text-[var(--foreground)]">
                Drop files, PDFs, videos, images, or links anywhere
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Use the top bar to add pages &amp; stickies, or the left rail to
                connect cards and draw.
              </p>
            </div>
          </div>
        )}

        {/* Connect Mode Banner */}
        {tool === "connect" && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1 text-xs font-medium shadow-md">
            {connectFromId
              ? "Click a target card to connect"
              : "Click a source card to start connecting"}
          </div>
        )}

        {/* Bottom-Right Zoom Controls */}
        <div className="absolute bottom-3 right-3 z-30 flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-1 text-xs shadow-lg backdrop-blur-md">
          <button
            type="button"
            title="Zoom out"
            onClick={() => {
              const nextVp = {
                ...viewport,
                zoom: Math.max(0.25, viewport.zoom - 0.15),
              };
              setViewport(nextVp);
              schedulePersist({ viewport: nextVp });
            }}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <span className="min-w-[42px] text-center text-[11px] font-medium tabular-nums">
            {Math.round(viewport.zoom * 100)}%
          </span>

          <button
            type="button"
            title="Zoom in"
            onClick={() => {
              const nextVp = {
                ...viewport,
                zoom: Math.min(2.5, viewport.zoom + 0.15),
              };
              setViewport(nextVp);
              schedulePersist({ viewport: nextVp });
            }}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Reset view"
            onClick={() => {
              const nextVp = { x: 0, y: 0, zoom: 1 };
              setViewport(nextVp);
              schedulePersist({ viewport: nextVp });
            }}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Add Web Clipping / Video URL Modal */}
      {linkModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setLinkModalOpen(false);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const classified = classifyUrl(linkUrlInput);
                if (!classified) return;
                const pt = screenToWorld(
                  window.innerWidth / 2 - 150,
                  window.innerHeight / 2 - 110,
                );
                addCard({
                  type:
                    classified.category === "video"
                      ? "video"
                      : classified.category === "image"
                        ? "image"
                        : "link",
                  x: pt.x,
                  y: pt.y,
                  width: classified.category === "video" ? 320 : 280,
                  height: classified.category === "video" ? 230 : 200,
                  title: linkTitleInput.trim() || classified.url,
                  url: classified.url,
                });
                setLinkModalOpen(false);
              }}
              className="w-full max-w-md space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  Add Web Clipping / Video / Article
                </h3>
                <button
                  type="button"
                  onClick={() => setLinkModalOpen(false)}
                  className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <input
                type="url"
                required
                autoFocus
                value={linkUrlInput}
                onChange={(e) => setLinkUrlInput(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
              />

              <input
                type="text"
                value={linkTitleInput}
                onChange={(e) => setLinkTitleInput(e.target.value)}
                placeholder="Label / Title (optional)"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
              />

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLinkModalOpen(false)}
                  className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--hover)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
                >
                  Add to Canvas
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

      {/* Link Existing Smriti Page Modal */}
      {pageModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setPageModalOpen(false);
            }}
          >
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl">
              <div className="flex items-center gap-2 border-b border-[var(--border)] px-3.5 py-2.5">
                <Search className="h-4 w-4 text-[var(--muted)]" />
                <input
                  type="text"
                  autoFocus
                  value={pageSearch}
                  onChange={(e) => setPageSearch(e.target.value)}
                  placeholder="Pick a page to pin on the workbench..."
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setPageModalOpen(false)}
                  className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto p-2">
                {filteredPages.length === 0 ? (
                  <p className="p-3 text-center text-xs text-[var(--muted)]">
                    No pages found
                  </p>
                ) : (
                  filteredPages.map((page) => (
                    <button
                      key={page.id}
                      type="button"
                      onClick={() => {
                        const pt = screenToWorld(
                          window.innerWidth / 2 - 130,
                          window.innerHeight / 2 - 90,
                        );
                        addCard({
                          type: "note",
                          x: pt.x,
                          y: pt.y,
                          width: 260,
                          height: 180,
                          title: page.title?.trim() || "Untitled Page",
                          content: "",
                          noteId: page.id,
                          color: "sky",
                        });
                        setPageModalOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs hover:bg-[var(--hover)]"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                      <span className="truncate font-medium">
                        {page.title?.trim() || "Untitled Page"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Edit / Delete Edge Modal */}
      {editingEdge &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setEditingEdge(null);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setEdges((prev) => {
                  const next = prev.map((ed) =>
                    ed.id === editingEdge.id
                      ? { ...ed, label: editingEdge.label }
                      : ed,
                  );
                  schedulePersist({ edges: next });
                  return next;
                });
                setEditingEdge(null);
              }}
              className="w-full max-w-sm space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--foreground)] shadow-2xl"
            >
              <h3 className="text-sm font-semibold">Connection Label</h3>
              <input
                type="text"
                autoFocus
                value={editingEdge.label ?? ""}
                onChange={(e) =>
                  setEditingEdge({ ...editingEdge, label: e.target.value })
                }
                placeholder="e.g. leads to, evidence, related..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEdges((prev) => {
                      const next = prev.filter((ed) => ed.id !== editingEdge.id);
                      schedulePersist({ edges: next });
                      return next;
                    });
                    setEditingEdge(null);
                  }}
                  className="rounded-xl px-3 py-1.5 text-xs font-medium text-red-500 hover:bg-red-500/10"
                >
                  Remove Link
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingEdge(null)}
                    className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
                  >
                    Save
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body,
        )}

      {/* Inline PDF Preview Modal */}
      {pdfPreview &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setPdfPreview(null);
            }}
          >
            <div className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
                <span className="truncate text-sm font-semibold">
                  {pdfPreview.title}
                </span>
                <button
                  type="button"
                  onClick={() => setPdfPreview(null)}
                  className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <iframe
                src={pdfPreview.url}
                title={pdfPreview.title}
                className="h-full w-full flex-1 border-0 bg-white"
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

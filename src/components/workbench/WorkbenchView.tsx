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
  Check,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Grid3x3,
  Headphones,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  MessageSquarePlus,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { SubpagesMenuButton } from "@/components/notes/SubpagesMenuButton";
import type {
  LocalNote,
  LocalWorkbench,
  NoteKind,
  SketchPencilTexture,
  StickyColor,
  WorkbenchCard,
  WorkbenchCardType,
  WorkbenchEdge,
  WorkbenchFontFamily,
  WorkbenchStroke,
} from "@/database/dexie";
import {
  deleteLocalAsset,
  getLocalAsset,
  saveLocalAsset,
  useLocalAssetUrl,
} from "@/database/assets";
import { updateLocalNoteFromRemoteCollab } from "@/database/notes";
import {
  classifyUrl,
  extractYouTubeVideoId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
} from "@/lib/media/urlParser";
import { FileManagerTile } from "./fileTypeIcons";
import { ExcalidrawStickyCard } from "./ExcalidrawStickyCard";
import {
  clampCardDimensions,
  deriveMediaTitle,
  findEmptyPosition,
  getNextZIndex,
  tidyUpCards,
} from "./layoutHelpers";
import {
  getStrokeBounds,
  SketchLayer,
  type ResizeHandle,
} from "./SketchLayer";
import {
  doesEraserSegmentHitStroke,
  isStrokeInLasso,
  translateStroke,
  type Point,
} from "@/components/drawing/lassoUtils";
import {
  convertStrokeToRecognizedShape,
  recognizeDrawnShape,
} from "@/components/drawing/shapeRecognition";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { SketchPageTopbar } from "@/components/sketchbook/SketchPageTopbar";
import {
  getSketchFontClass,
  isFreehandInkTool,
  isShapeTool,
  SketchbookToolbar,
  type SketchbookTool,
} from "@/components/sketchbook/SketchbookToolbar";
import type { SketchDockStyle } from "@/settings/types";
import { SketchbookPreviewSvg } from "@/components/drawing/SketchbookPreviewSvg";
import {
  isSketchbookNote,
  parseSketchbookData,
  serializeSketchbookData,
} from "@/lib/sketchbookHelpers";
import {
  deriveTitleFromSketchbook,
  isUntitledPlaceholder,
} from "@/lib/noteNaming";
import { TwoFingerTapTracker } from "@/lib/touchGestures";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import { useIsMobile } from "@/hooks/useIsMobile";
import {
  WorkbenchContextMenu,
  type WorkbenchContextMenuTarget,
} from "./WorkbenchContextMenu";
import { useOptionalCollab } from "@/components/collab/CollabContext";
import { RemoteCursorsOverlay } from "@/components/collab/RemoteCursorsOverlay";
import {
  applySketchbookDataToYDoc,
  extractSketchbookDataFromYDoc,
  getDocMetaMap,
  getSketchCardsMap,
  getSketchEdgesMap,
  getSketchStrokesMap,
  getYjsChangedKeys,
  mergeCardsPreservingDirty,
  patchDocMetaInYDoc,
  readDocMetaFromYDoc,
} from "@/lib/collab/crdtSchema";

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
  onCreateSubpage?: (
    parentId: string,
    title?: string,
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
  onGoHome?: () => void;
}

type ToolMode = SketchbookTool | "connect";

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

function isSafeExternalUrl(raw?: string): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function AssetCardBody({
  card,
  linkedNote,
  onUpdateCard,
  onOpenNoteById,
}: {
  card: WorkbenchCard;
  linkedNote?: LocalNote;
  onUpdateCard: (id: string, changes: Partial<WorkbenchCard>) => void;
  onOpenNoteById: (noteId: string) => void;
}) {
  const { url: localUrl } = useLocalAssetUrl(card.assetId || null);
  const resolvedUrl = localUrl || card.url || "";

  if (card.type === "note") {
    const isSketch = isSketchbookNote(linkedNote);
    const sketchData = isSketch
      ? parseSketchbookData(linkedNote?.sketchbookData)
      : null;

    return (
      <div className="flex flex-1 flex-col gap-1.5 overflow-hidden">
        {isSketch && sketchData && sketchData.strokes.length > 0 && (
          <SketchbookPreviewSvg
            strokes={sketchData.strokes}
            className="h-24 w-full shrink-0 rounded-lg border border-[var(--border)]/60 bg-[var(--background)]/75"
          />
        )}
        <textarea
          value={card.content ?? ""}
          onChange={(e) => onUpdateCard(card.id, { content: e.target.value })}
          placeholder={isSketch ? "Sketchbook notes..." : "Summary or case notes..."}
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
            {isSketch ? "Open Sketchbook" : "Open Page"}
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

  if (card.type === "audio") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-[var(--border)]/60 bg-[var(--background)]/50 p-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--muted)]">
          <Headphones className="h-4 w-4 text-[var(--accent)]" />
          <span className="truncate">{card.title || "Audio Track"}</span>
        </div>
        {resolvedUrl ? (
          <audio
            controls
            src={resolvedUrl}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="w-full"
          />
        ) : (
          <span className="text-[11px] text-[var(--muted)]">Loading audio...</span>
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
        <span className="truncate">{domain || "Web Clipping"}</span>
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

      {isSafeExternalUrl(card.url) && (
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
  onCreateSubpage,
  onGoHome,
}: WorkbenchViewProps) {
  const [tool, setTool] = useState<ToolMode>("select");
  const [isDark, setIsDark] = useState(false);
  const [strokeColor, setStrokeColor] = useState("#2563eb");
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [brushOpacity, setBrushOpacity] = useState(1);
  const [pencilTexture, setPencilTexture] =
    useState<SketchPencilTexture>("graphite");
  const [fillStyle, setFillStyle] =
    useState<NonNullable<WorkbenchStroke["fillStyle"]>>("none");
  const [fillColor, setFillColor] = useState("");
  const [strokeStyle, setStrokeStyle] =
    useState<NonNullable<WorkbenchStroke["strokeStyle"]>>("solid");
  const [crispShapes, setCrispShapes] = useState(false);
  const [sketchFont, setSketchFont] = useState<WorkbenchFontFamily>("virgil");
  const [fontSize, setFontSize] = useState(18);
  const [autoAlignNotice, setAutoAlignNotice] = useState<string | null>(null);

  const [cards, setCards] = useState<WorkbenchCard[]>(
    activeWorkbench?.cards ?? [],
  );
  const [edges, setEdges] = useState<WorkbenchEdge[]>(
    activeWorkbench?.edges ?? [],
  );
  const [strokes, setStrokes] = useState<WorkbenchStroke[]>(
    activeWorkbench?.strokes ?? [],
  );
  const [undoStack, setUndoStack] = useState<WorkbenchStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<WorkbenchStroke[][]>([]);
  const [viewport, setViewport] = useState(
    activeWorkbench?.viewport ?? { x: 0, y: 0, zoom: 1 },
  );
  const [boardTitle, setBoardTitle] = useState(
    activeWorkbench?.title ?? "",
  );
  const [prevBoardId, setPrevBoardId] = useState(activeWorkbench?.id);

  if (activeWorkbench?.id !== prevBoardId) {
    setPrevBoardId(activeWorkbench?.id);
    setCards(activeWorkbench?.cards ?? []);
    setEdges(activeWorkbench?.edges ?? []);
    setStrokes(activeWorkbench?.strokes ?? []);
    setUndoStack([]);
    setRedoStack([]);
    setViewport(activeWorkbench?.viewport ?? { x: 0, y: 0, zoom: 1 });
    setBoardTitle(activeWorkbench?.title ?? "");
  }

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [lassoPath, setLassoPath] = useState<Point[] | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [pointerWorld, setPointerWorld] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [activeStroke, setActiveStroke] = useState<WorkbenchStroke | null>(
    null,
  );
  const settingsCtx = useOptionalSmritiSettings();
  const isCompactViewport = useIsMobile(1024);
  const collab = useOptionalCollab();
  const collabClient = collab?.client ?? null;
  const canEditDoc = collab?.canEditDoc ?? true;
  const canCommentDoc = collab?.canCommentDoc ?? false;
  const workbenchGridDefault = settingsCtx?.settings.workbenchShowGrid ?? true;
  const touchTwoFingerContextMenu =
    settingsCtx?.settings.touchTwoFingerContextMenu ?? true;
  const rawDockStyle = settingsCtx?.settings.sketchDockStyle ?? "pill-bottom";
  const dockStyle: SketchDockStyle =
    rawDockStyle === "side-left" ? "side-left" : "pill-bottom";
  const autoAlignShapes =
    settingsCtx?.settings.sketchAutoAlignShapes ?? true;

  useEffect(() => {
    const checkDark = () => {
      const root = document.documentElement;
      setIsDark(
        root.classList.contains("dark") ||
          root.getAttribute("data-theme-mode") === "dark",
      );
    };
    checkDark();
    const observer = new MutationObserver(checkDark);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme-mode", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!autoAlignNotice) return;
    const t = window.setTimeout(() => setAutoAlignNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [autoAlignNotice]);

  const [isDragOver, setIsDragOver] = useState(false);
  const [showGrid, setShowGrid] = useState(workbenchGridDefault);
  const prevWorkbenchGridDefaultRef = useRef(workbenchGridDefault);
  useEffect(() => {
    if (prevWorkbenchGridDefaultRef.current !== workbenchGridDefault) {
      prevWorkbenchGridDefaultRef.current = workbenchGridDefault;
      queueMicrotask(() => setShowGrid(workbenchGridDefault));
    }
  }, [workbenchGridDefault]);
  const [spacePressed, setSpacePressed] = useState(false);
  const [clipboardItem, setClipboardItem] = useState<
    | { kind: "card"; card: WorkbenchCard }
    | { kind: "stroke"; stroke: WorkbenchStroke }
    | null
  >(null);

  // Inline sketch text editor
  const [editingText, setEditingText] = useState<{
    id?: string;
    x: number;
    y: number;
    value: string;
    color?: string;
    fontSize?: number;
  } | null>(null);

  // Context Menu
  const [contextMenu, setContextMenu] = useState<{
    target: WorkbenchContextMenuTarget;
    x: number;
    y: number;
  } | null>(null);

  // Modals & Pending Placement Coordinates
  const [pendingInsertPos, setPendingInsertPos] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkTitleInput, setLinkTitleInput] = useState("");
  const [pageModalOpen, setPageModalOpen] = useState(false);
  const [pageSearch, setPageSearch] = useState("");
  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    url: string;
    revokeOnClose?: boolean;
  } | null>(null);
  const [editingEdge, setEditingEdge] = useState<WorkbenchEdge | null>(null);
  const [renamingCard, setRenamingCard] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const workbenchRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [canvasSize, setCanvasSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const prevCanvasSizeRef = useRef<{ width: number; height: number } | null>(
    null,
  );
  const viewportRef = useRef(viewport);
  const twoFingerTapRef = useRef(new TwoFingerTapTracker());
  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);
  const activeTouchPointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map(),
  );
  const pinchStateRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
  } | null>(null);

  type WorkbenchPatch = Partial<
    Pick<LocalWorkbench, "title" | "cards" | "edges" | "strokes" | "viewport">
  >;
  const pendingPatchesRef = useRef<Map<string, WorkbenchPatch>>(new Map());
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const onUpdateWorkbenchRef = useRef(onUpdateWorkbench);

  useEffect(() => {
    onUpdateWorkbenchRef.current = onUpdateWorkbench;
  }, [onUpdateWorkbench]);

  const cardsRef = useRef(cards);
  const edgesRef = useRef(edges);
  const strokesRef = useRef(strokes);
  const boardTitleRef = useRef(boardTitle);
  const titleFocusedRef = useRef(false);
  const userEditedTitleRef = useRef(false);
  const dirtyTitleRef = useRef(false);
  const editingCardIdRef = useRef<string | null>(null);
  const dirtyCardIdsRef = useRef<Set<string>>(new Set());
  const deletedCardIdsRef = useRef<Set<string>>(new Set());
  const dirtyStrokesRef = useRef(false);
  const activeStrokeRef = useRef<WorkbenchStroke | null>(null);
  const autoAlignTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clipboardItemRef = useRef(clipboardItem);

  useEffect(() => {
    cardsRef.current = cards;
    edgesRef.current = edges;
    strokesRef.current = strokes;
    boardTitleRef.current = boardTitle;
    clipboardItemRef.current = clipboardItem;
  }, [cards, edges, strokes, boardTitle, clipboardItem]);

  useEffect(() => {
    return () => {
      if (autoAlignTimerRef.current) {
        clearTimeout(autoAlignTimerRef.current);
      }
    };
  }, []);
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
  const dragStrokeRef = useRef<{
    strokeId: string;
    startX: number;
    startY: number;
    origStrokes: Map<string, WorkbenchStroke>;
  } | null>(null);
  const eraserLastPtRef = useRef<Point | null>(null);
  const resizeStrokeRef = useRef<{
    strokeId: string;
    handle: ResizeHandle;
    startX: number;
    startY: number;
    origStroke: WorkbenchStroke;
  } | null>(null);

  const flushBoardPersist = useCallback(
    (boardId: string) => {
      const patch = pendingPatchesRef.current.get(boardId);
      if (!patch) return;
      pendingPatchesRef.current.delete(boardId);
      const timer = saveTimersRef.current.get(boardId);
      if (timer) {
        clearTimeout(timer);
        saveTimersRef.current.delete(boardId);
      }
      onUpdateWorkbenchRef.current(boardId, patch);

      if (collabClient && canEditDoc && boardId === collabClient.noteId) {
        const nextTitle = patch.title ?? boardTitleRef.current;
        const nextCards = patch.cards ?? cardsRef.current;
        const nextEdges = patch.edges ?? edgesRef.current;
        const nextStrokes = patch.strokes ?? strokesRef.current;
        const nextData = {
          version: 1 as const,
          mode: "workbench" as const,
          layoutMode: "infinite" as const,
          sheets: [],
          cards: nextCards,
          edges: nextEdges,
          strokes: nextStrokes,
          viewport: viewportRef.current,
        };
        applySketchbookDataToYDoc(collabClient.ydoc, nextData, "local");
        if (patch.title !== undefined) {
          patchDocMetaInYDoc(collabClient.ydoc, { title: nextTitle }, "local");
        }
        collabClient.setProjectedFields({
          ...(patch.title !== undefined ? { title: nextTitle } : {}),
          sketchbookData: serializeSketchbookData(nextData),
        });
      }
      if (patch.title !== undefined) {
        dirtyTitleRef.current = false;
      }
      if (patch.cards !== undefined) {
        dirtyCardIdsRef.current.clear();
        deletedCardIdsRef.current.clear();
      }
      if (patch.strokes !== undefined) {
        dirtyStrokesRef.current = false;
      }
    },
    [collabClient, canEditDoc],
  );

    const schedulePersist = useCallback(
    (next: WorkbenchPatch) => {
      if (!activeWorkbench) return;
      if (
        !canEditDoc &&
        (next.title !== undefined ||
          next.cards !== undefined ||
          next.edges !== undefined ||
          next.strokes !== undefined)
      ) {
        return;
      }
      const id = activeWorkbench.id;
      const patch: WorkbenchPatch = { ...next };

      if (
        patch.title === undefined &&
        !userEditedTitleRef.current &&
        !titleFocusedRef.current &&
        isUntitledPlaceholder(boardTitleRef.current) &&
        (patch.cards !== undefined || patch.strokes !== undefined)
      ) {
        const derived = deriveTitleFromSketchbook(
          serializeSketchbookData({
            version: 1,
            mode: "workbench",
            layoutMode: "infinite",
            sheets: [],
            cards: patch.cards ?? cards,
            strokes: patch.strokes ?? strokes,
            edges: patch.edges ?? edges,
            viewport: patch.viewport ?? viewport,
          }),
          "workbench",
          activeWorkbench.createdAt,
        );
        if (derived) {
          patch.title = derived;
          boardTitleRef.current = derived;
          setBoardTitle(derived);
        }
      }

      const existingPatch = pendingPatchesRef.current.get(id) ?? {};
      pendingPatchesRef.current.set(id, { ...existingPatch, ...patch });

      const existingTimer = saveTimersRef.current.get(id);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        flushBoardPersist(id);
      }, 250);
      saveTimersRef.current.set(id, timer);
    },
    [activeWorkbench, cards, edges, flushBoardPersist, strokes, viewport, canEditDoc],
  );

  const collabBoardBootstrappedRef = useRef<string | null>(null);

  // Live CRDT sync for Workboard cards, edges, strokes, and title
  useEffect(() => {
    const boardId = activeWorkbench?.id;
    if (!boardId || !collabClient || !collab?.collabReady) return;
    const ydoc = collabClient.ydoc;
    const yCards = getSketchCardsMap(ydoc);
    const yStrokes = getSketchStrokesMap(ydoc);
    const yEdges = getSketchEdgesMap(ydoc);
    const yMeta = getDocMetaMap(ydoc);

    const buildProtectedCardIds = (): Set<string> => {
      const ids = new Set(dirtyCardIdsRef.current);
      if (editingCardIdRef.current) ids.add(editingCardIdRef.current);
      return ids;
    };

    if (collabBoardBootstrappedRef.current !== boardId) {
      collabBoardBootstrappedRef.current = boardId;
      const hasLocalEdits =
        dirtyTitleRef.current ||
        dirtyCardIdsRef.current.size > 0 ||
        deletedCardIdsRef.current.size > 0 ||
        dirtyStrokesRef.current;

      if (!collab.hadServerCrdtState) {
        const snapshotData = {
          version: 1 as const,
          mode: "workbench" as const,
          layoutMode: "infinite" as const,
          sheets: [],
          cards: cardsRef.current,
          edges: edgesRef.current,
          strokes: strokesRef.current,
          viewport: viewportRef.current,
        };
        applySketchbookDataToYDoc(ydoc, snapshotData, "local-bootstrap");
        patchDocMetaInYDoc(
          ydoc,
          { title: boardTitleRef.current || activeWorkbench?.title || "" },
          "local-bootstrap",
        );
        void collabClient.bootstrapServerOnce({
          title: boardTitleRef.current || activeWorkbench?.title || "",
          sketchbookData: serializeSketchbookData(snapshotData),
        });
      } else if (
        yCards.size > 0 ||
        yStrokes.size > 0 ||
        yEdges.size > 0 ||
        hasLocalEdits
      ) {
        const extracted = extractSketchbookDataFromYDoc(
          ydoc,
          viewportRef.current,
          "workbench",
        );
        const mergedCards = mergeCardsPreservingDirty(
          extracted.cards,
          cardsRef.current,
          buildProtectedCardIds(),
          deletedCardIdsRef.current,
        );
        cardsRef.current = mergedCards;
        edgesRef.current = extracted.edges;
        setCards(mergedCards);
        setEdges(extracted.edges);
        if (!dirtyStrokesRef.current && !activeStrokeRef.current) {
          strokesRef.current = extracted.strokes;
          setStrokes(extracted.strokes);
        }
        const meta = readDocMetaFromYDoc(ydoc);
        if (
          meta.title !== undefined &&
          meta.title !== boardTitleRef.current &&
          !dirtyTitleRef.current &&
          !titleFocusedRef.current &&
          !userEditedTitleRef.current
        ) {
          boardTitleRef.current = meta.title;
          setBoardTitle(meta.title);
        }
      }
    }

    const handleAfterTx = (tx: unknown) => {
      const origin = (tx as { origin?: unknown })?.origin;
      if (origin !== "remote") return;

      const cardsChanged = getYjsChangedKeys(tx, yCards);
      const edgesChanged = getYjsChangedKeys(tx, yEdges);
      const strokesChanged = getYjsChangedKeys(tx, yStrokes);
      const metaChanged = getYjsChangedKeys(tx, yMeta);
      if (!cardsChanged && !edgesChanged && !strokesChanged && !metaChanged) {
        return;
      }

      const extracted = extractSketchbookDataFromYDoc(
        ydoc,
        viewportRef.current,
        "workbench",
      );

      if (cardsChanged) {
        const mergedCards = mergeCardsPreservingDirty(
          extracted.cards,
          cardsRef.current,
          buildProtectedCardIds(),
          deletedCardIdsRef.current,
        );
        cardsRef.current = mergedCards;
        setCards(mergedCards);
      }

      if (edgesChanged) {
        edgesRef.current = extracted.edges;
        setEdges(extracted.edges);
      }

      if (strokesChanged && !dirtyStrokesRef.current && !activeStrokeRef.current) {
        strokesRef.current = extracted.strokes;
        setStrokes(extracted.strokes);
      }

      const meta = readDocMetaFromYDoc(ydoc);
      const canApplyRemoteTitle =
        Boolean(metaChanged?.has("title")) &&
        meta.title !== undefined &&
        meta.title !== boardTitleRef.current &&
        !dirtyTitleRef.current &&
        !titleFocusedRef.current;

      if (canApplyRemoteTitle && meta.title !== undefined) {
        boardTitleRef.current = meta.title;
        setBoardTitle(meta.title);
      }

      void updateLocalNoteFromRemoteCollab(boardId, {
        ...(canApplyRemoteTitle && meta.title !== undefined
          ? { title: meta.title }
          : {}),
        sketchbookData: serializeSketchbookData(extracted),
      });
    };

    ydoc.on("afterTransaction", handleAfterTx);
    return () => {
      ydoc.off("afterTransaction", handleAfterTx);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkbench?.id, collabClient, collab?.collabReady, collab?.hadServerCrdtState]);

  const hasActiveWorkbench = Boolean(activeWorkbench);

  const applyViewport = useCallback(
    (nextVp: { x: number; y: number; zoom: number }) => {
      viewportRef.current = nextVp;
      setViewport(nextVp);
      schedulePersist({ viewport: nextVp });
    },
    [schedulePersist],
  );

  // Register anchor jump handler so clicking a thread pans cleanly to its card/pin
  useEffect(() => {
    if (!collab) return;
    collab.registerAnchorJumpHandler((_anchorType, anchorData) => {
      let wx = anchorData.worldX;
      let wy = anchorData.worldY;
      if (anchorData.cardId) {
        const card = cardsRef.current.find((c) => c.id === anchorData.cardId);
        if (card) {
          wx = card.x + card.width / 2;
          wy = card.y + card.height / 2;
          setSelectedCardId(card.id);
        }
      }
      if (typeof wx !== "number" || typeof wy !== "number") return;
      const rect = canvasRef.current?.getBoundingClientRect();
      const width = rect?.width ?? 800;
      const height = rect?.height ?? 600;
      const z = viewportRef.current.zoom;
      applyViewport({
        x: Math.round(width / 2 - wx * z),
        y: Math.round(height / 2 - wy * z),
        zoom: z,
      });
    });
    return () => collab.registerAnchorJumpHandler(null);
  }, [collab, applyViewport]);

  useEffect(() => {
    const pendingPatches = pendingPatchesRef.current;
    const timers = saveTimersRef.current;

    const flushAllPending = () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();

      const snapshot = new Map(pendingPatches);
      pendingPatches.clear();
      for (const [boardId, patch] of snapshot) {
        onUpdateWorkbenchRef.current(boardId, patch);
      }
    };

    window.addEventListener("pagehide", flushAllPending);
    return () => {
      window.removeEventListener("pagehide", flushAllPending);
      flushAllPending();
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

  const getViewportCenterWorld = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 120, y: 120 };
    return screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }, [screenToWorld]);

  const addCard = useCallback(
    (partial: Omit<WorkbenchCard, "id">) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const clampedSize = rect
        ? clampCardDimensions(
            partial.width,
            partial.height,
            rect.width,
            rect.height,
            viewportRef.current.zoom,
          )
        : { width: partial.width, height: partial.height };

      const prev = cardsRef.current;
      const pos = findEmptyPosition(
        prev,
        clampedSize.width,
        clampedSize.height,
        {
          x: partial.x,
          y: partial.y,
        },
      );
      const created: WorkbenchCard = {
        id: crypto.randomUUID(),
        ...partial,
        width: clampedSize.width,
        height: clampedSize.height,
        x: pos.x,
        y: pos.y,
        zIndex: partial.zIndex ?? getNextZIndex(prev),
      };
      const next = [...prev, created];
      dirtyCardIdsRef.current.add(created.id);
      cardsRef.current = next;
      setCards(next);
      schedulePersist({ cards: next });
    },
    [schedulePersist],
  );

  const updateCard = useCallback(
    (id: string, changes: Partial<WorkbenchCard>) => {
      const next = cardsRef.current.map((c) =>
        c.id === id ? { ...c, ...changes } : c,
      );
      dirtyCardIdsRef.current.add(id);
      cardsRef.current = next;
      setCards(next);
      schedulePersist({ cards: next });
    },
    [schedulePersist],
  );

  const bringCardToFront = useCallback(
    (id: string) => {
      setCards((prev) => {
        const nextZ = getNextZIndex(prev);
        const target = prev.find((c) => c.id === id);
        if (!target || (target.zIndex ?? 1) === nextZ - 1) return prev;
        const next = prev.map((c) => (c.id === id ? { ...c, zIndex: nextZ } : c));
        schedulePersist({ cards: next });
        return next;
      });
    },
    [schedulePersist],
  );

  const sendCardToBack = useCallback(
    (id: string) => {
      setCards((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, zIndex: 0 } : c));
        schedulePersist({ cards: next });
        return next;
      });
    },
    [schedulePersist],
  );

  const removeCard = useCallback(
    (id: string) => {
      const prevCards = cardsRef.current;
      const removed = prevCards.find((c) => c.id === id);
      const nextCards = prevCards.filter((c) => c.id !== id);
      const nextEdges = edgesRef.current.filter(
        (e) => e.fromCardId !== id && e.toCardId !== id,
      );

      deletedCardIdsRef.current.add(id);
      dirtyCardIdsRef.current.delete(id);
      cardsRef.current = nextCards;
      edgesRef.current = nextEdges;
      setCards(nextCards);
      setEdges(nextEdges);
      schedulePersist({ cards: nextCards, edges: nextEdges });

      if (removed?.assetId) {
        const assetStillUsed =
          nextCards.some((c) => c.assetId === removed.assetId) ||
          (clipboardItemRef.current?.kind === "card" &&
            clipboardItemRef.current.card.assetId === removed.assetId);
        if (!assetStillUsed) {
          void deleteLocalAsset(removed.assetId);
        }
      }

      if (selectedCardId === id) setSelectedCardId(null);
    },
    [schedulePersist, selectedCardId],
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

  const commitStrokes = useCallback(
    (nextStrokes: WorkbenchStroke[], recordHistory = true) => {
      if (!canEditDoc) return;
      const prevSnapshot = strokesRef.current;
      if (recordHistory) {
        setUndoStack((prev) => [...prev.slice(-49), prevSnapshot]);
        setRedoStack([]);
      }
      strokesRef.current = nextStrokes;
      dirtyStrokesRef.current = true;
      setStrokes(nextStrokes);
      schedulePersist({ strokes: nextStrokes });
    },
    [canEditDoc, schedulePersist],
  );

  const handleUndoStroke = useCallback(() => {
    if (undoStack.length === 0) return;
    const currentSnapshot = strokesRef.current;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [currentSnapshot, ...prev]);
    strokesRef.current = previous;
    setStrokes(previous);
    setSelectedStrokeId(null);
    setSelectedStrokeIds(new Set());
    schedulePersist({ strokes: previous });
  }, [schedulePersist, undoStack]);

  const handleRedoStroke = useCallback(() => {
    if (redoStack.length === 0) return;
    const currentSnapshot = strokesRef.current;
    const [next, ...rest] = redoStack;
    setRedoStack(rest);
    setUndoStack((prev) => [...prev.slice(-49), currentSnapshot]);
    strokesRef.current = next;
    setStrokes(next);
    setSelectedStrokeId(null);
    setSelectedStrokeIds(new Set());
    schedulePersist({ strokes: next });
  }, [redoStack, schedulePersist]);

  const removeStroke = useCallback(
    (id: string) => {
      commitStrokes(strokesRef.current.filter((s) => s.id !== id));
      if (selectedStrokeId === id) setSelectedStrokeId(null);
    },
    [commitStrokes, selectedStrokeId],
  );

  const updateStroke = useCallback(
    (id: string, changes: Partial<WorkbenchStroke>) => {
      setStrokes((prev) => {
        const next = prev.map((s) => (s.id === id ? { ...s, ...changes } : s));
        schedulePersist({ strokes: next });
        return next;
      });
    },
    [schedulePersist],
  );

  const bringStrokeToFront = useCallback(
    (id: string) => {
      setStrokes((prev) => {
        const target = prev.find((s) => s.id === id);
        if (!target) return prev;
        const next = [...prev.filter((s) => s.id !== id), target];
        schedulePersist({ strokes: next });
        return next;
      });
    },
    [schedulePersist],
  );

  const sendStrokeToBack = useCallback(
    (id: string) => {
      setStrokes((prev) => {
        const target = prev.find((s) => s.id === id);
        if (!target) return prev;
        const next = [target, ...prev.filter((s) => s.id !== id)];
        schedulePersist({ strokes: next });
        return next;
      });
    },
    [schedulePersist],
  );

  const duplicateStroke = useCallback(
    (stroke: WorkbenchStroke, targetPos?: { x: number; y: number }) => {
      const bounds = getStrokeBounds(stroke);
      const dx = targetPos ? targetPos.x - bounds.x : 24;
      const dy = targetPos ? targetPos.y - bounds.y : 24;
      const copy: WorkbenchStroke = {
        ...stroke,
        id: crypto.randomUUID(),
        x: stroke.x !== undefined ? stroke.x + dx : undefined,
        y: stroke.y !== undefined ? stroke.y + dy : undefined,
        endX: stroke.endX !== undefined ? stroke.endX + dx : undefined,
        endY: stroke.endY !== undefined ? stroke.endY + dy : undefined,
        points: stroke.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
        seed: Math.floor(Math.random() * 100000),
      };
      setStrokes((prev) => {
        const next = [...prev, copy];
        schedulePersist({ strokes: next });
        return next;
      });
      setSelectedStrokeId(copy.id);
      setSelectedCardId(null);
    },
    [schedulePersist],
  );

  const pasteAt = useCallback(
    (x: number, y: number) => {
      if (!clipboardItem) return;
      if (clipboardItem.kind === "card") {
        addCard({
          ...clipboardItem.card,
          x,
          y,
          title: `${clipboardItem.card.title} (Copy)`,
        });
      } else {
        duplicateStroke(clipboardItem.stroke, { x, y });
      }
    },
    [addCard, clipboardItem, duplicateStroke],
  );

  const zoomAtPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const currentVp = viewportRef.current;
      const rect = canvasRef.current?.getBoundingClientRect();
      const nextZoom = Math.min(2.5, Math.max(0.25, nextZoomRaw));
      if (!rect) {
        applyViewport({ ...currentVp, zoom: nextZoom });
        return;
      }
      const cx = (clientX ?? rect.left + rect.width / 2) - rect.left;
      const cy = (clientY ?? rect.top + rect.height / 2) - rect.top;
      const worldX = (cx - currentVp.x) / currentVp.zoom;
      const worldY = (cy - currentVp.y) / currentVp.zoom;
      applyViewport({
        x: cx - worldX * nextZoom,
        y: cy - worldY * nextZoom,
        zoom: nextZoom,
      });
    },
    [applyViewport],
  );

  const fitToScreen = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || (cards.length === 0 && strokes.length === 0)) {
        applyViewport({ x: 0, y: 0, zoom: 1 });
        return;
      }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const c of cards) {
      minX = Math.min(minX, c.x);
      minY = Math.min(minY, c.y);
      maxX = Math.max(maxX, c.x + c.width);
      maxY = Math.max(maxY, c.y + c.height);
    }
    for (const s of strokes) {
      const b = getStrokeBounds(s);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }

    const contentW = Math.max(100, maxX - minX);
    const contentH = Math.max(100, maxY - minY);
    const padding = 80;
    const zoom = Math.min(
      1.25,
      Math.max(
        0.25,
        Math.min(
          (rect.width - padding * 2) / contentW,
          (rect.height - padding * 2) / contentH,
        ),
      ),
    );
    const cx = minX + contentW / 2;
    const cy = minY + contentH / 2;
    applyViewport({
      x: rect.width / 2 - cx * zoom,
      y: rect.height / 2 - cy * zoom,
      zoom,
    });
  }, [applyViewport, cards, strokes]);

  // Keyboard shortcuts: Spacebar pan, tool hotkeys, Copy/Paste/Duplicate, Undo/Redo, Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedoStroke();
        else handleUndoStroke();
        return;
      }

      if (mod && key === "y") {
        e.preventDefault();
        handleRedoStroke();
        return;
      }

      if (hasActiveWorkbench && mod && key === "0") {
        e.preventDefault();
        applyViewport({ x: 0, y: 0, zoom: 1 });
        return;
      }

      if (hasActiveWorkbench && mod && (key === "=" || key === "+")) {
        e.preventDefault();
        zoomAtPoint(viewportRef.current.zoom + 0.15);
        return;
      }

      if (hasActiveWorkbench && mod && (key === "-" || key === "_")) {
        e.preventDefault();
        zoomAtPoint(viewportRef.current.zoom - 0.15);
        return;
      }

      if (e.shiftKey && (e.key === "!" || e.key === "1")) {
        e.preventDefault();
        fitToScreen();
        return;
      }

      if (mod && key === "c") {
        if (selectedCardId) {
          const card = cards.find((c) => c.id === selectedCardId);
          if (card) {
            e.preventDefault();
            setClipboardItem({ kind: "card", card });
          }
        } else if (selectedStrokeId) {
          const stroke = strokes.find((s) => s.id === selectedStrokeId);
          if (stroke) {
            e.preventDefault();
            setClipboardItem({ kind: "stroke", stroke });
          }
        }
        return;
      }

      if (mod && key === "v" && clipboardItem) {
        e.preventDefault();
        const center = getViewportCenterWorld();
        pasteAt(center.x, center.y);
        return;
      }

      if (mod && key === "d") {
        if (selectedCardId) {
          const card = cards.find((c) => c.id === selectedCardId);
          if (card) {
            e.preventDefault();
            addCard({
              ...card,
              x: card.x + 32,
              y: card.y + 32,
              title: `${card.title} (Copy)`,
            });
          }
        } else if (selectedStrokeId) {
          const stroke = strokes.find((s) => s.id === selectedStrokeId);
          if (stroke) {
            e.preventDefault();
            duplicateStroke(stroke);
          }
        }
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedStrokeIds.size > 0) {
          e.preventDefault();
          commitStrokes(
            strokesRef.current.filter((s) => !selectedStrokeIds.has(s.id)),
          );
          setSelectedStrokeIds(new Set());
          setSelectedStrokeId(null);
        } else if (selectedStrokeId) {
          e.preventDefault();
          removeStroke(selectedStrokeId);
        } else if (selectedCardId) {
          e.preventDefault();
          removeCard(selectedCardId);
        }
        return;
      }

      if (!mod && !e.altKey) {
        const toolShortcuts: Record<string, ToolMode> = {
          v: "select",
          "1": "select",
          s: "lasso",
          h: "pan",
          c: "connect",
          r: "rect",
          d: "diamond",
          o: "ellipse",
          a: "arrow",
          l: "line",
          p: "pen",
          m: "highlighter",
          t: "text",
          e: "eraser",
        };
        const mapped = toolShortcuts[key];
        if (mapped) {
          setTool(mapped);
          setConnectFromId(null);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    addCard,
    applyViewport,
    cards,
    clipboardItem,
    commitStrokes,
    duplicateStroke,
    fitToScreen,
    getViewportCenterWorld,
    handleRedoStroke,
    handleUndoStroke,
    hasActiveWorkbench,
    pasteAt,
    removeCard,
    removeStroke,
    selectedCardId,
    selectedStrokeId,
    selectedStrokeIds,
    strokes,
    zoomAtPoint,
  ]);

  const handleFilesDropOrUpload = useCallback(
    async (files: FileList | File[], worldPos?: { x: number; y: number }) => {
      if (!activeWorkbench) return;
      const basePos = worldPos ?? getViewportCenterWorld();

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const asset = await saveLocalAsset(
          activeWorkbench.id,
          file,
          file.type || "application/octet-stream",
          file.name,
        );

        let type: WorkbenchCardType = "file";
        let width = 124;
        let height = 116;

        const lowerName = file.name.toLowerCase();
        if (file.type.startsWith("image/")) {
          type = "image";
          width = 300;
          height = 240;
        } else if (file.type.startsWith("video/")) {
          type = "video";
          width = 340;
          height = 240;
        } else if (
          file.type.startsWith("audio/") ||
          /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(lowerName)
        ) {
          type = "audio";
          width = 320;
          height = 156;
        } else if (
          file.type === "application/pdf" ||
          lowerName.endsWith(".pdf")
        ) {
          type = "pdf";
          width = 124;
          height = 116;
        }

        const displayTitle =
          type === "video" || type === "audio"
            ? file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ")
            : file.name;

        addCard({
          type,
          x: basePos.x,
          y: basePos.y,
          width,
          height,
          title: displayTitle,
          assetId: asset.id,
          mime: file.type,
          fileName: file.name,
          fileSize: file.size,
        });
      }
    },
    [activeWorkbench, getViewportCenterWorld, addCard],
  );

  const beginEditTextStroke = useCallback((stroke: WorkbenchStroke) => {
    if (stroke.tool !== "text") return;
    setEditingText({
      id: stroke.id,
      x: stroke.x ?? 0,
      y: stroke.y ?? 0,
      value: stroke.text ?? "",
      color: stroke.color,
      fontSize: stroke.fontSize,
    });
  }, []);

  const findStrokeAtPoint = useCallback(
    (pt: Point, onlyText = false): WorkbenchStroke | null => {
      const tolerance = 10 / Math.max(0.25, viewportRef.current.zoom);
      for (let i = strokesRef.current.length - 1; i >= 0; i--) {
        const s = strokesRef.current[i];
        if (onlyText && s.tool !== "text") continue;
        if (
          s.tool === "text" ||
          s.tool === "rect" ||
          s.tool === "diamond" ||
          s.tool === "ellipse" ||
          s.tool === "triangle"
        ) {
          const b = getStrokeBounds(s);
          if (
            pt.x >= b.x - 6 &&
            pt.x <= b.x + b.width + 6 &&
            pt.y >= b.y - 6 &&
            pt.y <= b.y + b.height + 6
          ) {
            return s;
          }
        }
        if (doesEraserSegmentHitStroke(pt, pt, s, tolerance)) {
          return s;
        }
      }
      return null;
    },
    [],
  );

  const commitTextStroke = useCallback(() => {
    if (!editingText) return;
    const trimmed = editingText.value.trim();

    if (editingText.id) {
      if (trimmed) {
        commitStrokes(
          strokesRef.current.map((s) =>
            s.id === editingText.id ? { ...s, text: trimmed } : s,
          ),
        );
      } else {
        commitStrokes(
          strokesRef.current.filter((s) => s.id !== editingText.id),
        );
      }
      setEditingText(null);
      return;
    }

    if (trimmed) {
      const created: WorkbenchStroke = {
        id: crypto.randomUUID(),
        points: [],
        color: strokeColor,
        width: strokeWidth,
        tool: "text",
        x: editingText.x,
        y: editingText.y,
        text: trimmed,
        fontFamily: sketchFont,
        fontSize,
      };
      commitStrokes([...strokesRef.current, created]);
    }
    setEditingText(null);
  }, [commitStrokes, editingText, fontSize, sketchFont, strokeColor, strokeWidth]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2 || activeTouchPointersRef.current.size >= 2) return;

    if (editingText) {
      commitTextStroke();
      return;
    }

    if (
      e.button === 1 ||
      tool === "pan" ||
      spacePressed ||
      (e.pointerType === "touch" && tool === "select")
    ) {
      e.preventDefault();
      if (e.pointerType === "touch" && tool === "select") {
        setSelectedCardId(null);
        setSelectedStrokeId(null);
      }
      panStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        originX: viewportRef.current.x,
        originY: viewportRef.current.y,
      };
      return;
    }

    if (!canEditDoc) return;

    if (tool === "select") {
      setSelectedCardId(null);
      setSelectedStrokeId(null);
      setSelectedStrokeIds(new Set());
      return;
    }

    const pt = screenToWorld(e.clientX, e.clientY);

    if (tool === "lasso") {
      setSelectedCardId(null);
      setSelectedStrokeId(null);
      setSelectedStrokeIds(new Set());
      setLassoPath([pt]);
      return;
    }

    if (tool === "eraser") {
      eraserLastPtRef.current = pt;
      const hit = strokesRef.current.filter((s) =>
        doesEraserSegmentHitStroke(pt, pt, s, 10 / viewportRef.current.zoom),
      );
      if (hit.length > 0) {
        const hitIds = new Set(hit.map((h) => h.id));
        setStrokes((prev) => {
          const next = prev.filter((s) => !hitIds.has(s.id));
          schedulePersist({ strokes: next });
          return next;
        });
      }
      return;
    }

    if (tool === "text") {
      e.preventDefault();
      const existingText = findStrokeAtPoint(pt, true);
      if (existingText) {
        beginEditTextStroke(existingText);
      } else {
        setEditingText({ x: pt.x, y: pt.y, value: "" });
      }
      return;
    }

    if (isFreehandInkTool(tool)) {
      const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
      const freeStroke: WorkbenchStroke = {
        id: crypto.randomUUID(),
        points: [pt],
        pressures: e.pointerType === "pen" ? [pressure] : undefined,
        color: strokeColor,
        width:
          tool === "highlighter"
            ? strokeWidth * 4
            : tool === "brush"
              ? strokeWidth * 1.4
              : strokeWidth,
        tool,
        opacity:
          tool === "highlighter" ? Math.min(0.42, brushOpacity) : brushOpacity,
        ...(tool === "pencil" ? { pencilTexture } : {}),
      };
      activeStrokeRef.current = freeStroke;
      setActiveStroke(freeStroke);
      return;
    }

    if (isShapeTool(tool)) {
      const shapeId = crypto.randomUUID();
      const shapeSeed =
        Array.from(shapeId).reduce(
          (acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 100000,
          7,
        ) || 1;
      const shapeStroke: WorkbenchStroke = {
        id: shapeId,
        points: [],
        color: strokeColor,
        width: strokeWidth,
        tool,
        x: pt.x,
        y: pt.y,
        endX: pt.x,
        endY: pt.y,
        fillColor: fillColor || strokeColor,
        fillStyle,
        strokeStyle,
        opacity: brushOpacity,
        roughness: crispShapes ? 0 : 1.4,
        seed: shapeSeed,
      };
      activeStrokeRef.current = shapeStroke;
      setActiveStroke(shapeStroke);
      return;
    }

    if (tool === "connect") {
      setConnectFromId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const worldPt = screenToWorld(e.clientX, e.clientY);
    collabClient?.sendPresenceHeartbeat({
      surface: "workbench",
      cursor: { x: Math.round(worldPt.x), y: Math.round(worldPt.y) },
      tool,
      activeCardId: selectedCardId,
    });
    if (connectFromId) {
      setPointerWorld(worldPt);
    }

    if (panStateRef.current) {
      const dx = e.clientX - panStateRef.current.startX;
      const dy = e.clientY - panStateRef.current.startY;
      applyViewport({
        ...viewportRef.current,
        x: panStateRef.current.originX + dx,
        y: panStateRef.current.originY + dy,
      });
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
        width: Math.max(160, origW + dx),
        height: Math.max(120, origH + dy),
      });
      return;
    }

    if (resizeStrokeRef.current) {
      const { strokeId, handle, startX, startY, origStroke } =
        resizeStrokeRef.current;
      const dx = (e.clientX - startX) / viewport.zoom;
      const dy = (e.clientY - startY) / viewport.zoom;
      const origBounds = getStrokeBounds(origStroke);
      let left = origBounds.x;
      let top = origBounds.y;
      let right = origBounds.x + origBounds.width;
      let bottom = origBounds.y + origBounds.height;

      if (handle === "nw" || handle === "sw") left = Math.min(right - 12, left + dx);
      if (handle === "ne" || handle === "se") right = Math.max(left + 12, right + dx);
      if (handle === "nw" || handle === "ne") top = Math.min(bottom - 12, top + dy);
      if (handle === "sw" || handle === "se") bottom = Math.max(top + 12, bottom + dy);

      updateStroke(strokeId, {
        x: left,
        y: top,
        endX: right,
        endY: bottom,
      });
      return;
    }

    if (dragStrokeRef.current) {
      const { startX, startY, origStrokes } = dragStrokeRef.current;
      const dx = (e.clientX - startX) / viewport.zoom;
      const dy = (e.clientY - startY) / viewport.zoom;
      setStrokes((prev) => {
        const next = prev.map((s) => {
          const orig = origStrokes.get(s.id);
          return orig ? translateStroke(orig, dx, dy) : s;
        });
        schedulePersist({ strokes: next });
        return next;
      });
      return;
    }

    if (tool === "eraser" && eraserLastPtRef.current) {
      const prevPt = eraserLastPtRef.current;
      eraserLastPtRef.current = worldPt;
      const radius = 10 / viewport.zoom;
      const hitIds = new Set<string>();
      for (const s of strokesRef.current) {
        if (doesEraserSegmentHitStroke(prevPt, worldPt, s, radius)) {
          hitIds.add(s.id);
        }
      }
      if (hitIds.size > 0) {
        setStrokes((prev) => {
          const next = prev.filter((s) => !hitIds.has(s.id));
          schedulePersist({ strokes: next });
          return next;
        });
      }
      return;
    }

    if (lassoPath) {
      setLassoPath((prev) => (prev ? [...prev, worldPt] : null));
      return;
    }

    if (activeStroke) {
      if (isShapeTool(activeStroke.tool)) {
        const nextStroke = { ...activeStroke, endX: worldPt.x, endY: worldPt.y };
        activeStrokeRef.current = nextStroke;
        setActiveStroke(nextStroke);
      } else {
        const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
        const nextStroke: WorkbenchStroke = {
          ...activeStroke,
          points: [...activeStroke.points, worldPt],
          pressures: activeStroke.pressures
            ? [...activeStroke.pressures, pressure]
            : undefined,
        };
        activeStrokeRef.current = nextStroke;
        setActiveStroke(nextStroke);

        if (autoAlignTimerRef.current) {
          clearTimeout(autoAlignTimerRef.current);
          autoAlignTimerRef.current = null;
        }
        const canAutoAlignTool =
          nextStroke.tool === "pen" ||
          nextStroke.tool === "fountain" ||
          nextStroke.tool === "pencil" ||
          nextStroke.tool === "brush";
        if (autoAlignShapes && canAutoAlignTool && nextStroke.points.length >= 8) {
          const targetId = nextStroke.id;
          autoAlignTimerRef.current = setTimeout(() => {
            const current = activeStrokeRef.current;
            if (!current || current.id !== targetId) return;
            const recognized = recognizeDrawnShape(current.points);
            if (!recognized) return;
            const snapped = convertStrokeToRecognizedShape(
              current,
              recognized,
              crispShapes ? 0 : 1.4,
            );
            activeStrokeRef.current = snapped;
            setActiveStroke(snapped);
            setAutoAlignNotice(
              `Snapped to ${recognized.shape} · Ctrl+Z to undo`,
            );
          }, 380);
        }
      }
    }
  };

  const handleCanvasPointerUp = () => {
    panStateRef.current = null;
    dragCardRef.current = null;
    resizeCardRef.current = null;
    dragStrokeRef.current = null;
    resizeStrokeRef.current = null;
    eraserLastPtRef.current = null;
    if (autoAlignTimerRef.current) {
      clearTimeout(autoAlignTimerRef.current);
      autoAlignTimerRef.current = null;
    }

    if (lassoPath) {
      const poly = lassoPath;
      setLassoPath(null);
      if (poly.length >= 3) {
        const matched = new Set<string>();
        for (const s of strokesRef.current) {
          if (isStrokeInLasso(s, poly)) matched.add(s.id);
        }
        setSelectedStrokeIds(matched);
        if (matched.size === 1) {
          setSelectedStrokeId(Array.from(matched)[0]);
        }
      }
      return;
    }

    if (activeStroke) {
      const finished = activeStrokeRef.current ?? activeStroke;
      activeStrokeRef.current = null;
      setActiveStroke(null);

      // Ignore accidental zero-size shape clicks
      const isTinyShape =
        isShapeTool(finished.tool) &&
        Math.hypot(
          (finished.endX ?? 0) - (finished.x ?? 0),
          (finished.endY ?? 0) - (finished.y ?? 0),
        ) < 6;

      if (!isTinyShape) {
        commitStrokes([...strokesRef.current, finished]);
      }
    }
  };

  // Non-passive wheel & Safari gesture listeners so pinch-to-zoom / Ctrl+wheel
  // zooms the workbench canvas instead of zooming the entire app.
  useEffect(() => {
    const workbenchEl = workbenchRef.current;
    if (!workbenchEl) return;

    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const insideCanvas = Boolean(
        canvasRef.current && target && canvasRef.current.contains(target),
      );

      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (!insideCanvas) return;
        if (e.deltaY === 0) return;

        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const clampedDelta = Math.max(-30, Math.min(30, delta));
        const factor = Math.exp(-clampedDelta * 0.004);
        zoomAtPoint(viewportRef.current.zoom * factor, e.clientX, e.clientY);
        return;
      }

      if (!insideCanvas) return;

      // Allow scrolling inside overflowing card textareas without panning the canvas
      const scrollableTextarea = target?.closest("textarea");
      if (
        scrollableTextarea &&
        scrollableTextarea.scrollHeight > scrollableTextarea.clientHeight &&
        Math.abs(e.deltaY) >= Math.abs(e.deltaX)
      ) {
        return;
      }

      e.preventDefault();
      const currentVp = viewportRef.current;
      applyViewport({
        ...currentVp,
        x: currentVp.x - e.deltaX,
        y: currentVp.y - e.deltaY,
      });
    };

    let lastGestureScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      lastGestureScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & {
        scale?: number;
        clientX?: number;
        clientY?: number;
      };
      if (!canvasRef.current?.contains(e.target as Node | null)) return;
      const scale =
        typeof ge.scale === "number" && ge.scale > 0 ? ge.scale : 1;
      const ratio = scale / lastGestureScale;
      lastGestureScale = scale;
      if (ratio !== 1) {
        zoomAtPoint(viewportRef.current.zoom * ratio, ge.clientX, ge.clientY);
      }
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      lastGestureScale = 1;
    };

    workbenchEl.addEventListener("wheel", onWheel, { passive: false });
    workbenchEl.addEventListener("gesturestart", onGestureStart, {
      passive: false,
    });
    workbenchEl.addEventListener("gesturechange", onGestureChange, {
      passive: false,
    });
    workbenchEl.addEventListener("gestureend", onGestureEnd, {
      passive: false,
    });

    return () => {
      workbenchEl.removeEventListener("wheel", onWheel);
      workbenchEl.removeEventListener("gesturestart", onGestureStart);
      workbenchEl.removeEventListener("gesturechange", onGestureChange);
      workbenchEl.removeEventListener("gestureend", onGestureEnd);
    };
  }, [hasActiveWorkbench, applyViewport, zoomAtPoint]);

  const openContextMenuAtClientPos = (clientX: number, clientY: number) => {
    if (isCompactViewport) return;
    const pt = screenToWorld(clientX, clientY);
    const hitCard = [...cardsRef.current]
      .reverse()
      .find(
        (c) =>
          pt.x >= c.x &&
          pt.x <= c.x + c.width &&
          pt.y >= c.y &&
          pt.y <= c.y + c.height,
      );
    if (hitCard) {
      setSelectedCardId(hitCard.id);
      setContextMenu({
        target: { kind: "card", card: hitCard },
        x: clientX,
        y: clientY,
      });
      return;
    }
    const hitStroke = findStrokeAtPoint(pt, false);
    if (hitStroke) {
      setSelectedStrokeId(hitStroke.id);
      setSelectedStrokeIds(new Set([hitStroke.id]));
      setSelectedCardId(null);
      setContextMenu({
        target: { kind: "stroke", stroke: hitStroke },
        x: clientX,
        y: clientY,
      });
      return;
    }
    setContextMenu({
      target: { kind: "canvas", worldX: pt.x, worldY: pt.y },
      x: clientX,
      y: clientY,
    });
  };

  const handleCanvasPointerDownCapture = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (e.pointerType !== "touch") return;
    if ((e.target as HTMLElement | null)?.closest("[data-workbench-ui]")) {
      return;
    }
    twoFingerTapRef.current.onPointerDown(e.pointerId, e.clientX, e.clientY);
    activeTouchPointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
    });
    if (activeTouchPointersRef.current.size === 2) {
      e.stopPropagation();
      panStateRef.current = null;
      dragCardRef.current = null;
      resizeCardRef.current = null;
      dragStrokeRef.current = null;
      resizeStrokeRef.current = null;
      setActiveStroke(null);

      const pts = Array.from(activeTouchPointersRef.current.values());
      pinchStateRef.current = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
      };
    }
  };

  const handleCanvasPointerMoveCapture = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (
      e.pointerType !== "touch" ||
      !activeTouchPointersRef.current.has(e.pointerId)
    ) {
      return;
    }
    twoFingerTapRef.current.onPointerMove(e.pointerId, e.clientX, e.clientY);
    activeTouchPointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
    });
    if (activeTouchPointersRef.current.size !== 2 || !pinchStateRef.current) {
      return;
    }
    e.stopPropagation();
    const pts = Array.from(activeTouchPointersRef.current.values());
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    const rect = canvasRef.current?.getBoundingClientRect();

    if (rect && pinchStateRef.current.dist > 0 && dist > 0) {
      const currentVp = viewportRef.current;
      const nextZoom = Math.min(
        2.5,
        Math.max(0.25, currentVp.zoom * (dist / pinchStateRef.current.dist)),
      );
      const prevMidLocalX = pinchStateRef.current.midX - rect.left;
      const prevMidLocalY = pinchStateRef.current.midY - rect.top;
      const newMidLocalX = midX - rect.left;
      const newMidLocalY = midY - rect.top;
      const worldX = (prevMidLocalX - currentVp.x) / currentVp.zoom;
      const worldY = (prevMidLocalY - currentVp.y) / currentVp.zoom;
      applyViewport({
        x: newMidLocalX - worldX * nextZoom,
        y: newMidLocalY - worldY * nextZoom,
        zoom: nextZoom,
      });
    }

    pinchStateRef.current = { dist, midX, midY };
  };

  const handleCanvasPointerEndCapture = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (e.pointerType !== "touch") return;
    activeTouchPointersRef.current.delete(e.pointerId);
    if (activeTouchPointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    const tapMidpoint = twoFingerTapRef.current.onPointerUp(e.pointerId);
    if (tapMidpoint && touchTwoFingerContextMenu && !isCompactViewport) {
      e.stopPropagation();
      openContextMenuAtClientPos(tapMidpoint.x, tapMidpoint.y);
    }
  };

  const handleCanvasPointerCancelCapture = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (e.pointerType !== "touch") return;
    activeTouchPointersRef.current.delete(e.pointerId);
    if (activeTouchPointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    twoFingerTapRef.current.onPointerCancel(e.pointerId);
  };

  // Track canvas container dimensions across window resize, sidebar toggle, and orientation changes.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const updateSize = (width: number, height: number) => {
      const prev = prevCanvasSizeRef.current;
      if (
        prev &&
        prev.width > 0 &&
        prev.height > 0 &&
        (prev.width !== width || prev.height !== height)
      ) {
        const dw = width - prev.width;
        const dh = height - prev.height;
        const nextVp = {
          ...viewportRef.current,
          x: viewportRef.current.x + dw / 2,
          y: viewportRef.current.y + dh / 2,
        };
        viewportRef.current = nextVp;
        setViewport(nextVp);
      }
      prevCanvasSizeRef.current = { width, height };
      setCanvasSize({ width, height });
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [hasActiveWorkbench]);

  const handleTidyUp = useCallback(() => {
    setCards((prev) => {
      if (prev.length === 0) return prev;
      const center = getViewportCenterWorld();
      const visibleWorldW =
        canvasSize.width > 0
          ? canvasSize.width / Math.max(0.25, viewportRef.current.zoom)
          : 1000;
      const maxColumns =
        visibleWorldW < 520
          ? 1
          : visibleWorldW < 820
            ? 2
            : visibleWorldW < 1100
              ? 3
              : 5;
      const next = tidyUpCards(prev, center, 28, {
        maxColumns,
        centerOnAnchor: true,
      });
      schedulePersist({ cards: next });
      return next;
    });
  }, [canvasSize.width, getViewportCenterWorld, schedulePersist]);

  const closePdfPreview = useCallback(() => {
    setPdfPreview((current) => {
      if (current?.revokeOnClose) {
        URL.revokeObjectURL(current.url);
      }
      return null;
    });
  }, []);

  const handleOpenCardAction = useCallback(
    async (card: WorkbenchCard) => {
      if (card.noteId) {
        onOpenNoteById(card.noteId);
        return;
      }

      let resolvedUrl = isSafeExternalUrl(card.url) ? card.url : "";
      let createdBlobUrl = false;
      if (!resolvedUrl && card.assetId) {
        const asset = await getLocalAsset(card.assetId);
        if (asset?.blob) {
          resolvedUrl = URL.createObjectURL(asset.blob);
          createdBlobUrl = true;
        }
      }

      if (!resolvedUrl) return;

      const isPdf =
        card.type === "pdf" ||
        card.mime === "application/pdf" ||
        card.fileName?.toLowerCase().endsWith(".pdf");

      if (isPdf) {
        setPdfPreview((prev) => {
          if (prev?.revokeOnClose) URL.revokeObjectURL(prev.url);
          return {
            title: card.title || card.fileName || "PDF",
            url: resolvedUrl,
            revokeOnClose: createdBlobUrl,
          };
        });
        return;
      }

      if (card.type === "file") {
        const anchor = document.createElement("a");
        anchor.href = resolvedUrl;
        anchor.download = card.fileName || card.title || "file";
        anchor.click();
        if (createdBlobUrl) {
          setTimeout(() => URL.revokeObjectURL(resolvedUrl), 1000);
        }
        return;
      }

      window.open(resolvedUrl, "_blank", "noopener,noreferrer");
      if (createdBlobUrl) {
        setTimeout(() => URL.revokeObjectURL(resolvedUrl), 10_000);
      }
    },
    [onOpenNoteById],
  );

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
  const isSideDock = dockStyle === "side-left";

  const addQuickStickyCard = () => {
    const center = getViewportCenterWorld();
    addCard({
      type: "sticky",
      x: center.x - 120,
      y: center.y - 90,
      width: 230,
      height: 190,
      title: "Quick Note",
      content: "",
      color: "amber",
      fontFamily: "virgil",
      fontSize: "md",
    });
  };

  const renderWorkbenchOptions = (closeMenu: () => void) => (
    <>
      {/* Dock Layout Style */}
      <div className="mb-2">
        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          Toolbar Style
        </div>
        <div className="grid grid-cols-2 gap-1">
          {[
            { id: "pill-bottom" as const, label: "Pill Dock" },
            { id: "side-left" as const, label: "Side Strip" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`workbench-style-${opt.id}`}
              onClick={() => {
                settingsCtx?.updateSetting("sketchDockStyle", opt.id);
                closeMenu();
              }}
              className={`rounded-xl px-2 py-1.5 text-[11px] font-medium transition-colors ${
                dockStyle === opt.id
                  ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                  : "bg-[var(--surface-subtle)] text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="my-2 border-t border-[var(--border-subtle)]" />

      {/* Quick Card Inserts */}
      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
        Add to Board
      </div>
      <button
        type="button"
        onClick={() => {
          addQuickStickyCard();
          closeMenu();
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <StickyNote className="h-3.5 w-3.5 text-amber-500" />
        <span>Quick Note</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setPendingInsertPos(null);
          setPageSearch("");
          setPageModalOpen(true);
          closeMenu();
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <FileText className="h-3.5 w-3.5 text-[var(--muted)]" />
        <span>Link Page Card</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setPendingInsertPos(null);
          setLinkUrlInput("");
          setLinkTitleInput("");
          setLinkModalOpen(true);
          closeMenu();
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <Link2 className="h-3.5 w-3.5 text-[var(--muted)]" />
        <span>Web / Video / Audio</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setPendingInsertPos(null);
          fileInputRef.current?.click();
          closeMenu();
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />
        <span>Upload Files / PDF</span>
      </button>

      <div className="my-2 border-t border-[var(--border-subtle)]" />

      {/* Canvas Options */}
      <button
        type="button"
        onClick={() =>
          settingsCtx?.updateSetting(
            "sketchAutoAlignShapes",
            !autoAlignShapes,
          )
        }
        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <span className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span>Auto-align held shapes</span>
        </span>
        {autoAlignShapes && (
          <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setCrispShapes((c) => !c)}
        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <span>Crisp geometric lines</span>
        {crispShapes && (
          <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setShowGrid((g) => !g)}
        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <span className="flex items-center gap-2">
          <Grid3x3 className="h-3.5 w-3.5 text-[var(--muted)]" />
          <span>Show background grid</span>
        </span>
        {showGrid && (
          <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
        )}
      </button>

      {cards.length > 1 && (
        <button
          type="button"
          onClick={() => {
            handleTidyUp();
            closeMenu();
          }}
          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
        >
          <LayoutGrid className="h-3.5 w-3.5 text-[var(--muted)]" />
          <span>Tidy up cards</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          fitToScreen();
          closeMenu();
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <Minimize2 className="h-3.5 w-3.5 text-[var(--muted)]" />
        <span>Fit to screen</span>
      </button>

      <button
        type="button"
        onClick={() => {
          applyViewport({ x: 0, y: 0, zoom: 1 });
          closeMenu();
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <RotateCcw className="h-3.5 w-3.5 text-[var(--muted)]" />
        <span>Reset zoom &amp; view</span>
      </button>

      {canCommentDoc && (
        <button
          type="button"
          data-testid="workbench-pin-comment-btn"
          onClick={() => {
            collab?.setRequestCanvasPinMode(!collab.requestCanvasPinMode);
            closeMenu();
          }}
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
        >
          <span className="flex items-center gap-2">
            <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Pin comment on board</span>
          </span>
          {collab?.requestCanvasPinMode && (
            <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
          )}
        </button>
      )}

      <div className="my-2 border-t border-[var(--border-subtle)]" />

      <div className="px-1 py-0.5">
        <SubpagesMenuButton
          parentId={activeWorkbench.id}
          notes={notes}
          onOpenNoteById={(id) => {
            closeMenu();
            onOpenNoteById(id);
          }}
          onCreateSubpage={onCreateSubpage}
        />
      </div>

      <button
        type="button"
        onClick={() => {
          closeMenu();
          void onCreateWorkbench(`Board ${workbenches.length + 1}`);
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
      >
        <Plus className="h-3.5 w-3.5 text-[var(--muted)]" />
        <span>New workbench board</span>
      </button>

      {canEditDoc && strokes.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setSelectedStrokeId(null);
            setSelectedStrokeIds(new Set());
            commitStrokes([]);
            closeMenu();
          }}
          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-red-500 hover:bg-red-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Clear all sketches</span>
        </button>
      )}

      {canEditDoc && (
        <button
          type="button"
          onClick={() => {
            closeMenu();
            void onDeleteWorkbench(activeWorkbench.id);
          }}
          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-red-500 hover:bg-red-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Move board to Trash</span>
        </button>
      )}
    </>
  );

  return (
    <div
      ref={workbenchRef}
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("input, textarea, select")) return;
        e.preventDefault();
        openContextMenuAtClientPos(e.clientX, e.clientY);
      }}
      className="relative flex h-full flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]"
    >
      {/* Reused Shared Sketch Topbar */}
      <SketchPageTopbar
        title={boardTitle}
        onChangeTitle={(next) => {
          boardTitleRef.current = next;
          userEditedTitleRef.current = true;
          dirtyTitleRef.current = true;
          setBoardTitle(next);
          schedulePersist({ title: next });
        }}
        onFocusTitle={() => {
          titleFocusedRef.current = true;
        }}
        onBlurTitle={() => {
          titleFocusedRef.current = false;
        }}
        titlePlaceholder="Name this board..."
        titleAriaLabel="Workbench title"
        disabled={!canEditDoc}
        icon={<LayoutGrid className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
        onGoHome={onGoHome}
        leftSlot={
          workbenches.length > 1 ? (
            <select
              value={activeWorkbench.id}
              onChange={(e) => onSelectWorkbench(e.target.value)}
              aria-label="Select workbench"
              className="max-w-[110px] shrink-0 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--foreground)] focus:outline-none sm:max-w-[150px]"
            >
              {workbenches.map((wb) => (
                <option key={wb.id} value={wb.id}>
                  {wb.title}
                </option>
              ))}
            </select>
          ) : undefined
        }
        showCollabBar={Boolean(collab?.noteId)}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndoStroke}
        onRedo={handleRedoStroke}
        undoTestId="workbench-topbar-undo-btn"
        redoTestId="workbench-topbar-redo-btn"
        moreTestId="workbench-topbar-more-btn"
        moreAriaLabel="Workbench options"
        renderMoreMenu={renderWorkbenchOptions}
      />

      {/* Hidden File Upload Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFilesDropOrUpload(
              e.target.files,
              pendingInsertPos ?? undefined,
            );
          }
          setPendingInsertPos(null);
          e.target.value = "";
        }}
      />

      {/* Infinite Grid Canvas */}
      <div
        ref={canvasRef}
        onPointerDownCapture={handleCanvasPointerDownCapture}
        onPointerMoveCapture={handleCanvasPointerMoveCapture}
        onPointerUpCapture={handleCanvasPointerEndCapture}
        onPointerCancelCapture={handleCanvasPointerCancelCapture}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onDoubleClick={(e) => {
          const pt = screenToWorld(e.clientX, e.clientY);
          const hitText = findStrokeAtPoint(pt, true);
          if (hitText) {
            beginEditTextStroke(hitText);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openContextMenuAtClientPos(e.clientX, e.clientY);
        }}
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
              const isAudio = classified.videoInfo?.provider === "audio";
              const cardType: WorkbenchCardType = isAudio
                ? "audio"
                : classified.category === "video"
                  ? "video"
                  : classified.category === "image"
                    ? "image"
                    : "link";

              addCard({
                type: cardType,
                x: worldPt.x,
                y: worldPt.y,
                width: isAudio ? 320 : cardType === "video" ? 320 : 280,
                height: isAudio ? 156 : cardType === "video" ? 220 : 190,
                title: deriveMediaTitle(
                  classified.url,
                  undefined,
                  isAudio ? "audio" : classified.category,
                ),
                url: classified.url,
              });
            }
          }
        }}
        style={{
          backgroundImage: showGrid
            ? `linear-gradient(to right, color-mix(in srgb, var(--border) 45%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--border) 45%, transparent) 1px, transparent 1px)`
            : undefined,
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          cursor:
            tool === "pan" || spacePressed
              ? "grab"
              : tool === "text"
                ? "text"
                : tool !== "select" && tool !== "connect"
                  ? "crosshair"
                  : "default",
        }}
        className={`relative min-h-0 min-w-0 flex-1 touch-none overflow-hidden select-none ${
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
          {/* SVG Layer: Edges & Excalidraw Sketches */}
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

            {/* Native Excalidraw-style Rough.js & Perfect-Freehand Sketch Layer */}
            <SketchLayer
              strokes={strokes}
              activeStroke={activeStroke}
              selectedStrokeId={selectedStrokeId}
              selectedStrokeIds={selectedStrokeIds}
              lassoPath={lassoPath}
              tool={tool}
              editingStrokeId={editingText?.id ?? null}
              onSelectStroke={(id) => {
                setSelectedStrokeId(id);
                setSelectedStrokeIds(id ? new Set([id]) : new Set());
                setSelectedCardId(null);
              }}
              onEraseStroke={removeStroke}
              onDoubleClickStroke={beginEditTextStroke}
              onStartDragStroke={(e, stroke) => {
                const origMap = new Map<string, WorkbenchStroke>();
                if (
                  selectedStrokeIds.has(stroke.id) &&
                  selectedStrokeIds.size > 0
                ) {
                  for (const s of strokesRef.current) {
                    if (selectedStrokeIds.has(s.id)) origMap.set(s.id, s);
                  }
                } else {
                  setSelectedStrokeId(stroke.id);
                  setSelectedStrokeIds(new Set([stroke.id]));
                  origMap.set(stroke.id, stroke);
                }
                dragStrokeRef.current = {
                  strokeId: stroke.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origStrokes: origMap,
                };
              }}
              onStartResizeStroke={(e, stroke, handle) => {
                resizeStrokeRef.current = {
                  strokeId: stroke.id,
                  handle,
                  startX: e.clientX,
                  startY: e.clientY,
                  origStroke: stroke,
                };
              }}
              onStrokeContextMenu={(e, stroke) => {
                if (isCompactViewport) return;
                setContextMenu({
                  target: { kind: "stroke", stroke },
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
            />
          </svg>

          {/* Inline Text Tool Input */}
          {editingText && (
            <textarea
              autoFocus
              value={editingText.value}
              onChange={(e) =>
                setEditingText((prev) =>
                  prev ? { ...prev, value: e.target.value } : null,
                )
              }
              onBlur={commitTextStroke}
              onKeyDown={(e) => {
                if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
                  e.preventDefault();
                  commitTextStroke();
                }
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="Type here..."
              style={{
                left: editingText.x,
                top: editingText.y,
                color: editingText.color ?? strokeColor,
                fontSize: editingText.fontSize ?? fontSize,
              }}
              className={`absolute z-40 min-h-[36px] min-w-[160px] resize border border-dashed border-[var(--accent)] bg-transparent p-1 focus:outline-none ${getSketchFontClass(
                sketchFont,
              )}`}
            />
          )}

          {/* Cards Layer */}
          {cards.map((card) => {
            const isConnectSource = connectFromId === card.id;
            const isSelected = selectedCardId === card.id;

            const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
              if (tool === "connect") {
                e.stopPropagation();
                if (!connectFromId) {
                  setConnectFromId(card.id);
                } else {
                  addEdge(connectFromId, card.id);
                  setConnectFromId(null);
                }
                return;
              }
              e.stopPropagation();
              setSelectedCardId(card.id);
              setSelectedStrokeId(null);
            };

            const handleCardPointerDown = (
              e: React.PointerEvent<HTMLDivElement>,
            ) => {
              if (e.button === 2 || tool !== "select") return;
              e.stopPropagation();
              setSelectedCardId(card.id);
              setSelectedStrokeId(null);
              bringCardToFront(card.id);
              dragCardRef.current = {
                cardId: card.id,
                startX: e.clientX,
                startY: e.clientY,
                origX: card.x,
                origY: card.y,
              };
            };

            const handleCardContextMenu = (
              e: React.MouseEvent<HTMLDivElement>,
            ) => {
              e.preventDefault();
              e.stopPropagation();
              if (isCompactViewport) return;
              setSelectedCardId(card.id);
              setContextMenu({
                target: { kind: "card", card },
                x: e.clientX,
                y: e.clientY,
              });
            };

            // 1. File Manager Tile (PDF & All Generic/Code/Doc/Archive Files)
            if (card.type === "file" || card.type === "pdf") {
              return (
                <FileManagerTile
                  key={card.id}
                  card={card}
                  isSelected={isSelected}
                  isConnectSource={isConnectSource}
                  onPointerDown={handleCardPointerDown}
                  onClick={handleCardClick}
                  onContextMenu={handleCardContextMenu}
                  onPreviewPdf={(title, url) => setPdfPreview({ title, url })}
                />
              );
            }

            // 2. Excalidraw-Style Sticky Note
            if (card.type === "sticky") {
              return (
                <ExcalidrawStickyCard
                  key={card.id}
                  card={card}
                  isSelected={isSelected}
                  isConnectSource={isConnectSource}
                  onPointerDown={handleCardPointerDown}
                  onClick={handleCardClick}
                  onContextMenu={handleCardContextMenu}
                  onUpdateCard={updateCard}
                  onRemoveCard={removeCard}
                  onFocusBody={(id) => {
                    editingCardIdRef.current = id;
                  }}
                  onBlurBody={(id) => {
                    if (editingCardIdRef.current === id) {
                      editingCardIdRef.current = null;
                    }
                  }}
                  onStartConnect={(id) => {
                    setTool("connect");
                    setConnectFromId(id);
                  }}
                  onCommentCard={
                    canCommentDoc
                      ? (targetCard) =>
                          collab?.openThreadComposer("CANVAS_CARD", {
                            cardId: targetCard.id,
                            cardTitle: targetCard.title || "Sticky Note",
                            worldX: Math.round(
                              targetCard.x + targetCard.width / 2,
                            ),
                            worldY: Math.round(targetCard.y),
                            surface: "workbench",
                          })
                      : undefined
                  }
                  onResizePointerDown={(e) => {
                    e.stopPropagation();
                    resizeCardRef.current = {
                      cardId: card.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origW: card.width,
                      origH: card.height,
                    };
                  }}
                />
              );
            }

            // 3. Standard Cards (Note/Page, Image, Video, Audio, Link)
            const tint = card.color ? CARD_TINTS[card.color] : null;
            return (
              <div
                key={card.id}
                style={{
                  left: card.x,
                  top: card.y,
                  width: card.width,
                  height: card.height,
                  zIndex: card.zIndex ?? 1,
                  backgroundColor: tint?.bg ?? "var(--surface)",
                  borderColor: isConnectSource
                    ? "var(--accent)"
                    : isSelected
                      ? "var(--accent)"
                      : tint?.border ?? "var(--border)",
                }}
                onPointerDown={handleCardPointerDown}
                onClick={handleCardClick}
                onContextMenu={handleCardContextMenu}
                className={`group absolute flex cursor-grab flex-col rounded-2xl border p-3 shadow-md transition-shadow hover:shadow-lg active:cursor-grabbing ${
                  isConnectSource ? "ring-2 ring-[var(--accent)]" : ""
                }`}
              >
                {/* Card Header */}
                <div className="mb-2 flex items-center justify-between gap-2">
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
                    {canCommentDoc && (
                      <button
                        type="button"
                        title="Comment on card"
                        onClick={(e) => {
                          e.stopPropagation();
                          collab?.openThreadComposer("CANVAS_CARD", {
                            cardId: card.id,
                            cardTitle: card.title || "Card",
                            worldX: Math.round(card.x + card.width / 2),
                            worldY: Math.round(card.y),
                            surface: "workbench",
                          });
                        }}
                        className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--accent)]"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                      </button>
                    )}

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
                  linkedNote={
                    card.noteId
                      ? notes.find((n) => n.id === card.noteId)
                      : undefined
                  }
                  onUpdateCard={updateCard}
                  onOpenNoteById={onOpenNoteById}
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
          <div
            className={`pointer-events-none absolute inset-0 flex items-center justify-center p-4 sm:p-6 ${
              !isSideDock ? "pb-24" : ""
            }`}
          >
            <div className="max-w-md rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/75 px-5 py-4 text-center backdrop-blur-sm sm:px-6 sm:py-5">
              <p className="text-xs font-medium text-[var(--foreground)] sm:text-sm">
                Drop files, PDFs, audio, videos, images, or links anywhere
              </p>
              <p className="mt-1 text-[11px] text-[var(--muted)] sm:text-xs">
                Use + in the dock or right-click anywhere to add items, sketch, or connect cards.
              </p>
            </div>
          </div>
        )}

        {/* Auto-Align Feedback Toast */}
        {autoAlignNotice && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1 text-xs font-medium text-[var(--foreground)] shadow-lg backdrop-blur-md">
            {autoAlignNotice}
          </div>
        )}

        {/* Connect Mode Banner */}
        {tool === "connect" && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[11px] font-medium shadow-md sm:px-3.5 sm:text-xs">
            {connectFromId
              ? "Click a target card to connect"
              : "Click a source card to start connecting"}
          </div>
        )}

        {/* Easy 1-Tap Card Insert Strip (eliminates need for context menu on touch/desktop) */}
        {canEditDoc && (
          <div
            data-workbench-ui="true"
            data-testid="workbench-quick-insert-bar"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute left-3 top-3 z-30 flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)]/92 p-1 text-xs shadow-md backdrop-blur-md"
          >
            <button
              type="button"
              onClick={addQuickStickyCard}
              title="Add Quick Note"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <StickyNote className="h-3.5 w-3.5 text-amber-500" />
              <span>+ Quick Note</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingInsertPos(null);
                setPageSearch("");
                setPageModalOpen(true);
              }}
              title="Link Page Card"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <FileText className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>+ Page</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingInsertPos(null);
                setLinkUrlInput("");
                setLinkTitleInput("");
                setLinkModalOpen(true);
              }}
              title="Add Link / Video / Audio"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <Link2 className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>+ Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingInsertPos(null);
                fileInputRef.current?.click();
              }}
              title="Upload Files / PDF"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--hover)]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>+ File</span>
            </button>
          </div>
        )}

        {/* Desktop Zoom Controls (hidden on mobile/tablet; pinch-zoom used natively) */}
        <div
          data-workbench-ui="true"
          data-testid="workbench-desktop-zoom-hud"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute right-3 top-3 z-20 hidden items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-1 text-xs shadow-lg backdrop-blur-md lg:flex"
        >
          <button
            type="button"
            title="Zoom out"
            onClick={() => zoomAtPoint(viewport.zoom - 0.15)}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Reset zoom to 100% (Ctrl+0)"
            onClick={() => applyViewport({ x: 0, y: 0, zoom: 1 })}
            className="min-w-[42px] rounded-lg px-1 py-1 text-center text-[11px] font-medium tabular-nums hover:bg-[var(--hover)]"
          >
            {Math.round(viewport.zoom * 100)}%
          </button>

          <button
            type="button"
            title="Zoom in"
            onClick={() => zoomAtPoint(viewport.zoom + 0.15)}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-[var(--border)]" />

          <button
            type="button"
            title="Fit to screen (Shift+1)"
            onClick={fitToScreen}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={showGrid ? "Hide grid" : "Show grid"}
            onClick={() => setShowGrid((g) => !g)}
            className={`rounded-lg p-1.5 transition-colors ${
              showGrid
                ? "text-[var(--foreground)] hover:bg-[var(--hover)]"
                : "text-[var(--muted)]/50 hover:bg-[var(--hover)]"
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Reset view"
            onClick={() => applyViewport({ x: 0, y: 0, zoom: 1 })}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <RemoteCursorsOverlay
          viewport={viewport}
          surface="workbench"
          canvasRef={canvasRef}
        />
      </div>

      {/* Reused Adaptive Sketch Toolbar */}
      <SketchbookToolbar
        tool={tool === "connect" ? "select" : tool}
        onSelectTool={(t) => {
          setTool(t);
          setConnectFromId(null);
          if (t !== "select" && t !== "lasso") {
            setSelectedStrokeId(null);
            setSelectedStrokeIds(new Set());
          }
        }}
        strokeColor={strokeColor}
        onSelectColor={setStrokeColor}
        strokeWidth={strokeWidth}
        onSelectWidth={setStrokeWidth}
        brushOpacity={brushOpacity}
        onSelectOpacity={setBrushOpacity}
        pencilTexture={pencilTexture}
        onSelectPencilTexture={setPencilTexture}
        fillStyle={fillStyle}
        onSelectFillStyle={setFillStyle}
        fillColor={fillColor}
        onSelectFillColor={setFillColor}
        strokeStyle={strokeStyle}
        onSelectStrokeStyle={setStrokeStyle}
        crispShapes={crispShapes}
        onToggleCrispShapes={() => setCrispShapes((c) => !c)}
        fontFamily={sketchFont}
        onSelectFontFamily={setSketchFont}
        fontSize={fontSize}
        onSelectFontSize={setFontSize}
        dockStyle={dockStyle}
        connectTool={{
          active: tool === "connect",
          onSelect: () => {
            setTool("connect");
            setConnectFromId(null);
          },
        }}
        workbenchInsertItems={{
          onAddSticky: addQuickStickyCard,
          onAddPage: () => {
            setPendingInsertPos(null);
            setPageSearch("");
            setPageModalOpen(true);
          },
          onAddLink: () => {
            setPendingInsertPos(null);
            setLinkUrlInput("");
            setLinkTitleInput("");
            setLinkModalOpen(true);
          },
          onUploadFiles: () => {
            setPendingInsertPos(null);
            fileInputRef.current?.click();
          },
        }}
        compactOptionsMenu={renderWorkbenchOptions}
        isDark={isDark}
      />

      {/* Workbench Right-Click Context Menu */}
      {!isCompactViewport && contextMenu && (
        <WorkbenchContextMenu
          target={contextMenu.target}
          x={contextMenu.x}
          y={contextMenu.y}
          hasStrokes={strokes.length > 0}
          hasCards={cards.length > 0}
          hasClipboard={Boolean(clipboardItem)}
          showGrid={showGrid}
          onClose={() => setContextMenu(null)}
          onAddStickyAt={(x, y) => {
            addCard({
              type: "sticky",
              x,
              y,
              width: 230,
              height: 190,
              title: "Quick Note",
              content: "",
              color: "amber",
              fontFamily: "virgil",
              fontSize: "md",
            });
          }}
          onAddTextAt={(x, y) => {
            setTool("text");
            setEditingText({ x, y, value: "" });
          }}
          onOpenPageModal={(pos) => {
            setPendingInsertPos(pos);
            setPageSearch("");
            setPageModalOpen(true);
          }}
          onOpenLinkModal={(pos) => {
            setPendingInsertPos(pos);
            setLinkUrlInput("");
            setLinkTitleInput("");
            setLinkModalOpen(true);
          }}
          onTriggerUpload={(pos) => {
            setPendingInsertPos(pos);
            fileInputRef.current?.click();
          }}
          onPasteAt={pasteAt}
          onTidyUpCards={handleTidyUp}
          onFitToScreen={fitToScreen}
          onResetView={() => applyViewport({ x: 0, y: 0, zoom: 1 })}
          onToggleGrid={() => setShowGrid((g) => !g)}
          onClearSketches={() => {
            setSelectedStrokeId(null);
            setSelectedStrokeIds(new Set());
            commitStrokes([]);
          }}
          onOpenCard={(card) => void handleOpenCardAction(card)}
          onRenameCard={(card) =>
            setRenamingCard({ id: card.id, title: card.title })
          }
          onCopyCard={(card) => setClipboardItem({ kind: "card", card })}
          onDuplicateCard={(card) => {
            addCard({
              ...card,
              x: card.x + 32,
              y: card.y + 32,
              title: `${card.title} (Copy)`,
            });
          }}
          onChangeCardColor={(cardId, color) => updateCard(cardId, { color })}
          onChangeCardFont={(cardId, fontFamily) =>
            updateCard(cardId, { fontFamily })
          }
          onStartConnectCard={(cardId) => {
            setTool("connect");
            setConnectFromId(cardId);
          }}
          onBringToFront={bringCardToFront}
          onSendToBack={sendCardToBack}
          onDeleteCard={removeCard}
          onCopyStroke={(stroke) =>
            setClipboardItem({ kind: "stroke", stroke })
          }
          onDuplicateStroke={(stroke) => duplicateStroke(stroke)}
          onUpdateStroke={updateStroke}
          onBringStrokeToFront={bringStrokeToFront}
          onSendStrokeToBack={sendStrokeToBack}
          onDeleteStroke={removeStroke}
        />
      )}

      {/* Rename Card Modal */}
      {renamingCard &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setRenamingCard(null);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (renamingCard.title.trim()) {
                  updateCard(renamingCard.id, {
                    title: renamingCard.title.trim(),
                  });
                }
                setRenamingCard(null);
              }}
              className="w-full max-w-sm space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--foreground)] shadow-2xl"
            >
              <h3 className="text-sm font-semibold">Rename Item</h3>
              <input
                type="text"
                autoFocus
                value={renamingCard.title}
                onChange={(e) =>
                  setRenamingCard({ ...renamingCard, title: e.target.value })
                }
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenamingCard(null)}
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
            </form>
          </div>,
          document.body,
        )}

      {/* Add Web Clipping / Video / Audio URL Modal */}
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
                const pt =
                  pendingInsertPos ?? getViewportCenterWorld();
                const isAudio = classified.videoInfo?.provider === "audio";
                const cardType: WorkbenchCardType = isAudio
                  ? "audio"
                  : classified.category === "video"
                    ? "video"
                    : classified.category === "image"
                      ? "image"
                      : "link";

                addCard({
                  type: cardType,
                  x: pendingInsertPos ? pt.x : pt.x - 150,
                  y: pendingInsertPos ? pt.y : pt.y - 110,
                  width: isAudio ? 320 : cardType === "video" ? 320 : 280,
                  height: isAudio ? 156 : cardType === "video" ? 230 : 200,
                  title: deriveMediaTitle(
                    classified.url,
                    linkTitleInput,
                    isAudio ? "audio" : classified.category,
                  ),
                  url: classified.url,
                });
                setPendingInsertPos(null);
                setLinkModalOpen(false);
              }}
              className="w-full max-w-md space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  Add Web Clipping / Video / Audio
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
                placeholder="Title (optional — shown instead of link)"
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
                        const pt =
                          pendingInsertPos ?? getViewportCenterWorld();
                        addCard({
                          type: "note",
                          x: pendingInsertPos ? pt.x : pt.x - 130,
                          y: pendingInsertPos ? pt.y : pt.y - 90,
                          width: 260,
                          height: 180,
                          title: page.title?.trim() || "Untitled Page",
                          content: "",
                          noteId: page.id,
                          color: "sky",
                        });
                        setPendingInsertPos(null);
                        setPageModalOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs hover:bg-[var(--hover)]"
                    >
                      {isSketchbookNote(page) ? (
                        <SketchPageIcon size={16} className="shrink-0 text-[var(--accent)]" />
                      ) : (
                        <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                      )}
                      <span className="truncate font-medium">
                        {page.title?.trim() ||
                          (isSketchbookNote(page)
                            ? "Untitled Sketch Page"
                            : "Untitled Page")}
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
              if (e.target === e.currentTarget) closePdfPreview();
            }}
          >
            <div className="flex h-[85dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
                <span className="truncate text-sm font-semibold">
                  {pdfPreview.title}
                </span>
                <button
                  type="button"
                  onClick={closePdfPreview}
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

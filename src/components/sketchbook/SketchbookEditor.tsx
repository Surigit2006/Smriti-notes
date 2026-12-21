"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import {
  Check,
  ChevronRight,
  Download,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  MessageSquarePlus,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import "@excalidraw/excalidraw/index.css";
import { useOptionalCollab } from "@/components/collab/CollabContext";
import { RemoteCursorsOverlay } from "@/components/collab/RemoteCursorsOverlay";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import {
  applySketchbookDataToYDoc,
  extractSketchbookDataFromYDoc,
  getDocMetaMap,
  getSketchCardsMap,
  getSketchStrokesMap,
  getYjsChangedKeys,
  mergeCardsPreservingDirty,
  patchDocMetaInYDoc,
  readDocMetaFromYDoc,
} from "@/lib/collab/crdtSchema";

import type {
  LocalFolder,
  LocalNote,
  ScrapbookClipVariant,
  SketchbookData,
  SketchbookPaperTemplate,
  SketchPencilTexture,
  WorkbenchCard,
  WorkbenchFontFamily,
  WorkbenchStroke,
} from "@/database/dexie";
import { saveLocalAsset, useLocalAssetUrl } from "@/database/assets";
import { updateLocalNoteFromRemoteCollab } from "@/database/notes";
import {
  DEFAULT_SHEET_WIDTH,
  isSketchbookNote,
  isWorkbenchSketchbook,
  parseSketchbookData,
  serializeSketchbookData,
} from "@/lib/sketchbookHelpers";
import { TwoFingerTapTracker } from "@/lib/touchGestures";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import type { SketchDockStyle } from "@/settings/types";
import {
  deriveTitleFromSketchbook,
  isUntitledPlaceholder,
} from "@/lib/noteNaming";
import {
  doesEraserSegmentHitStroke,
  getCombinedBounds,
  getStrokeBounds,
  isStrokeInLasso,
  translateStroke,
  type Point,
} from "@/components/drawing/lassoUtils";
import {
  convertStrokeToRecognizedShape,
  recognizeDrawnShape,
} from "@/components/drawing/shapeRecognition";
import {
  buildMergedExcalidrawScene,
  convertExcalidrawElementsToStrokes,
} from "@/components/drawing/sketchConversion";
import {
  SketchLayer,
  type ResizeHandle,
} from "@/components/drawing/SketchLayer";
import {
  SketchbookContextMenu,
  type SketchbookContextMenuTarget,
} from "./SketchbookContextMenu";
import { useIsMobile } from "@/hooks/useIsMobile";
import { SketchPageTopbar } from "./SketchPageTopbar";
import {
  getSketchFontClass,
  isFreehandInkTool,
  isShapeTool,
  QUICK_INK_COLORS,
  SketchbookToolbar,
  type SketchbookTool,
} from "./SketchbookToolbar";

const ExcalidrawBoard = dynamic(
  () => import("@excalidraw/excalidraw").then((mod) => mod.Excalidraw),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[var(--background)] text-[var(--muted)]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[var(--accent)]" />
        <span className="text-xs">Loading Excalidraw Studio...</span>
      </div>
    ),
  },
);

interface SketchbookEditorProps {
  note: LocalNote;
  notes?: LocalNote[];
  folders?: LocalFolder[];
  onNoteChange: (
    noteId: string,
    changes: Partial<Omit<LocalNote, "id" | "createdAt">>,
  ) => void | Promise<void>;
  onOpenNoteById?: (noteId: string) => void;
  onGoHome?: () => void;
}

const TEMPLATES: Array<{ id: SketchbookPaperTemplate; label: string }> = [
  { id: "grid", label: "Grid" },
  { id: "dotted", label: "Dotted" },
  { id: "ruled", label: "Ruled" },
  { id: "blank", label: "Blank" },
];

type PaperTint = NonNullable<SketchbookData["paperTint"]>;

const PAPER_TINTS: Array<{ id: PaperTint; label: string; bg: string }> = [
  { id: "default", label: "Auto", bg: "var(--surface)" },
  { id: "ivory", label: "Ivory", bg: "#fcf7ec" },
  { id: "blueprint", label: "Blueprint", bg: "#eef5ff" },
  { id: "obsidian", label: "Slate", bg: "#141821" },
];

function getCanvasFormatBackground(
  template: SketchbookPaperTemplate,
  viewport: { x: number; y: number; zoom: number },
  paperTint: PaperTint = "default",
  isDark = false,
): React.CSSProperties {
  const z = Math.max(0.25, viewport.zoom);
  const bg =
    paperTint === "ivory"
      ? isDark
        ? "#1f1c16"
        : "#fcf7ec"
      : paperTint === "blueprint"
        ? isDark
          ? "#0e1a2e"
          : "#eef5ff"
        : paperTint === "obsidian"
          ? "#141821"
          : "var(--surface)";

  switch (template) {
    case "grid": {
      const size = 28 * z;
      return {
        backgroundColor: bg,
        backgroundImage:
          "linear-gradient(to right, color-mix(in srgb, var(--border) 60%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--border) 60%, transparent) 1px, transparent 1px)",
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${viewport.x}px ${viewport.y}px`,
      };
    }
    case "dotted": {
      const size = 24 * z;
      const dotRadius = Math.max(0.9, 1.25 * z);
      return {
        backgroundColor: bg,
        backgroundImage: `radial-gradient(circle, color-mix(in srgb, var(--muted) 48%, transparent) ${dotRadius}px, transparent ${dotRadius}px)`,
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${viewport.x + size / 2}px ${viewport.y + size / 2}px`,
      };
    }
    case "ruled": {
      const lineGap = 32 * z;
      const lineStart = Math.max(1, lineGap - 1);
      return {
        backgroundColor: bg,
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineStart}px, color-mix(in srgb, var(--border) 68%, transparent) ${lineStart}px, color-mix(in srgb, var(--border) 68%, transparent) ${lineGap}px)`,
        backgroundSize: `100% ${lineGap}px`,
        backgroundPosition: `0px ${viewport.y}px`,
      };
    }
    case "blank":
    default:
      return {
        backgroundColor: bg,
      };
  }
}

function CanvasInteractiveCard({
  card,
  isSelected,
  canEdit,
  isDark,
  onSelect,
  onStartDrag,
  onStartResize,
  onUpdateCard,
  onDelete,
  onContextMenu,
  onFocusNote,
  onBlurNote,
}: {
  card: WorkbenchCard;
  isSelected: boolean;
  canEdit: boolean;
  isDark: boolean;
  onSelect: () => void;
  onStartDrag: (e: React.PointerEvent<HTMLDivElement>) => void;
  onStartResize: (
    e: React.PointerEvent<HTMLButtonElement>,
    handle: ResizeHandle,
  ) => void;
  onUpdateCard: (patch: Partial<WorkbenchCard>) => void;
  onDelete: () => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => void;
  onFocusNote?: () => void;
  onBlurNote?: () => void;
}) {
  const { url } = useLocalAssetUrl(card.assetId || null);
  if (card.type === "image" && !url) return null;

  const isClippedNote = card.type === "note";
  const variant = card.clipVariant ?? "clipped-note";

  const noteBgStyle: React.CSSProperties = isClippedNote
    ? {
        backgroundColor:
          card.clipPaperTone ||
          (variant === "clipped-note"
            ? isDark
              ? "#1f3024"
              : "#e3efd8"
            : variant === "torn-paper"
              ? isDark
                ? "#2c241b"
                : "#f4ead4"
              : isDark
                ? "#2c291d"
                : "#fef9db"),
      }
    : {};

  const handles: Array<{
    id: ResizeHandle;
    posClass: string;
    cursor: string;
  }> = [
    { id: "nw", posClass: "-left-1.5 -top-1.5", cursor: "nwse-resize" },
    { id: "ne", posClass: "-right-1.5 -top-1.5", cursor: "nesw-resize" },
    { id: "se", posClass: "-bottom-1.5 -right-1.5", cursor: "nwse-resize" },
    { id: "sw", posClass: "-bottom-1.5 -left-1.5", cursor: "nesw-resize" },
  ];

  const cycleFont = () => {
    const order: WorkbenchFontFamily[] = [
      "virgil",
      "sans",
      "serif",
      "script",
      "mono",
    ];
    const current = card.fontFamily ?? "virgil";
    const next = order[(order.indexOf(current) + 1) % order.length];
    onUpdateCard({ fontFamily: next });
  };

  return (
    <div
      data-testid={`sketch-card-${card.id}`}
      style={{
        left: card.x,
        top: card.y,
        width: card.width,
        height: card.height,
        ...noteBgStyle,
      }}
      onPointerDown={(e) => {
        if (e.button === 2) return;
        e.stopPropagation();
        onSelect();
        if (canEdit) {
          onStartDrag(e);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect();
        onContextMenu(e);
      }}
      className={`group absolute flex flex-col transition-shadow select-none ${
        canEdit ? "pointer-events-auto cursor-move" : "pointer-events-none"
      } ${
        card.type === "image"
          ? "overflow-visible rounded-xl border border-[var(--border)] bg-[var(--background)] shadow-md"
          : variant === "torn-paper"
            ? "rounded-sm border border-amber-900/20 shadow-md"
            : "rounded-xl border border-black/15 shadow-md"
      } ${
        isSelected
          ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--background)]"
          : ""
      }`}
    >
      {/* Realistic Top Fastener SVG for Scrapbook Clippings (like Image 1) */}
      {isClippedNote && variant === "clipped-note" && (
        <svg
          viewBox="0 0 40 28"
          className="pointer-events-none absolute -top-5 left-1/2 h-7 w-10 -translate-x-1/2 drop-shadow-xs"
          aria-hidden="true"
        >
          <path
            d="M15 9C15 4 25 4 25 9"
            fill="none"
            stroke="#64748b"
            strokeWidth="2.2"
          />
          <path
            d="M12 12L28 12L31 24L9 24Z"
            fill="#1e293b"
            stroke="#0f172a"
            strokeWidth="1.2"
          />
          <rect x="13" y="21" width="14" height="2" rx="1" fill="#475569" />
        </svg>
      )}
      {isClippedNote && variant === "taped-note" && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 left-1/2 h-5 w-16 -translate-x-1/2 -rotate-2 rounded-xs border border-amber-200/40 bg-amber-100/75 shadow-2xs backdrop-blur-xs"
        />
      )}

      {card.type === "image" && url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={card.title || "Sketch page image"}
          draggable={false}
          className="h-full w-full rounded-xl object-contain select-none"
        />
      ) : (
        <div className="flex h-full flex-col p-3 pt-4">
          <div className="mb-1 flex items-center justify-between gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              data-sketchbook-ui="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={cycleFont}
              title="Switch note font style"
              className="rounded-md bg-black/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--foreground)] hover:bg-black/20"
            >
              {card.fontFamily ?? "virgil"}
            </button>
          </div>
          <textarea
            data-sketchbook-ui="true"
            value={card.content ?? ""}
            disabled={!canEdit}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            onFocus={() => onFocusNote?.()}
            onBlur={() => onBlurNote?.()}
            onChange={(e) => onUpdateCard({ content: e.target.value })}
            placeholder="Write a clipped note..."
            className={`min-h-0 flex-1 resize-none bg-transparent text-sm leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted)]/70 focus:outline-none ${getSketchFontClass(
              card.fontFamily,
            )}`}
          />
        </div>
      )}

      {canEdit && (
        <button
          type="button"
          data-sketchbook-ui="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onDelete}
          title={card.type === "note" ? "Remove clipping" : "Remove image"}
          aria-label={card.type === "note" ? "Remove clipping" : "Remove image"}
          className="pointer-events-auto absolute right-1.5 top-1.5 rounded-lg bg-[var(--surface)]/90 p-1 text-red-500 opacity-0 shadow-sm backdrop-blur-xs transition-opacity group-hover:opacity-100 hover:bg-red-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}

      {/* 4-Corner Interactive Resize Handles for Images & Clipping Notes */}
      {canEdit &&
        isSelected &&
        handles.map((h) => (
          <button
            key={h.id}
            type="button"
            data-sketchbook-ui="true"
            data-testid={`sketch-card-resize-${h.id}`}
            aria-label={`Resize card ${h.id}`}
            onPointerDown={(e) => {
              if (e.button === 2) return;
              e.stopPropagation();
              onStartResize(e, h.id);
            }}
            style={{ cursor: h.cursor }}
            className={`pointer-events-auto absolute z-20 h-3 w-3 rounded-sm border border-[var(--accent)] bg-[var(--surface)] shadow-xs ${h.posClass}`}
          />
        ))}
    </div>
  );
}

export default function SketchbookEditor({
  note,
  notes = [],
  onNoteChange,
  onOpenNoteById,
  onGoHome,
}: SketchbookEditorProps) {
  const settingsCtx = useOptionalSmritiSettings();
  const isCompactViewport = useIsMobile(1024);
  const collab = useOptionalCollab();
  const collabClient = collab?.client ?? null;
  const canEditDoc = collab?.canEditDoc ?? true;
  const canCommentDoc = collab?.canCommentDoc ?? false;
  const touchTwoFingerContextMenu =
    settingsCtx?.settings.touchTwoFingerContextMenu ?? true;

  const initialData = useMemo(
    () => parseSketchbookData(note.sketchbookData, "notebook"),
    // Only recompute on note switch; local state owns edits afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [note.id],
  );

  const [title, setTitle] = useState(() =>
    isUntitledPlaceholder(note.title) ? "" : (note.title ?? ""),
  );
  const [canvasTemplate, setCanvasTemplate] = useState<SketchbookPaperTemplate>(
    initialData.canvasTemplate ?? initialData.sheets[0]?.template ?? "grid",
  );
  const [cards, setCards] = useState<WorkbenchCard[]>(() => {
    const existing = Array.isArray(initialData.cards) ? initialData.cards : [];
    const existingAssetIds = new Set(
      existing.map((c) => c.assetId).filter(Boolean),
    );
    const legacySheetImages: WorkbenchCard[] = initialData.sheets
      .filter(
        (s) =>
          Boolean(s.backgroundAssetId) &&
          !existingAssetIds.has(s.backgroundAssetId),
      )
      .map((s, idx) => ({
        id: `legacy_img_${s.id}`,
        type: "image" as const,
        x: 40,
        y: 40 + idx * (s.height + 32),
        width: s.width,
        height: s.height,
        title: `Image ${idx + 1}`,
        assetId: s.backgroundAssetId!,
      }));
    return [...existing, ...legacySheetImages];
  });
  const [strokes, setStrokes] = useState<WorkbenchStroke[]>(initialData.strokes);
  const [viewport, setViewport] = useState(initialData.viewport);
  const [undoStack, setUndoStack] = useState<WorkbenchStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<WorkbenchStroke[][]>([]);

  const [isDark, setIsDark] = useState(false);
  const [tool, setTool] = useState<SketchbookTool>("select");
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
  const [fontFamily, setFontFamily] =
    useState<WorkbenchFontFamily>("virgil");
  const [fontSize, setFontSize] = useState(18);
  const [paperTint, setPaperTint] = useState<PaperTint>(
    initialData.paperTint ?? "default",
  );
  const [crispShapes, setCrispShapes] = useState(false);
  const [stylusOnly, setStylusOnly] = useState(false);
  const [autoAlignNotice, setAutoAlignNotice] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const [sketchEngine, setSketchEngine] = useState<"draw" | "design">(() =>
    initialData.sketchEngine ??
    (settingsCtx?.settings.sketchDockStyle === "excalidraw-board"
      ? "design"
      : "draw"),
  );
  const [excalidrawMountKey, setExcalidrawMountKey] = useState(0);
  const [excalidrawInitData, setExcalidrawInitData] = useState<
    SketchbookData["excalidrawScene"]
  >(() =>
    initialData.excalidrawScene ??
    (initialData.strokes.length > 0
      ? buildMergedExcalidrawScene(initialData.strokes, null)
      : null),
  );

  const globalDrawDock: SketchDockStyle =
    settingsCtx?.settings.sketchDockStyle === "side-left"
      ? "side-left"
      : "pill-bottom";
  const dockStyle: SketchDockStyle =
    sketchEngine === "design" ? "excalidraw-board" : globalDrawDock;
  const autoAlignShapes =
    settingsCtx?.settings.sketchAutoAlignShapes ?? true;

  const [activeStroke, setActiveStroke] = useState<WorkbenchStroke | null>(null);
  const [lassoPath, setLassoPath] = useState<Point[] | null>(null);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingText, setEditingText] = useState<{
    id?: string;
    x: number;
    y: number;
    value: string;
    color?: string;
    fontSize?: number;
    fontFamily?: WorkbenchFontFamily;
  } | null>(null);
  const [clipboardStroke, setClipboardStroke] =
    useState<WorkbenchStroke | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    target: SketchbookContextMenuTarget;
    x: number;
    y: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const viewportRef = useRef(viewport);
  const twoFingerTapRef = useRef(new TwoFingerTapTracker());
  const strokesRef = useRef(strokes);
  const activeStrokeRef = useRef<WorkbenchStroke | null>(null);
  const autoAlignTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardsRef = useRef(cards);
  const canvasTemplateRef = useRef(canvasTemplate);
  const paperTintRef = useRef<PaperTint>(paperTint);
  const excalidrawSceneRef = useRef<SketchbookData["excalidrawScene"]>(
    initialData.excalidrawScene ?? null,
  );
  const excalidrawHashRef = useRef<string>(
    initialData.excalidrawScene
      ? JSON.stringify(initialData.excalidrawScene)
      : "",
  );
  const titleRef = useRef(
    isUntitledPlaceholder(note.title) ? "" : (note.title ?? ""),
  );
  const manualTitleRef = useRef(!isUntitledPlaceholder(note.title));
  const userEditedTitleRef = useRef(false);
  const titleFocusedRef = useRef(false);
  const dirtyTitleRef = useRef(false);
  const editingCardIdRef = useRef<string | null>(null);
  const dirtyCardIdsRef = useRef<Set<string>>(new Set());
  const deletedCardIdsRef = useRef<Set<string>>(new Set());
  const dirtyStrokesRef = useRef(false);
  const onNoteChangeRef = useRef(onNoteChange);

  const initialExcalidrawScene = useMemo(() => {
    const raw = initialData.excalidrawScene;
    if (!raw || typeof raw !== "object") return undefined;
    return {
      elements: Array.isArray(raw.elements) ? raw.elements : [],
      appState: raw.appState ?? {},
      files: raw.files ?? {},
    };
  }, [initialData.excalidrawScene]);

  useEffect(() => {
    if (!autoAlignNotice) return;
    const t = window.setTimeout(() => setAutoAlignNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [autoAlignNotice]);

  useEffect(() => {
    return () => {
      if (autoAlignTimerRef.current) {
        clearTimeout(autoAlignTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);
  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);
  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);
  useEffect(() => {
    canvasTemplateRef.current = canvasTemplate;
  }, [canvasTemplate]);
  useEffect(() => {
    paperTintRef.current = paperTint;
  }, [paperTint]);
  useEffect(() => {
    titleRef.current = title;
  }, [title]);
  useEffect(() => {
    onNoteChangeRef.current = onNoteChange;
  }, [onNoteChange]);

  // Track theme darkness for default ink contrast
  useEffect(() => {
    const checkDark = () => {
      const root = document.documentElement;
      const darkMode =
        root.classList.contains("dark") ||
        root.getAttribute("data-theme-mode") === "dark";
      setIsDark(darkMode);
    };
    checkDark();
    const observer = new MutationObserver(checkDark);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme-mode", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  // Debounced persistence
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef(false);
  const baseDataRef = useRef<SketchbookData>(initialData);

  const buildSerializedData = useCallback((): string => {
    const next: SketchbookData = {
      ...baseDataRef.current,
      version: 1,
      mode: "notebook",
      sketchEngine,
      layoutMode: "infinite",
      canvasTemplate: canvasTemplateRef.current,
      paperTint: paperTintRef.current,
      ...(excalidrawSceneRef.current !== undefined
        ? { excalidrawScene: excalidrawSceneRef.current }
        : {}),
      sheets: [],
      cards: cardsRef.current,
      strokes: strokesRef.current,
      viewport: viewportRef.current,
    };
    baseDataRef.current = next;
    return serializeSketchbookData(next);
  }, [sketchEngine]);

  const flushSave = useCallback(() => {
    if (!pendingSaveRef.current) return;
    pendingSaveRef.current = false;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const serialized = buildSerializedData();
    let finalTitle = titleRef.current;
    if (
      !manualTitleRef.current &&
      !userEditedTitleRef.current &&
      !titleFocusedRef.current &&
      isUntitledPlaceholder(finalTitle)
    ) {
      const derived = deriveTitleFromSketchbook(
        serialized,
        "notebook",
        note.createdAt,
      );
      if (derived) {
        finalTitle = derived;
        titleRef.current = derived;
        setTitle(derived);
      }
    }
    void onNoteChangeRef.current(note.id, {
      title: finalTitle,
      kind: "sketchbook",
      sketchbookData: serialized,
    });
    if (collabClient && canEditDoc) {
      const parsedNext = parseSketchbookData(serialized, "notebook");
      applySketchbookDataToYDoc(collabClient.ydoc, parsedNext, "local");
      patchDocMetaInYDoc(collabClient.ydoc, { title: finalTitle }, "local");
      collabClient.setProjectedFields({
        title: finalTitle,
        sketchbookData: serialized,
      });
    }
    dirtyTitleRef.current = false;
    dirtyCardIdsRef.current.clear();
    deletedCardIdsRef.current.clear();
    dirtyStrokesRef.current = false;
  }, [buildSerializedData, note.createdAt, note.id, collabClient, canEditDoc]);

  const scheduleSave = useCallback(() => {
    pendingSaveRef.current = true;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      flushSave();
    }, 250);
  }, [flushSave]);

  useEffect(() => {
    window.addEventListener("pagehide", flushSave);
    return () => {
      window.removeEventListener("pagehide", flushSave);
      flushSave();
    };
  }, [flushSave]);

  const applyViewport = useCallback(
    (nextVp: { x: number; y: number; zoom: number }) => {
      viewportRef.current = nextVp;
      setViewport(nextVp);
      scheduleSave();
    },
    [scheduleSave],
  );

  const collabSketchBootstrappedRef = useRef<string | null>(null);

  // Sync Sketchbook strokes/cards/template/title via Yjs CRDT when collaborating
  useEffect(() => {
    if (!collabClient || !collab?.collabReady) return;
    const ydoc = collabClient.ydoc;
    const yStrokes = getSketchStrokesMap(ydoc);
    const yCards = getSketchCardsMap(ydoc);
    const yMeta = getDocMetaMap(ydoc);

    const buildProtectedCardIds = (): Set<string> => {
      const ids = new Set(dirtyCardIdsRef.current);
      if (editingCardIdRef.current) ids.add(editingCardIdRef.current);
      return ids;
    };

    if (collabSketchBootstrappedRef.current !== note.id) {
      collabSketchBootstrappedRef.current = note.id;
      const hasLocalEdits =
        dirtyTitleRef.current ||
        dirtyCardIdsRef.current.size > 0 ||
        deletedCardIdsRef.current.size > 0 ||
        dirtyStrokesRef.current;

      if (!collab.hadServerCrdtState) {
        // Server has no CRDT state yet: local state (including pre-ready edits) is authoritative.
        const currentLocal = parseSketchbookData(buildSerializedData(), "notebook");
        applySketchbookDataToYDoc(ydoc, currentLocal, "local-bootstrap");
        patchDocMetaInYDoc(
          ydoc,
          { title: titleRef.current || note.title },
          "local-bootstrap",
        );
        void collabClient.bootstrapServerOnce({
          title: titleRef.current || note.title,
          sketchbookData: serializeSketchbookData(currentLocal),
        });
      } else if (yStrokes.size > 0 || yCards.size > 0 || hasLocalEdits) {
        const extracted = extractSketchbookDataFromYDoc(
          ydoc,
          viewportRef.current,
          "notebook",
        );
        if (!dirtyStrokesRef.current && !activeStrokeRef.current) {
          strokesRef.current = extracted.strokes;
          setStrokes(extracted.strokes);
        }
        const mergedCards = mergeCardsPreservingDirty(
          extracted.cards,
          cardsRef.current,
          buildProtectedCardIds(),
          deletedCardIdsRef.current,
        );
        cardsRef.current = mergedCards;
        setCards(mergedCards);
        if (extracted.canvasTemplate) {
          canvasTemplateRef.current = extracted.canvasTemplate;
          setCanvasTemplate(extracted.canvasTemplate);
        }
        const meta = readDocMetaFromYDoc(ydoc);
        if (
          meta.title !== undefined &&
          meta.title !== titleRef.current &&
          !dirtyTitleRef.current &&
          !titleFocusedRef.current &&
          !userEditedTitleRef.current
        ) {
          titleRef.current = meta.title;
          manualTitleRef.current = meta.title.trim().length > 0;
          setTitle(meta.title);
        }
      }
    }

    const handleAfterTx = (tx: unknown) => {
      const origin = (tx as { origin?: unknown })?.origin;
      if (origin !== "remote") return;

      const strokesChanged = getYjsChangedKeys(tx, yStrokes);
      const cardsChanged = getYjsChangedKeys(tx, yCards);
      const metaChanged = getYjsChangedKeys(tx, yMeta);
      if (!strokesChanged && !cardsChanged && !metaChanged) {
        return;
      }

      const extracted = extractSketchbookDataFromYDoc(
        ydoc,
        viewportRef.current,
        "notebook",
      );

      if (strokesChanged && !dirtyStrokesRef.current && !activeStrokeRef.current) {
        strokesRef.current = extracted.strokes;
        setStrokes(extracted.strokes);
      }

      const protectedCardIds = buildProtectedCardIds();
      if (cardsChanged) {
        const mergedCards = mergeCardsPreservingDirty(
          extracted.cards,
          cardsRef.current,
          protectedCardIds,
          deletedCardIdsRef.current,
        );
        cardsRef.current = mergedCards;
        setCards(mergedCards);
      }

      if (metaChanged?.has("canvasTemplate") && extracted.canvasTemplate) {
        canvasTemplateRef.current = extracted.canvasTemplate;
        setCanvasTemplate(extracted.canvasTemplate);
      }

      const meta = readDocMetaFromYDoc(ydoc);
      const canApplyRemoteTitle =
        Boolean(metaChanged?.has("title")) &&
        meta.title !== undefined &&
        meta.title !== titleRef.current &&
        !dirtyTitleRef.current &&
        !titleFocusedRef.current;

      if (canApplyRemoteTitle && meta.title !== undefined) {
        titleRef.current = meta.title;
        manualTitleRef.current = meta.title.trim().length > 0;
        setTitle(meta.title);
      }

      void updateLocalNoteFromRemoteCollab(note.id, {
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
  }, [collabClient, collab?.collabReady, collab?.hadServerCrdtState, note.id]);

  // Register anchor jump handler to pan canvas smoothly to commented coordinates
  useEffect(() => {
    if (!collab) return;
    collab.registerAnchorJumpHandler((_anchorType, anchorData) => {
      if (
        typeof anchorData.worldX !== "number" ||
        typeof anchorData.worldY !== "number"
      ) {
        return;
      }
      const rect = canvasRef.current?.getBoundingClientRect();
      const width = rect?.width ?? 800;
      const height = rect?.height ?? 600;
      const z = viewportRef.current.zoom;
      applyViewport({
        x: Math.round(width / 2 - anchorData.worldX * z),
        y: Math.round(height / 2 - anchorData.worldY * z),
        zoom: z,
      });
    });
    return () => collab.registerAnchorJumpHandler(null);
  }, [collab, applyViewport]);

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
      scheduleSave();
    },
    [scheduleSave, canEditDoc],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const currentSnapshot = strokesRef.current;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [currentSnapshot, ...prev]);
    strokesRef.current = previous;
    setStrokes(previous);
    setSelectedStrokeId(null);
    setSelectedStrokeIds(new Set());
    scheduleSave();
  }, [scheduleSave, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const currentSnapshot = strokesRef.current;
    const [next, ...rest] = redoStack;
    setRedoStack(rest);
    setUndoStack((prev) => [...prev.slice(-49), currentSnapshot]);
    strokesRef.current = next;
    setStrokes(next);
    setSelectedStrokeId(null);
    setSelectedStrokeIds(new Set());
    scheduleSave();
  }, [redoStack, scheduleSave]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 100, y: 100 };
      const vp = viewportRef.current;
      return {
        x: (clientX - rect.left - vp.x) / vp.zoom,
        y: (clientY - rect.top - vp.y) / vp.zoom,
      };
    },
    [],
  );

  const zoomAtPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const currentVp = viewportRef.current;
      const rect = canvasRef.current?.getBoundingClientRect();
      const nextZoom = Math.min(3, Math.max(0.25, nextZoomRaw));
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

  // Pointer interaction refs
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const eraserLastPtRef = useRef<Point | null>(null);
  const eraserSnapshotTakenRef = useRef(false);
  const dragSelectionRef = useRef<{
    startX: number;
    startY: number;
    origStrokes: Map<string, WorkbenchStroke>;
    moved: boolean;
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
    handle: ResizeHandle;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origWidth: number;
    origHeight: number;
  } | null>(null);
  const resizeStrokeRef = useRef<{
    strokeId: string;
    handle: ResizeHandle;
    startX: number;
    startY: number;
    origStroke: WorkbenchStroke;
  } | null>(null);
  const activeTouchPointersRef = useRef<Map<number, Point>>(new Map());
  const pinchStateRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
  } | null>(null);

  const beginEditTextStroke = useCallback((stroke: WorkbenchStroke) => {
    if (stroke.tool !== "text") return;
    setEditingText({
      id: stroke.id,
      x: stroke.x ?? 0,
      y: stroke.y ?? 0,
      value: stroke.text ?? "",
      color: stroke.color,
      fontSize: stroke.fontSize,
      fontFamily: stroke.fontFamily ?? "virgil",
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

  const commitTextAnnotation = useCallback(() => {
    if (!editingText) return;
    const trimmed = editingText.value.trim();

    if (editingText.id) {
      if (trimmed) {
        const next = strokesRef.current.map((s) =>
          s.id === editingText.id ? { ...s, text: trimmed } : s,
        );
        commitStrokes(next);
      } else {
        commitStrokes(strokesRef.current.filter((s) => s.id !== editingText.id));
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
        fontFamily: editingText.fontFamily ?? fontFamily,
        fontSize: editingText.fontSize ?? fontSize,
      };
      commitStrokes([...strokesRef.current, created]);
    }
    setEditingText(null);
  }, [commitStrokes, editingText, fontFamily, fontSize, strokeColor, strokeWidth]);

  // Keyboard shortcuts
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
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === "0") {
        e.preventDefault();
        applyViewport({ x: 24, y: 24, zoom: 1 });
        return;
      }
      if (mod && (key === "=" || key === "+")) {
        e.preventDefault();
        zoomAtPoint(viewportRef.current.zoom + 0.15);
        return;
      }
      if (mod && (key === "-" || key === "_")) {
        e.preventDefault();
        zoomAtPoint(viewportRef.current.zoom - 0.15);
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedCardId) {
          e.preventDefault();
          deletedCardIdsRef.current.add(selectedCardId);
          dirtyCardIdsRef.current.delete(selectedCardId);
          const nextCards = cardsRef.current.filter(
            (c) => c.id !== selectedCardId,
          );
          cardsRef.current = nextCards;
          setCards(nextCards);
          setSelectedCardId(null);
          scheduleSave();
          return;
        }
        if (selectedStrokeIds.size > 0) {
          e.preventDefault();
          const next = strokesRef.current.filter(
            (s) => !selectedStrokeIds.has(s.id),
          );
          setSelectedStrokeIds(new Set());
          setSelectedStrokeId(null);
          commitStrokes(next);
          return;
        }
        if (selectedStrokeId) {
          e.preventDefault();
          const next = strokesRef.current.filter(
            (s) => s.id !== selectedStrokeId,
          );
          setSelectedStrokeId(null);
          commitStrokes(next);
          return;
        }
      }

      if (!mod && !e.altKey) {
        const map: Record<string, SketchbookTool> = {
          p: "pen",
          m: "highlighter",
          e: "eraser",
          s: "lasso",
          v: "select",
          h: "pan",
          l: "line",
          a: "arrow",
          r: "rect",
          o: "ellipse",
          d: "diamond",
          t: "text",
        };
        if (map[key]) {
          setTool(map[key]);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    applyViewport,
    commitStrokes,
    handleRedo,
    handleUndo,
    selectedStrokeId,
    selectedStrokeIds,
    selectedCardId,
    scheduleSave,
    zoomAtPoint,
  ]);

  // Wheel & trackpad pinch zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (!canvasRef.current || !target || !canvasRef.current.contains(target)) {
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (e.deltaY === 0) return;
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const clamped = Math.max(-30, Math.min(30, delta));
        const factor = Math.exp(-clamped * 0.004);
        zoomAtPoint(viewportRef.current.zoom * factor, e.clientX, e.clientY);
        return;
      }
      e.preventDefault();
      const vp = viewportRef.current;
      applyViewport({
        ...vp,
        x: vp.x - e.deltaX,
        y: vp.y - e.deltaY,
      });
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyViewport, zoomAtPoint]);

  const openContextMenuAtClientPos = (clientX: number, clientY: number) => {
    if (isCompactViewport) return;
    const pt = screenToWorld(clientX, clientY);
    const hitStroke = findStrokeAtPoint(pt, false);
    if (hitStroke) {
      setSelectedStrokeId(hitStroke.id);
      setSelectedStrokeIds(new Set([hitStroke.id]));
      setContextMenu({
        target: { kind: "stroke", stroke: hitStroke },
        x: clientX,
        y: clientY,
      });
      return;
    }
    const hitCard = [...cardsRef.current]
      .reverse()
      .find(
        (c) =>
          (c.type === "note" || (c.type === "image" && c.assetId)) &&
          pt.x >= c.x &&
          pt.x <= c.x + c.width &&
          pt.y >= c.y &&
          pt.y <= c.y + c.height,
      );
    if (hitCard) {
      setSelectedCardId(hitCard.id);
      setContextMenu({
        target: { kind: "image", card: hitCard },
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
    if ((e.target as HTMLElement | null)?.closest("[data-sketchbook-ui]")) {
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
      setActiveStroke(null);
      setLassoPath(null);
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
      const vp = viewportRef.current;
      const nextZoom = Math.min(
        3,
        Math.max(0.25, vp.zoom * (dist / pinchStateRef.current.dist)),
      );
      const prevMidX = pinchStateRef.current.midX - rect.left;
      const prevMidY = pinchStateRef.current.midY - rect.top;
      const newMidX = midX - rect.left;
      const newMidY = midY - rect.top;
      const worldX = (prevMidX - vp.x) / vp.zoom;
      const worldY = (prevMidY - vp.y) / vp.zoom;
      applyViewport({
        x: newMidX - worldX * nextZoom,
        y: newMidY - worldY * nextZoom,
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

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2 || activeTouchPointersRef.current.size >= 2) return;

    if (editingText) {
      commitTextAnnotation();
      return;
    }

    const touchShouldPan =
      e.pointerType === "touch" && (stylusOnly || tool === "select");

    if (
      e.button === 1 ||
      tool === "pan" ||
      spacePressed ||
      touchShouldPan
    ) {
      e.preventDefault();
      panStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        originX: viewportRef.current.x,
        originY: viewportRef.current.y,
      };
      return;
    }

    if (!canEditDoc) {
      return;
    }

    const pt = screenToWorld(e.clientX, e.clientY);

    if (tool === "select") {
      setSelectedStrokeId(null);
      setSelectedStrokeIds(new Set());
      setSelectedCardId(null);
      return;
    }

    if (tool === "lasso") {
      setSelectedStrokeId(null);
      setSelectedStrokeIds(new Set());
      setLassoPath([pt]);
      return;
    }

    if (tool === "eraser") {
      eraserLastPtRef.current = pt;
      eraserSnapshotTakenRef.current = false;
      const hit = strokesRef.current.filter((s) =>
        doesEraserSegmentHitStroke(pt, pt, s, 10 / viewportRef.current.zoom),
      );
      if (hit.length > 0) {
        eraserSnapshotTakenRef.current = true;
        const hitIds = new Set(hit.map((h) => h.id));
        commitStrokes(strokesRef.current.filter((s) => !hitIds.has(s.id)));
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
      const stroke: WorkbenchStroke = {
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
      activeStrokeRef.current = stroke;
      setActiveStroke(stroke);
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
        roughness: crispShapes ? 0 : 1.35,
        fillStyle,
        fillColor: fillColor || strokeColor,
        strokeStyle,
        opacity: brushOpacity,
        seed: shapeSeed,
      };
      activeStrokeRef.current = shapeStroke;
      setActiveStroke(shapeStroke);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (resizeCardRef.current) {
      const {
        cardId,
        handle,
        startX,
        startY,
        origX,
        origY,
        origWidth,
        origHeight,
      } = resizeCardRef.current;
      const dx = (e.clientX - startX) / viewportRef.current.zoom;
      const dy = (e.clientY - startY) / viewportRef.current.zoom;
      const minW = 110;
      const minH = 80;
      let x = origX;
      let y = origY;
      let width = origWidth;
      let height = origHeight;

      if (handle === "nw" || handle === "sw") {
        const nextW = Math.max(minW, origWidth - dx);
        x = origX + (origWidth - nextW);
        width = nextW;
      }
      if (handle === "ne" || handle === "se") {
        width = Math.max(minW, origWidth + dx);
      }
      if (handle === "nw" || handle === "ne") {
        const nextH = Math.max(minH, origHeight - dy);
        y = origY + (origHeight - nextH);
        height = nextH;
      }
      if (handle === "sw" || handle === "se") {
        height = Math.max(minH, origHeight + dy);
      }

      const nextCards = cardsRef.current.map((c) =>
        c.id === cardId ? { ...c, x, y, width, height } : c,
      );
      dirtyCardIdsRef.current.add(cardId);
      cardsRef.current = nextCards;
      setCards(nextCards);
      scheduleSave();
      return;
    }

    if (dragCardRef.current) {
      const { cardId, startX, startY, origX, origY } = dragCardRef.current;
      const dx = (e.clientX - startX) / viewportRef.current.zoom;
      const dy = (e.clientY - startY) / viewportRef.current.zoom;
      const nextCards = cardsRef.current.map((c) =>
        c.id === cardId ? { ...c, x: origX + dx, y: origY + dy } : c,
      );
      dirtyCardIdsRef.current.add(cardId);
      cardsRef.current = nextCards;
      setCards(nextCards);
      scheduleSave();
      return;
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

    if (resizeStrokeRef.current) {
      const { strokeId, handle, startX, startY, origStroke } =
        resizeStrokeRef.current;
      const dx = (e.clientX - startX) / viewportRef.current.zoom;
      const dy = (e.clientY - startY) / viewportRef.current.zoom;
      const origBounds = getStrokeBounds(origStroke);
      let left = origBounds.x;
      let top = origBounds.y;
      let right = origBounds.x + origBounds.width;
      let bottom = origBounds.y + origBounds.height;

      if (handle === "nw" || handle === "sw")
        left = Math.min(right - 12, left + dx);
      if (handle === "ne" || handle === "se")
        right = Math.max(left + 12, right + dx);
      if (handle === "nw" || handle === "ne")
        top = Math.min(bottom - 12, top + dy);
      if (handle === "sw" || handle === "se")
        bottom = Math.max(top + 12, bottom + dy);

      const next = strokesRef.current.map((s) =>
        s.id === strokeId ? { ...s, x: left, y: top, endX: right, endY: bottom } : s,
      );
      strokesRef.current = next;
      setStrokes(next);
      scheduleSave();
      return;
    }

    if (dragSelectionRef.current) {
      const { startX, startY, origStrokes } = dragSelectionRef.current;
      const dx = (e.clientX - startX) / viewportRef.current.zoom;
      const dy = (e.clientY - startY) / viewportRef.current.zoom;
      if (Math.hypot(dx, dy) > 1) {
        dragSelectionRef.current.moved = true;
      }
      const next = strokesRef.current.map((s) => {
        const orig = origStrokes.get(s.id);
        return orig ? translateStroke(orig, dx, dy) : s;
      });
      strokesRef.current = next;
      setStrokes(next);
      scheduleSave();
      return;
    }

    const pt = screenToWorld(e.clientX, e.clientY);
    collabClient?.sendPresenceHeartbeat({
      surface: "sketchbook",
      cursor: { x: Math.round(pt.x), y: Math.round(pt.y) },
      tool,
    });

    if (tool === "eraser" && eraserLastPtRef.current) {
      const prevPt = eraserLastPtRef.current;
      eraserLastPtRef.current = pt;
      const radius = 10 / viewportRef.current.zoom;
      const hitIds = new Set<string>();
      for (const s of strokesRef.current) {
        if (doesEraserSegmentHitStroke(prevPt, pt, s, radius)) {
          hitIds.add(s.id);
        }
      }
      if (hitIds.size > 0) {
        const shouldRecord = !eraserSnapshotTakenRef.current;
        eraserSnapshotTakenRef.current = true;
        commitStrokes(
          strokesRef.current.filter((s) => !hitIds.has(s.id)),
          shouldRecord,
        );
      }
      return;
    }

    if (lassoPath) {
      setLassoPath((prev) => (prev ? [...prev, pt] : null));
      return;
    }

    if (activeStroke) {
      if (isShapeTool(activeStroke.tool as SketchbookTool)) {
        const nextStroke = { ...activeStroke, endX: pt.x, endY: pt.y };
        activeStrokeRef.current = nextStroke;
        setActiveStroke(nextStroke);
      } else {
        const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
        const nextStroke: WorkbenchStroke = {
          ...activeStroke,
          points: [...activeStroke.points, pt],
          pressures: activeStroke.pressures
            ? [...activeStroke.pressures, pressure]
            : undefined,
        };
        activeStrokeRef.current = nextStroke;
        setActiveStroke(nextStroke);

        // Hold-still (~380ms) auto-alignment to clean geometry without hurting fast handwriting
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
              crispShapes ? 0 : 1.35,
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
    eraserLastPtRef.current = null;
    eraserSnapshotTakenRef.current = false;
    dragCardRef.current = null;
    resizeCardRef.current = null;
    if (autoAlignTimerRef.current) {
      clearTimeout(autoAlignTimerRef.current);
      autoAlignTimerRef.current = null;
    }

    if (resizeStrokeRef.current) {
      const orig = resizeStrokeRef.current.origStroke;
      resizeStrokeRef.current = null;
      const before = strokesRef.current.map((s) =>
        s.id === orig.id ? orig : s,
      );
      setUndoStack((prev) => [...prev.slice(-49), before]);
      setRedoStack([]);
      scheduleSave();
    }

    if (dragSelectionRef.current) {
      const { origStrokes, moved } = dragSelectionRef.current;
      dragSelectionRef.current = null;
      if (moved) {
        const before = strokesRef.current.map((s) => origStrokes.get(s.id) ?? s);
        setUndoStack((prev) => [...prev.slice(-49), before]);
        setRedoStack([]);
        scheduleSave();
      }
    }

    if (lassoPath) {
      const poly = lassoPath;
      setLassoPath(null);
      if (poly.length >= 3) {
        const matched = new Set<string>();
        for (const s of strokesRef.current) {
          if (isStrokeInLasso(s, poly)) {
            matched.add(s.id);
          }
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

      const isTinyShape =
        isShapeTool(finished.tool as SketchbookTool) &&
        Math.hypot(
          (finished.endX ?? 0) - (finished.x ?? 0),
          (finished.endY ?? 0) - (finished.y ?? 0),
        ) < 6;

      if (!isTinyShape) {
        commitStrokes([...strokesRef.current, finished]);
      }
    }
  };

  const startDraggingStrokes = useCallback(
    (e: React.PointerEvent<SVGGElement>, stroke: WorkbenchStroke) => {
      const origMap = new Map<string, WorkbenchStroke>();
      if (selectedStrokeIds.has(stroke.id) && selectedStrokeIds.size > 0) {
        for (const s of strokesRef.current) {
          if (selectedStrokeIds.has(s.id)) origMap.set(s.id, s);
        }
      } else {
        setSelectedStrokeId(stroke.id);
        setSelectedStrokeIds(new Set([stroke.id]));
        origMap.set(stroke.id, stroke);
      }
      dragSelectionRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origStrokes: origMap,
        moved: false,
      };
    },
    [selectedStrokeIds],
  );

  const handleTemplateChange = (template: SketchbookPaperTemplate) => {
    canvasTemplateRef.current = template;
    setCanvasTemplate(template);
    scheduleSave();
  };

  const handlePaperTintChange = (tint: PaperTint) => {
    paperTintRef.current = tint;
    setPaperTint(tint);
    scheduleSave();
  };

  const handleInsertClipping = (
    variant: ScrapbookClipVariant,
    atX?: number,
    atY?: number,
  ) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const vp = viewportRef.current;
    const cx =
      atX ?? (rect ? (rect.width / 2 - vp.x) / vp.zoom : 200);
    const cy =
      atY ?? (rect ? (rect.height / 2 - vp.y) / vp.zoom : 200);
    const width = 220;
    const height = 180;
    const newCard: WorkbenchCard = {
      id: crypto.randomUUID(),
      type: "note",
      title: "",
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
      content: "",
      clipVariant: variant,
      clipFastener:
        variant === "clipped-note"
          ? "binder-clip"
          : variant === "taped-note"
            ? "washi-tape"
            : "none",
      fontFamily,
    };
    const nextCards = [...cardsRef.current, newCard];
    dirtyCardIdsRef.current.add(newCard.id);
    cardsRef.current = nextCards;
    setCards(nextCards);
    setSelectedCardId(newCard.id);
    setTool("select");
    scheduleSave();
  };

  const handleUpdateCard = (cardId: string, patch: Partial<WorkbenchCard>) => {
    const nextCards = cardsRef.current.map((c) =>
      c.id === cardId ? { ...c, ...patch } : c,
    );
    dirtyCardIdsRef.current.add(cardId);
    cardsRef.current = nextCards;
    setCards(nextCards);
    scheduleSave();
  };

  const handleAlignExistingStroke = (stroke: WorkbenchStroke) => {
    const recognized = recognizeDrawnShape(stroke.points);
    if (!recognized) {
      setAutoAlignNotice("Could not detect a clean geometric shape");
      return;
    }
    const snapped = convertStrokeToRecognizedShape(
      stroke,
      recognized,
      crispShapes ? 0 : 1.35,
    );
    commitStrokes(
      strokesRef.current.map((s) => (s.id === stroke.id ? snapped : s)),
    );
    setAutoAlignNotice(`Aligned to ${recognized.shape}`);
  };

  const handleExportPng = () => {
    const bounds = getCombinedBounds(strokes);
    const minX = bounds ? bounds.x - 24 : 0;
    const minY = bounds ? bounds.y - 24 : 0;
    const width = Math.max(400, bounds ? bounds.width + 48 : DEFAULT_SHEET_WIDTH);
    const height = Math.max(300, bounds ? bounds.height + 48 : 600);

    const svgEl = canvasRef.current?.querySelector("svg[data-sketch-svg='true']");
    if (!svgEl) return;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("viewBox", `${minX} ${minY} ${width} ${height}`);
    clone.setAttribute("width", String(Math.ceil(width)));
    clone.setAttribute("height", String(Math.ceil(height)));

    const svgData = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width * 2);
      canvas.height = Math.ceil(height * 2);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = isDark ? "#0f172a" : "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const pngUrl = URL.createObjectURL(pngBlob);
            const a = document.createElement("a");
            a.href = pngUrl;
            a.download = `${(title.trim() || "sketch-page").replace(/[^a-z0-9-_]+/gi, "_")}.png`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
          }
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      handleExportSvg();
    };
    img.src = url;
  };

  const handleImageUpload = async (file: File) => {
    const asset = await saveLocalAsset(
      note.id,
      file,
      file.type || "image/png",
      file.name,
    );
    const rect = canvasRef.current?.getBoundingClientRect();
    const vp = viewportRef.current;
    const centerX = rect
      ? (rect.width / 2 - vp.x) / vp.zoom
      : 200;
    const centerY = rect
      ? (rect.height / 2 - vp.y) / vp.zoom
      : 200;
    const width = 360;
    const height = 260;

    const imageCard: WorkbenchCard = {
      id: crypto.randomUUID(),
      type: "image",
      x: centerX - width / 2,
      y: centerY - height / 2,
      width,
      height,
      title: file.name || "Image",
      assetId: asset.id,
      mime: file.type || "image/png",
    };

    const nextCards = [...cardsRef.current, imageCard];
    dirtyCardIdsRef.current.add(imageCard.id);
    cardsRef.current = nextCards;
    setCards(nextCards);
    scheduleSave();
  };

  const handleDeleteImageCard = (cardId: string) => {
    deletedCardIdsRef.current.add(cardId);
    dirtyCardIdsRef.current.delete(cardId);
    const nextCards = cardsRef.current.filter((c) => c.id !== cardId);
    cardsRef.current = nextCards;
    setCards(nextCards);
    scheduleSave();
  };

  const handleExportSvg = () => {
    const bounds = getCombinedBounds(strokes);
    const minX = bounds ? bounds.x - 24 : 0;
    const minY = bounds ? bounds.y - 24 : 0;
    const width = bounds ? bounds.width + 48 : DEFAULT_SHEET_WIDTH;
    const height = bounds ? bounds.height + 48 : 600;

    const svgEl = canvasRef.current?.querySelector("svg[data-sketch-svg='true']");
    if (!svgEl) return;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("viewBox", `${minX} ${minY} ${width} ${height}`);
    clone.setAttribute("width", String(Math.ceil(width)));
    clone.setAttribute("height", String(Math.ceil(height)));

    const serialized = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(title.trim() || "sketchbook").replace(/[^a-z0-9-_]+/gi, "_")}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRecolorSelection = (color: string) => {
    if (selectedStrokeIds.size === 0) return;
    const next = strokesRef.current.map((s) =>
      selectedStrokeIds.has(s.id) ? { ...s, color } : s,
    );
    commitStrokes(next);
  };

  const handleDeleteSelection = () => {
    if (selectedStrokeIds.size === 0) return;
    const next = strokesRef.current.filter(
      (s) => !selectedStrokeIds.has(s.id),
    );
    setSelectedStrokeIds(new Set());
    setSelectedStrokeId(null);
    commitStrokes(next);
  };

  const breadcrumbs = useMemo(() => {
    const noteMap = new Map(notes.map((n) => [n.id, n]));
    const chain: LocalNote[] = [];
    const visited = new Set<string>([note.id]);
    let parentId = note.parentId ?? null;
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = noteMap.get(parentId);
      if (!parent || parent.isTrashed) break;
      chain.unshift(parent);
      parentId = parent.parentId ?? null;
    }
    return chain;
  }, [note.id, note.parentId, notes]);

  const canvasFormatStyle = useMemo(
    () => getCanvasFormatBackground(canvasTemplate, viewport, paperTint, isDark),
    [canvasTemplate, viewport, paperTint, isDark],
  );

  const handleSwitchSketchMode = (optId: SketchDockStyle) => {
    if (optId === "excalidraw-board") {
      // Merge all freehand strokes/shapes/text into Excalidraw scene so nothing is lost
      const merged = buildMergedExcalidrawScene(
        strokesRef.current,
        excalidrawSceneRef.current,
      );
      excalidrawSceneRef.current = merged;
      excalidrawHashRef.current = JSON.stringify(merged);
      setExcalidrawInitData(merged);
      setSketchEngine("design");
      setExcalidrawMountKey((k) => k + 1);
      scheduleSave();
      return;
    }

    // Switching back from Design (Excalidraw) -> Draw: convert Excalidraw elements back to strokes
    if (
      sketchEngine === "design" &&
      excalidrawSceneRef.current &&
      Array.isArray(excalidrawSceneRef.current.elements)
    ) {
      const converted = convertExcalidrawElementsToStrokes(
        excalidrawSceneRef.current.elements,
      );
      const existingById = new Map(strokesRef.current.map((s) => [s.id, s]));
      const mergedStrokes = converted.map((c) => {
        const orig = existingById.get(c.id);
        return orig ? { ...orig, color: c.color, width: c.width } : c;
      });
      strokesRef.current = mergedStrokes;
      setStrokes(mergedStrokes);
      dirtyStrokesRef.current = true;
    }

    setSketchEngine("draw");
    settingsCtx?.updateSetting("sketchDockStyle", optId);
    scheduleSave();
  };

  const renderSketchOptions = (closeMenu: () => void) => (
    <>
      {/* Sketch Editor / Dock Style */}
      <div className="mb-2">
        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          Sketch Editor Style
        </div>
        <div className="grid grid-cols-3 gap-1">
          {[
            { id: "pill-bottom" as const, label: "Pill Dock" },
            { id: "side-left" as const, label: "Side Strip" },
            { id: "excalidraw-board" as const, label: "Excalidraw" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`sketch-style-${opt.id}`}
              onClick={() => {
                handleSwitchSketchMode(opt.id);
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

      {dockStyle !== "excalidraw-board" && (
        <>
          <div className="my-2 border-t border-[var(--border-subtle)]" />

          {/* Paper Pattern & Tint */}
          <div className="mb-2">
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Paper Format
            </div>
            <div className="grid grid-cols-4 gap-1">
              {TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleTemplateChange(tpl.id)}
                  className={`rounded-lg px-1.5 py-1 text-[11px] font-medium transition-colors ${
                    canvasTemplate === tpl.id
                      ? "bg-[var(--active)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--hover)]"
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between px-2">
              <span className="text-[11px] text-[var(--muted)]">
                Paper tint
              </span>
              <div className="flex items-center gap-1.5">
                {PAPER_TINTS.map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    title={pt.label}
                    onClick={() => handlePaperTintChange(pt.id)}
                    style={{ backgroundColor: pt.bg }}
                    className={`h-4 w-4 rounded-full border border-[var(--border)] ${
                      paperTint === pt.id
                        ? "ring-2 ring-[var(--accent)] ring-offset-1"
                        : ""
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="my-2 border-t border-[var(--border-subtle)]" />

          {/* Drawing Intelligence & Hardware Toggles */}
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
            onClick={() => setStylusOnly((s) => !s)}
            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
          >
            <span>Stylus-only draw mode</span>
            {stylusOnly && (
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
        </>
      )}

      <div className="my-2 border-t border-[var(--border-subtle)]" />

      {canCommentDoc && (
        <button
          type="button"
          data-testid="sketchbook-pin-comment-btn"
          onClick={() => {
            collab?.setRequestCanvasPinMode(!collab.requestCanvasPinMode);
            closeMenu();
          }}
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
        >
          <span className="flex items-center gap-2">
            <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Pin comment on canvas</span>
          </span>
          {collab?.requestCanvasPinMode && (
            <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
          )}
        </button>
      )}

      {dockStyle !== "excalidraw-board" && (
        <>
          <button
            type="button"
            onClick={() => {
              applyViewport({ x: 24, y: 24, zoom: 1 });
              closeMenu();
            }}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Reset zoom &amp; view</span>
          </button>

          {(!collab?.isPublic ||
            collab.publicAllowCopy ||
            collab.canManageSharingDoc) && (
            <>
              <button
                type="button"
                onClick={() => {
                  handleExportSvg();
                  closeMenu();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <Download className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>Export SVG</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleExportPng();
                  closeMenu();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>Export PNG</span>
              </button>
            </>
          )}

          {canEditDoc && strokes.length > 0 && (
            <>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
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
                <span>Clear sketch page</span>
              </button>
            </>
          )}
        </>
      )}
    </>
  );

  return (
    <section
      ref={containerRef}
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("input, textarea, select")) return;
        e.preventDefault();
        openContextMenuAtClientPos(e.clientX, e.clientY);
      }}
      className="relative flex h-full min-w-0 flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]"
    >
      {/* Shared Sketch Page Topbar */}
      <SketchPageTopbar
        title={title}
        onChangeTitle={(next) => {
          titleRef.current = next;
          manualTitleRef.current = next.trim().length > 0;
          userEditedTitleRef.current = true;
          dirtyTitleRef.current = true;
          setTitle(next);
          scheduleSave();
        }}
        onFocusTitle={() => {
          titleFocusedRef.current = true;
        }}
        onBlurTitle={() => {
          titleFocusedRef.current = false;
        }}
        titlePlaceholder="Name this sketch page..."
        titleAriaLabel="Sketch page title"
        disabled={!canEditDoc}
        icon={<SketchPageIcon size={17} className="shrink-0 text-[var(--accent)]" />}
        onGoHome={onGoHome}
        topMetaSlot={
          breadcrumbs.length > 0 ? (
            <nav
              aria-label="Page hierarchy"
              className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--muted)]"
            >
              {breadcrumbs.map((ancestor) => (
                <span key={ancestor.id} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onOpenNoteById?.(ancestor.id)}
                    className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                  >
                    {isWorkbenchSketchbook(ancestor) ? (
                      <LayoutGrid className="h-3 w-3 text-[var(--accent)]" />
                    ) : isSketchbookNote(ancestor) ? (
                      <SketchPageIcon size={12} className="text-[var(--accent)]" />
                    ) : (
                      <FileText className="h-3 w-3" />
                    )}
                    <span className="max-w-[120px] truncate">
                      {ancestor.title?.trim() ||
                        (isWorkbenchSketchbook(ancestor)
                          ? "Untitled Workbench"
                          : isSketchbookNote(ancestor)
                            ? "Untitled Sketch Page"
                            : "Untitled Page")}
                    </span>
                  </button>
                  <ChevronRight className="h-3 w-3 opacity-60" />
                </span>
              ))}
            </nav>
          ) : undefined
        }
        showCollabBar={Boolean(collab?.noteId)}
        showUndoRedo={dockStyle !== "excalidraw-board"}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        moreTestId="sketch-topbar-more-btn"
        moreAriaLabel="Sketch page options"
        renderMoreMenu={renderSketchOptions}
      />

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImageUpload(file);
          e.target.value = "";
        }}
      />

      {dockStyle === "excalidraw-board" ? (
        <div
          className="relative min-h-0 min-w-0 flex-1"
          data-testid="sketch-excalidraw-board"
          onKeyDown={(e) => e.stopPropagation()}
        >
          <ExcalidrawBoard
            key={excalidrawMountKey}
            theme={isDark ? "dark" : "light"}
            initialData={(excalidrawInitData ?? initialExcalidrawScene) as never}
            viewModeEnabled={!canEditDoc}
            onChange={(elements, appState, files) => {
              if (!canEditDoc) return;
              const nextScene: NonNullable<SketchbookData["excalidrawScene"]> = {
                elements: elements as unknown[],
                appState: {
                  viewBackgroundColor: appState.viewBackgroundColor,
                  gridSize: appState.gridSize,
                },
                files: (files || {}) as Record<string, unknown>,
              };
              const serializedScene = JSON.stringify(nextScene);
              if (excalidrawHashRef.current !== serializedScene) {
                excalidrawHashRef.current = serializedScene;
                excalidrawSceneRef.current = nextScene;
                scheduleSave();
              }
            }}
          />
        </div>
      ) : (
      <>
      {/* Drawing Canvas */}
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
        style={{
          ...canvasFormatStyle,
          cursor:
            tool === "pan" || spacePressed
              ? "grab"
              : tool === "text"
                ? "text"
                : tool === "select"
                  ? "default"
                  : "crosshair",
        }}
        className="relative min-h-0 min-w-0 flex-1 touch-none overflow-hidden select-none"
      >
        {/* World Transform Layer */}
        <div
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
            transformOrigin: "0 0",
          }}
          className="absolute inset-0 overflow-visible"
        >
          {/* Interactive Resizable Canvas Images & Scrapbook Clippings */}
          {cards
            .filter(
              (card) =>
                card.type === "note" ||
                (card.type === "image" && card.assetId),
            )
            .map((card) => (
              <CanvasInteractiveCard
                key={card.id}
                card={card}
                isSelected={selectedCardId === card.id}
                canEdit={canEditDoc && (tool === "select" || card.type === "note")}
                isDark={isDark}
                onSelect={() => {
                  setSelectedCardId(card.id);
                  setSelectedStrokeId(null);
                  setSelectedStrokeIds(new Set());
                }}
                onStartDrag={(e) => {
                  dragCardRef.current = {
                    cardId: card.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: card.x,
                    origY: card.y,
                  };
                }}
                onStartResize={(e, handle) => {
                  resizeCardRef.current = {
                    cardId: card.id,
                    handle,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: card.x,
                    origY: card.y,
                    origWidth: card.width,
                    origHeight: card.height,
                  };
                }}
                onUpdateCard={(patch) => handleUpdateCard(card.id, patch)}
                onDelete={() => handleDeleteImageCard(card.id)}
                onFocusNote={() => {
                  editingCardIdRef.current = card.id;
                }}
                onBlurNote={() => {
                  if (editingCardIdRef.current === card.id) {
                    editingCardIdRef.current = null;
                  }
                }}
                onContextMenu={(e) => {
                  if (isCompactViewport) return;
                  setContextMenu({
                    target: { kind: "image", card },
                    x: e.clientX,
                    y: e.clientY,
                  });
                }}
              />
            ))}

          {/* Vector Ink & Shapes Layer */}
          <svg
            data-sketch-svg="true"
            className="pointer-events-none absolute -left-[4000px] -top-[4000px] h-[8000px] w-[8000px] overflow-visible"
            viewBox="-4000 -4000 8000 8000"
          >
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
              }}
              onEraseStroke={(id) =>
                commitStrokes(strokesRef.current.filter((s) => s.id !== id))
              }
              onDoubleClickStroke={(stroke) => beginEditTextStroke(stroke)}
              onStartDragStroke={startDraggingStrokes}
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
                setSelectedStrokeId(stroke.id);
                setSelectedStrokeIds(new Set([stroke.id]));
                setContextMenu({
                  target: { kind: "stroke", stroke },
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
            />
          </svg>

          {/* Inline Text Box Input */}
          {editingText && (
            <textarea
              autoFocus
              value={editingText.value}
              onChange={(e) =>
                setEditingText({ ...editingText, value: e.target.value })
              }
              onBlur={commitTextAnnotation}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setEditingText(null);
                } else if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  commitTextAnnotation();
                }
              }}
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                left: editingText.x,
                top: editingText.y,
                color: editingText.color ?? strokeColor,
                fontSize: editingText.fontSize ?? fontSize,
              }}
              placeholder="Type note..."
              className={`${getSketchFontClass(editingText.fontFamily ?? fontFamily)} absolute z-30 min-h-[36px] min-w-[160px] resize-none rounded-lg border border-[var(--accent)] bg-[var(--surface)]/95 px-2.5 py-1.5 leading-snug shadow-lg focus:outline-none`}
            />
          )}
        </div>

        {/* Auto-Align Feedback Toast */}
        {autoAlignNotice && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1 text-xs font-medium text-[var(--foreground)] shadow-lg backdrop-blur-md">
            {autoAlignNotice}
          </div>
        )}

        {/* Floating Selection Action Pill (when Lasso / Select has items) */}
        {selectedStrokeIds.size > 0 && (
          <div
            data-sketchbook-ui="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1.5 shadow-xl backdrop-blur-md"
          >
            <span className="text-[11px] font-medium text-[var(--muted)]">
              {selectedStrokeIds.size} selected
            </span>
            <div className="h-4 w-px bg-[var(--border)]" />
            <div className="flex items-center gap-1">
              {QUICK_INK_COLORS.slice(0, 5).map((sw) => {
                const hex = isDark ? sw.dark : sw.light;
                return (
                  <button
                    key={sw.label}
                    type="button"
                    title={`Recolor ${sw.label}`}
                    onClick={() => handleRecolorSelection(hex)}
                    style={{ backgroundColor: hex }}
                    className="h-3.5 w-3.5 rounded-full transition-transform hover:scale-125"
                  />
                );
              })}
            </div>
            <div className="h-4 w-px bg-[var(--border)]" />
            <button
              type="button"
              onClick={handleDeleteSelection}
              title="Delete selected strokes"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-500 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        )}

        {/* Desktop Zoom Controls (hidden on mobile/tablet where two-finger pinch zoom is native; aligned top-right away from docks) */}
        <div
          data-sketchbook-ui="true"
          data-testid="sketch-desktop-zoom-hud"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute right-3 top-3 z-20 hidden items-center gap-0.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-1 text-xs shadow-lg backdrop-blur-md lg:flex"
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
            title="Reset zoom"
            onClick={() => applyViewport({ x: 24, y: 24, zoom: 1 })}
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
            title="Reset view"
            onClick={() => applyViewport({ x: 24, y: 24, zoom: 1 })}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <RemoteCursorsOverlay
          viewport={viewport}
          surface="sketchbook"
          canvasRef={canvasRef}
        />
      </div>

      {/* Adaptive Studio Dock */}
      <SketchbookToolbar
        tool={tool}
        onSelectTool={(t) => {
          setTool(t);
          if (t !== "select" && t !== "lasso") {
            setSelectedStrokeId(null);
            setSelectedStrokeIds(new Set());
            setSelectedCardId(null);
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
        fontFamily={fontFamily}
        onSelectFontFamily={setFontFamily}
        fontSize={fontSize}
        onSelectFontSize={setFontSize}
        dockStyle={dockStyle}
        onInsertImage={() => imageInputRef.current?.click()}
        onInsertClipping={(variant) => handleInsertClipping(variant)}
        compactOptionsMenu={renderSketchOptions}
        isDark={isDark}
      />
      </>
      )}

      {!isCompactViewport && contextMenu && (
        <SketchbookContextMenu
          target={contextMenu.target}
          x={contextMenu.x}
          y={contextMenu.y}
          template={canvasTemplate}
          hasClipboard={Boolean(clipboardStroke)}
          hasStrokes={strokes.length > 0}
          isDark={isDark}
          onClose={() => setContextMenu(null)}
          onAddTextAt={(x, y) => {
            setTool("text");
            setEditingText({ x, y, value: "", fontFamily, fontSize });
          }}
          onAddClippingAt={(x, y, variant) =>
            handleInsertClipping(variant, x, y)
          }
          onInsertImage={() => imageInputRef.current?.click()}
          onChangeTemplate={handleTemplateChange}
          onPasteAt={(x, y) => {
            if (!clipboardStroke) return;
            const bounds = getStrokeBounds(clipboardStroke);
            const moved = translateStroke(
              clipboardStroke,
              x - bounds.x,
              y - bounds.y,
            );
            const pasted: WorkbenchStroke = {
              ...moved,
              id: crypto.randomUUID(),
              seed: Math.floor(Math.random() * 100000),
            };
            commitStrokes([...strokesRef.current, pasted]);
            setSelectedStrokeId(pasted.id);
            setSelectedStrokeIds(new Set([pasted.id]));
          }}
          onExportSvg={handleExportSvg}
          onResetView={() => applyViewport({ x: 0, y: 0, zoom: 1 })}
          onClearCanvas={() => {
            setSelectedStrokeId(null);
            setSelectedStrokeIds(new Set());
            commitStrokes([]);
          }}
          onEditTextStroke={beginEditTextStroke}
          onAlignStrokeToShape={handleAlignExistingStroke}
          onCopyStroke={(stroke) => setClipboardStroke(stroke)}
          onDuplicateStroke={(stroke) => {
            const dup: WorkbenchStroke = {
              ...translateStroke(stroke, 24, 24),
              id: crypto.randomUUID(),
              seed: Math.floor(Math.random() * 100000),
            };
            commitStrokes([...strokesRef.current, dup]);
            setSelectedStrokeId(dup.id);
            setSelectedStrokeIds(new Set([dup.id]));
          }}
          onRecolorStroke={(strokeId, color) => {
            commitStrokes(
              strokesRef.current.map((s) =>
                s.id === strokeId ? { ...s, color } : s,
              ),
            );
          }}
          onBringStrokeToFront={(strokeId) => {
            const target = strokesRef.current.find((s) => s.id === strokeId);
            if (!target) return;
            commitStrokes([
              ...strokesRef.current.filter((s) => s.id !== strokeId),
              target,
            ]);
          }}
          onSendStrokeToBack={(strokeId) => {
            const target = strokesRef.current.find((s) => s.id === strokeId);
            if (!target) return;
            commitStrokes([
              target,
              ...strokesRef.current.filter((s) => s.id !== strokeId),
            ]);
          }}
          onDeleteStroke={(strokeId) => {
            if (selectedStrokeId === strokeId) setSelectedStrokeId(null);
            setSelectedStrokeIds((prev) => {
              const next = new Set(prev);
              next.delete(strokeId);
              return next;
            });
            commitStrokes(
              strokesRef.current.filter((s) => s.id !== strokeId),
            );
          }}
          onDeleteImage={handleDeleteImageCard}
        />
      )}
    </section>
  );
}

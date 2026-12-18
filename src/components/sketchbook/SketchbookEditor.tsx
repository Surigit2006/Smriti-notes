"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronRight,
  Download,
  FileText,
  LayoutGrid,
  MessageSquarePlus,
  Minus,
  Pencil,
  PenTool,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useOptionalCollab } from "@/components/collab/CollabContext";
import { CollabPresenceBar } from "@/components/collab/CollabPresenceBar";
import { RemoteCursorsOverlay } from "@/components/collab/RemoteCursorsOverlay";
import {
  applySketchbookDataToYDoc,
  extractSketchbookDataFromYDoc,
  patchDocMetaInYDoc,
  readDocMetaFromYDoc,
} from "@/lib/collab/crdtSchema";

import type {
  LocalFolder,
  LocalNote,
  SketchbookData,
  SketchbookPaperTemplate,
  WorkbenchCard,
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
  SketchLayer,
  type ResizeHandle,
} from "@/components/drawing/SketchLayer";
import {
  SketchbookContextMenu,
  type SketchbookContextMenuTarget,
} from "./SketchbookContextMenu";
import {
  QUICK_INK_COLORS,
  SketchbookToolbar,
  type SketchbookTool,
} from "./SketchbookToolbar";

interface SketchbookEditorProps {
  note: LocalNote;
  notes?: LocalNote[];
  folders?: LocalFolder[];
  onNoteChange: (
    noteId: string,
    changes: Partial<Omit<LocalNote, "id" | "createdAt">>,
  ) => void | Promise<void>;
  onOpenNoteById?: (noteId: string) => void;
}

const TEMPLATES: Array<{ id: SketchbookPaperTemplate; label: string }> = [
  { id: "grid", label: "Grid" },
  { id: "dotted", label: "Dotted" },
  { id: "ruled", label: "Ruled" },
  { id: "blank", label: "Blank" },
];

function getCanvasFormatBackground(
  template: SketchbookPaperTemplate,
  viewport: { x: number; y: number; zoom: number },
): React.CSSProperties {
  const z = Math.max(0.25, viewport.zoom);
  switch (template) {
    case "grid": {
      const size = 28 * z;
      return {
        backgroundColor: "var(--surface)",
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
        backgroundColor: "var(--surface)",
        backgroundImage: `radial-gradient(circle, color-mix(in srgb, var(--muted) 48%, transparent) ${dotRadius}px, transparent ${dotRadius}px)`,
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${viewport.x + size / 2}px ${viewport.y + size / 2}px`,
      };
    }
    case "ruled": {
      const lineGap = 32 * z;
      const lineStart = Math.max(1, lineGap - 1);
      return {
        backgroundColor: "var(--surface)",
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineStart}px, color-mix(in srgb, var(--border) 68%, transparent) ${lineStart}px, color-mix(in srgb, var(--border) 68%, transparent) ${lineGap}px)`,
        backgroundSize: `100% ${lineGap}px`,
        backgroundPosition: `0px ${viewport.y}px`,
      };
    }
    case "blank":
    default:
      return {
        backgroundColor: "var(--surface)",
      };
  }
}

function CanvasImageItem({
  card,
  canEdit,
  onDelete,
}: {
  card: WorkbenchCard;
  canEdit: boolean;
  onDelete: () => void;
}) {
  const { url } = useLocalAssetUrl(card.assetId || null);
  if (!url) return null;

  return (
    <div
      style={{
        left: card.x,
        top: card.y,
        width: card.width,
        height: card.height,
      }}
      className="group pointer-events-none absolute overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--background)] shadow-sm"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={card.title || "Sketchbook image"}
        draggable={false}
        className="h-full w-full object-contain select-none"
      />
      {canEdit && (
        <button
          type="button"
          data-sketchbook-ui="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onDelete}
          title="Remove image"
          aria-label="Remove image"
          className="pointer-events-auto absolute right-2 top-2 rounded-lg bg-[var(--surface)]/90 p-1.5 text-red-500 opacity-0 shadow-sm backdrop-blur-xs transition-opacity group-hover:opacity-100 hover:bg-red-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function isShapeTool(
  tool: SketchbookTool,
): tool is "rect" | "diamond" | "ellipse" | "arrow" | "line" {
  return (
    tool === "rect" ||
    tool === "diamond" ||
    tool === "ellipse" ||
    tool === "arrow" ||
    tool === "line"
  );
}

export default function SketchbookEditor({
  note,
  notes = [],
  onNoteChange,
  onOpenNoteById,
}: SketchbookEditorProps) {
  const settingsCtx = useOptionalSmritiSettings();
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
  const [tool, setTool] = useState<SketchbookTool>("pen");
  const [strokeColor, setStrokeColor] = useState("#2563eb");
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [crispShapes, setCrispShapes] = useState(false);
  const [stylusOnly, setStylusOnly] = useState(false);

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
  const titleInputRef = useRef<HTMLInputElement>(null);

  const viewportRef = useRef(viewport);
  const twoFingerTapRef = useRef(new TwoFingerTapTracker());
  const strokesRef = useRef(strokes);
  const cardsRef = useRef(cards);
  const canvasTemplateRef = useRef(canvasTemplate);
  const titleRef = useRef(
    isUntitledPlaceholder(note.title) ? "" : (note.title ?? ""),
  );
  const manualTitleRef = useRef(!isUntitledPlaceholder(note.title));
  const onNoteChangeRef = useRef(onNoteChange);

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
      layoutMode: "infinite",
      canvasTemplate: canvasTemplateRef.current,
      sheets: [],
      cards: cardsRef.current,
      strokes: strokesRef.current,
      viewport: viewportRef.current,
    };
    baseDataRef.current = next;
    return serializeSketchbookData(next);
  }, []);

  const flushSave = useCallback(() => {
    if (!pendingSaveRef.current) return;
    pendingSaveRef.current = false;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const serialized = buildSerializedData();
    let finalTitle = titleRef.current;
    if (!manualTitleRef.current && isUntitledPlaceholder(finalTitle)) {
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

    if (collabSketchBootstrappedRef.current !== note.id) {
      collabSketchBootstrappedRef.current = note.id;
      const yStrokes = ydoc.getMap("sketch-strokes");
      const yCards = ydoc.getMap("sketch-cards");
      if (
        !collab.hadServerCrdtState &&
        yStrokes.size === 0 &&
        yCards.size === 0
      ) {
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
      } else if (yStrokes.size > 0 || yCards.size > 0) {
        const extracted = extractSketchbookDataFromYDoc(
          ydoc,
          viewportRef.current,
          "notebook",
        );
        strokesRef.current = extracted.strokes;
        cardsRef.current = extracted.cards;
        setStrokes(extracted.strokes);
        setCards(extracted.cards);
        if (extracted.canvasTemplate) {
          canvasTemplateRef.current = extracted.canvasTemplate;
          setCanvasTemplate(extracted.canvasTemplate);
        }
        const meta = readDocMetaFromYDoc(ydoc);
        if (meta.title !== undefined && meta.title !== titleRef.current) {
          titleRef.current = meta.title;
          manualTitleRef.current = meta.title.trim().length > 0;
          setTitle(meta.title);
        }
      }
    }

    const handleAfterTx = (tx: unknown) => {
      const origin = (tx as { origin?: unknown })?.origin;
      if (origin !== "remote") return;
      const extracted = extractSketchbookDataFromYDoc(
        ydoc,
        viewportRef.current,
        "notebook",
      );
      strokesRef.current = extracted.strokes;
      cardsRef.current = extracted.cards;
      setStrokes(extracted.strokes);
      setCards(extracted.cards);
      if (extracted.canvasTemplate) {
        canvasTemplateRef.current = extracted.canvasTemplate;
        setCanvasTemplate(extracted.canvasTemplate);
      }
      const meta = readDocMetaFromYDoc(ydoc);
      if (meta.title !== undefined && meta.title !== titleRef.current) {
        titleRef.current = meta.title;
        manualTitleRef.current = meta.title.trim().length > 0;
        setTitle(meta.title);
      }
      void updateLocalNoteFromRemoteCollab(note.id, {
        ...(meta.title !== undefined ? { title: meta.title } : {}),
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
      if (recordHistory) {
        setUndoStack((prev) => [...prev.slice(-49), strokesRef.current]);
        setRedoStack([]);
      }
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      scheduleSave();
    },
    [scheduleSave, canEditDoc],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [strokesRef.current, ...prev]);
    strokesRef.current = previous;
    setStrokes(previous);
    setSelectedStrokeId(null);
    setSelectedStrokeIds(new Set());
    scheduleSave();
  }, [scheduleSave, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const [next, ...rest] = redoStack;
    setRedoStack(rest);
    setUndoStack((prev) => [...prev.slice(-49), strokesRef.current]);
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
          s.tool === "ellipse"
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
        fontFamily: "virgil",
        fontSize: strokeWidth === 2 ? 15 : strokeWidth === 7 ? 24 : 18,
      };
      commitStrokes([...strokesRef.current, created]);
    }
    setEditingText(null);
  }, [commitStrokes, editingText, strokeColor, strokeWidth]);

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
    const hitImage = [...cardsRef.current]
      .reverse()
      .find(
        (c) =>
          c.type === "image" &&
          c.assetId &&
          pt.x >= c.x &&
          pt.x <= c.x + c.width &&
          pt.y >= c.y &&
          pt.y <= c.y + c.height,
      );
    if (hitImage) {
      setContextMenu({
        target: { kind: "image", card: hitImage },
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
    if (tapMidpoint && touchTwoFingerContextMenu) {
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

    if (tool === "pen" || tool === "highlighter") {
      const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
      setActiveStroke({
        id: crypto.randomUUID(),
        points: [pt],
        pressures: e.pointerType === "pen" ? [pressure] : undefined,
        color: strokeColor,
        width: tool === "highlighter" ? strokeWidth * 4 : strokeWidth,
        tool,
      });
      return;
    }

    if (isShapeTool(tool)) {
      setActiveStroke({
        id: crypto.randomUUID(),
        points: [],
        color: strokeColor,
        width: strokeWidth,
        tool,
        x: pt.x,
        y: pt.y,
        endX: pt.x,
        endY: pt.y,
        roughness: crispShapes ? 0 : 1.35,
        seed: Math.floor(Math.random() * 100000),
      });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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
        setActiveStroke((prev) =>
          prev ? { ...prev, endX: pt.x, endY: pt.y } : null,
        );
      } else {
        const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
        setActiveStroke((prev) =>
          prev
            ? {
                ...prev,
                points: [...prev.points, pt],
                pressures: prev.pressures
                  ? [...prev.pressures, pressure]
                  : undefined,
              }
            : null,
        );
      }
    }
  };

  const handleCanvasPointerUp = () => {
    panStateRef.current = null;
    eraserLastPtRef.current = null;
    eraserSnapshotTakenRef.current = false;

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
      const finished = activeStroke;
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
    cardsRef.current = nextCards;
    setCards(nextCards);
    scheduleSave();
  };

  const handleDeleteImageCard = (cardId: string) => {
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
    () => getCanvasFormatBackground(canvasTemplate, viewport),
    [canvasTemplate, viewport],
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
      {/* Top Document Header */}
      <header
        data-sketchbook-ui="true"
        className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 backdrop-blur-md sm:px-5"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {breadcrumbs.length > 0 && (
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
                      <PenTool className="h-3 w-3 text-[var(--accent)]" />
                    ) : (
                      <FileText className="h-3 w-3" />
                    )}
                    <span className="max-w-[120px] truncate">
                      {ancestor.title?.trim() ||
                        (isWorkbenchSketchbook(ancestor)
                          ? "Untitled Workbench"
                          : isSketchbookNote(ancestor)
                            ? "Untitled Sketchbook"
                            : "Untitled Page")}
                    </span>
                  </button>
                  <ChevronRight className="h-3 w-3 opacity-60" />
                </span>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-2">
            <PenTool className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <input
              ref={titleInputRef}
              type="text"
              value={title}
              disabled={!canEditDoc}
              onChange={(e) => {
                const next = e.target.value;
                titleRef.current = next;
                manualTitleRef.current = next.trim().length > 0;
                setTitle(next);
                scheduleSave();
              }}
              aria-label="Sketchbook title"
              placeholder="Name this sketch..."
              className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-[var(--foreground)] placeholder:text-[var(--muted)] hover:border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none sm:text-base"
            />
            <button
              type="button"
              title="Rename sketch"
              aria-label="Rename sketch"
              onClick={() => {
                titleInputRef.current?.focus();
                titleInputRef.current?.select();
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Canvas Format, Collaborator Controls & Mode */}
        <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <CollabPresenceBar compact />

          {canCommentDoc && (
            <button
              type="button"
              data-testid="sketchbook-pin-comment-btn"
              onClick={() =>
                collab?.setRequestCanvasPinMode(!collab.requestCanvasPinMode)
              }
              title="Pin a comment on this sketch"
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                collab?.requestCanvasPinMode
                  ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--background)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
              }`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Pin</span>
            </button>
          )}

          {/* Canvas Format Selector */}
          <select
            value={canvasTemplate}
            disabled={!canEditDoc}
            onChange={(e) =>
              handleTemplateChange(e.target.value as SketchbookPaperTemplate)
            }
            aria-label="Canvas format"
            title="Canvas format"
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--foreground)] focus:outline-none"
          >
            {TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label}
              </option>
            ))}
          </select>

          {(!collab?.isPublic ||
            collab.publicAllowCopy ||
            collab.canManageSharingDoc) && (
            <button
              type="button"
              onClick={handleExportSvg}
              title="Export as SVG"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Export</span>
            </button>
          )}
        </div>
      </header>

      {/* Tablet-Style Ink Toolbar */}
      <SketchbookToolbar
        tool={tool}
        onSelectTool={(t) => {
          setTool(t);
          if (t !== "select" && t !== "lasso") {
            setSelectedStrokeId(null);
            setSelectedStrokeIds(new Set());
          }
        }}
        strokeColor={strokeColor}
        onSelectColor={setStrokeColor}
        strokeWidth={strokeWidth}
        onSelectWidth={setStrokeWidth}
        crispShapes={crispShapes}
        onToggleCrispShapes={() => setCrispShapes((c) => !c)}
        stylusOnly={stylusOnly}
        onToggleStylusOnly={() => setStylusOnly((s) => !s)}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onInsertImage={() => imageInputRef.current?.click()}
        isDark={isDark}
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
          {/* Inserted Canvas Images */}
          {cards
            .filter((card) => card.type === "image" && card.assetId)
            .map((card) => (
              <CanvasImageItem
                key={card.id}
                card={card}
                canEdit={tool === "select"}
                onDelete={() => handleDeleteImageCard(card.id)}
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
                fontSize: editingText.fontSize ?? 18,
              }}
              placeholder="Type note..."
              className="font-excalidraw-virgil absolute z-30 min-h-[36px] min-w-[160px] resize-none rounded-lg border border-[var(--accent)] bg-[var(--surface)]/95 px-2.5 py-1.5 leading-snug shadow-lg focus:outline-none"
            />
          )}
        </div>

        {/* Floating Selection Action Pill (when Lasso / Select has items) */}
        {selectedStrokeIds.size > 0 && (
          <div
            data-sketchbook-ui="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1.5 shadow-xl backdrop-blur-md"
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

        {/* Zoom Controls */}
        <div
          data-sketchbook-ui="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 right-3 z-30 flex items-center gap-0.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-1 text-xs shadow-lg backdrop-blur-md"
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

      {contextMenu && (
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
            setEditingText({ x, y, value: "" });
          }}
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

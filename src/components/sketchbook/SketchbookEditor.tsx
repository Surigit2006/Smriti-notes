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
  Columns2,
  Download,
  FileText,
  Folder,
  Infinity as InfinityIcon,
  LayoutGrid,
  Minus,
  PenTool,
  Plus,
  RotateCcw,
  Rows3,
  Trash2,
} from "lucide-react";

import type {
  LocalFolder,
  LocalNote,
  NoteKind,
  SketchbookData,
  SketchbookLayoutMode,
  SketchbookPaperTemplate,
  SketchbookSheet,
  WorkbenchStroke,
} from "@/database/dexie";
import { saveLocalAsset } from "@/database/assets";
import {
  createSketchbookSheet,
  DEFAULT_SHEET_WIDTH,
  getSheetRects,
  isSketchbookNote,
  isWorkbenchSketchbook,
  parseSketchbookData,
  serializeSketchbookData,
  SHEET_GAP,
} from "@/lib/sketchbookHelpers";
import { SubpagesMenuButton } from "@/components/notes/SubpagesMenuButton";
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
import { PaperSheet } from "@/components/drawing/PaperSheet";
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
  onCreateSubpage?: (
    parentId: string,
    title?: string,
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
  onSwitchToWorkbenchMode?: (note: LocalNote) => void;
}

const TEMPLATES: Array<{ id: SketchbookPaperTemplate; label: string }> = [
  { id: "blank", label: "Blank" },
  { id: "ruled", label: "Ruled" },
  { id: "grid", label: "Grid" },
  { id: "dotted", label: "Dotted" },
];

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
  folders = [],
  onNoteChange,
  onOpenNoteById,
  onCreateSubpage,
  onSwitchToWorkbenchMode,
}: SketchbookEditorProps) {
  const initialData = useMemo(
    () => parseSketchbookData(note.sketchbookData, "notebook"),
    // Only recompute on note switch; local state owns edits afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [note.id],
  );

  const [title, setTitle] = useState(note.title ?? "");
  const [layoutMode, setLayoutMode] = useState<SketchbookLayoutMode>(
    initialData.layoutMode,
  );
  const [sheets, setSheets] = useState<SketchbookSheet[]>(
    initialData.sheets.length > 0
      ? initialData.sheets
      : [createSketchbookSheet("grid")],
  );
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
  const [activeSheetId, setActiveSheetId] = useState<string | null>(
    initialData.sheets[0]?.id ?? null,
  );

  const [activeStroke, setActiveStroke] = useState<WorkbenchStroke | null>(null);
  const [lassoPath, setLassoPath] = useState<Point[] | null>(null);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingText, setEditingText] = useState<{
    x: number;
    y: number;
    value: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const didAutoCenterRef = useRef(false);

  const viewportRef = useRef(viewport);
  const strokesRef = useRef(strokes);
  const sheetsRef = useRef(sheets);
  const layoutModeRef = useRef(layoutMode);
  const titleRef = useRef(title);
  const onNoteChangeRef = useRef(onNoteChange);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);
  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);
  useEffect(() => {
    sheetsRef.current = sheets;
  }, [sheets]);
  useEffect(() => {
    layoutModeRef.current = layoutMode;
  }, [layoutMode]);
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
      layoutMode: layoutModeRef.current,
      sheets: sheetsRef.current,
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
    void onNoteChangeRef.current(note.id, {
      title: titleRef.current,
      kind: "sketchbook",
      sketchbookData: buildSerializedData(),
    });
  }, [buildSerializedData, note.id]);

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

  // Center initial sheet horizontally on first mount if viewport was untouched
  useEffect(() => {
    if (didAutoCenterRef.current) return;
    didAutoCenterRef.current = true;
    const el = canvasRef.current;
    if (!el) return;
    const vp = initialData.viewport;
    if (vp.x === 0 && vp.y === 0 && vp.zoom === 1 && layoutMode !== "infinite") {
      const rect = el.getBoundingClientRect();
      const totalWidth =
        layoutMode === "two-column" && sheets.length > 1
          ? DEFAULT_SHEET_WIDTH * 2 + SHEET_GAP
          : DEFAULT_SHEET_WIDTH;
      const fitZoom = Math.min(
        1,
        Math.max(0.35, (rect.width - 48) / Math.max(400, totalWidth)),
      );
      const centeredX = (rect.width - totalWidth * fitZoom) / 2;
      const nextVp = { x: centeredX, y: 24, zoom: fitZoom };
      viewportRef.current = nextVp;
      setViewport(nextVp);
    }
  }, [initialData.viewport, layoutMode, sheets.length]);

  const applyViewport = useCallback(
    (nextVp: { x: number; y: number; zoom: number }) => {
      viewportRef.current = nextVp;
      setViewport(nextVp);
      scheduleSave();
    },
    [scheduleSave],
  );

  const commitStrokes = useCallback(
    (nextStrokes: WorkbenchStroke[], recordHistory = true) => {
      if (recordHistory) {
        setUndoStack((prev) => [...prev.slice(-49), strokesRef.current]);
        setRedoStack([]);
      }
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      scheduleSave();
    },
    [scheduleSave],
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

  const commitTextAnnotation = useCallback(() => {
    if (!editingText) return;
    const trimmed = editingText.value.trim();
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

  const handleCanvasPointerDownCapture = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (e.pointerType !== "touch") return;
    if ((e.target as HTMLElement | null)?.closest("[data-sketchbook-ui]")) {
      return;
    }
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

    const pt = screenToWorld(e.clientX, e.clientY);

    // Activate whichever paper sheet the pointer is inside
    if (layoutModeRef.current !== "infinite") {
      const rects = getSheetRects(sheetsRef.current, layoutModeRef.current);
      const hitSheet = rects.find(
        (r) =>
          pt.x >= r.x &&
          pt.x <= r.x + r.sheet.width &&
          pt.y >= r.y &&
          pt.y <= r.y + r.sheet.height,
      );
      if (hitSheet) {
        setActiveSheetId(hitSheet.sheet.id);
      }
    }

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
      setEditingText({ x: pt.x, y: pt.y, value: "" });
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

    // Activate whichever paper sheet the pointer is inside
    if (layoutModeRef.current !== "infinite") {
      const rects = getSheetRects(sheetsRef.current, layoutModeRef.current);
      const hitSheet = rects.find(
        (r) =>
          pt.x >= r.x &&
          pt.x <= r.x + r.sheet.width &&
          pt.y >= r.y &&
          pt.y <= r.y + r.sheet.height,
      );
      if (hitSheet) {
        setActiveSheetId(hitSheet.sheet.id);
      }
    }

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

  const handleLayoutModeChange = (nextMode: SketchbookLayoutMode) => {
    layoutModeRef.current = nextMode;
    setLayoutMode(nextMode);
    if (nextMode !== "infinite" && sheetsRef.current.length === 0) {
      const initialSheet = [createSketchbookSheet("grid")];
      sheetsRef.current = initialSheet;
      setSheets(initialSheet);
      setActiveSheetId(initialSheet[0].id);
    }
    scheduleSave();
  };

  const handleAddSheet = (template?: SketchbookPaperTemplate) => {
    const lastTemplate =
      template ?? sheets[sheets.length - 1]?.template ?? "grid";
    const created = createSketchbookSheet(lastTemplate);
    const next = [...sheets, created];
    sheetsRef.current = next;
    setSheets(next);
    setActiveSheetId(created.id);
    if (layoutMode === "infinite") {
      layoutModeRef.current = "vertical";
      setLayoutMode("vertical");
    }
    scheduleSave();
  };

  const handleTemplateChange = (template: SketchbookPaperTemplate) => {
    const targetId = activeSheetId ?? sheets[0]?.id;
    if (!targetId) return;
    const next = sheets.map((s) =>
      s.id === targetId ? { ...s, template } : s,
    );
    sheetsRef.current = next;
    setSheets(next);
    scheduleSave();
  };

  const handleImageUpload = async (file: File) => {
    const asset = await saveLocalAsset(
      note.id,
      file,
      file.type || "image/png",
      file.name,
    );
    const created = createSketchbookSheet("blank", {
      backgroundAssetId: asset.id,
    });
    const next = [...sheetsRef.current, created];
    sheetsRef.current = next;
    setSheets(next);
    setActiveSheetId(created.id);
    if (layoutMode === "infinite") {
      layoutModeRef.current = "vertical";
      setLayoutMode("vertical");
    }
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

  const sheetRects = useMemo(
    () => getSheetRects(sheets, layoutMode),
    [sheets, layoutMode],
  );

  const activeSheet =
    sheets.find((s) => s.id === activeSheetId) ?? sheets[0] ?? null;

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

  const currentFolder = useMemo(() => {
    if (!note.folderId) return null;
    return folders.find((f) => f.id === note.folderId && !f.isTrashed) ?? null;
  }, [note.folderId, folders]);

  const addButtonPos = useMemo(() => {
    if (layoutMode === "infinite" || sheetRects.length === 0) return null;
    const maxY = Math.max(
      ...sheetRects.map((r) => r.y + r.sheet.height),
    );
    const maxX = Math.max(...sheetRects.map((r) => r.x + r.sheet.width));
    return { x: maxX / 2, y: maxY + 24 };
  }, [layoutMode, sheetRects]);

  return (
    <section
      ref={containerRef}
      className="relative flex h-full min-w-0 flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]"
    >
      {/* Top Document Header */}
      <header
        data-sketchbook-ui="true"
        className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 backdrop-blur-md sm:px-5"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {(currentFolder || breadcrumbs.length > 0) && (
            <nav
              aria-label="Page hierarchy"
              className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--muted)]"
            >
              {currentFolder && (
                <>
                  <span className="inline-flex items-center gap-1">
                    <Folder className="h-3 w-3" />
                    <span className="max-w-[120px] truncate">
                      {currentFolder.name}
                    </span>
                  </span>
                  <ChevronRight className="h-3 w-3 opacity-60" />
                </>
              )}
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
              type="text"
              value={title}
              onChange={(e) => {
                titleRef.current = e.target.value;
                setTitle(e.target.value);
                scheduleSave();
              }}
              placeholder="Untitled Sketchbook"
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none sm:text-base"
            />
          </div>
        </div>

        {/* Sheet Layout, Template & Mode Controls */}
        <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <SubpagesMenuButton
            parentId={note.id}
            notes={notes}
            onOpenNoteById={onOpenNoteById}
            onCreateSubpage={onCreateSubpage}
          />

          {/* Layout Switcher */}
          <div className="flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5">
            <button
              type="button"
              title="Single-column sheets"
              onClick={() => handleLayoutModeChange("vertical")}
              className={`rounded-md p-1 transition-colors ${
                layoutMode === "vertical"
                  ? "bg-[var(--active)] text-[var(--foreground)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <Rows3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Two-column spread"
              onClick={() => handleLayoutModeChange("two-column")}
              className={`rounded-md p-1 transition-colors ${
                layoutMode === "two-column"
                  ? "bg-[var(--active)] text-[var(--foreground)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Infinite canvas"
              onClick={() => handleLayoutModeChange("infinite")}
              className={`rounded-md p-1 transition-colors ${
                layoutMode === "infinite"
                  ? "bg-[var(--active)] text-[var(--foreground)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <InfinityIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Paper Template Selector */}
          {layoutMode !== "infinite" && activeSheet && (
            <select
              value={activeSheet.template}
              onChange={(e) =>
                handleTemplateChange(e.target.value as SketchbookPaperTemplate)
              }
              aria-label="Paper template"
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--foreground)] focus:outline-none"
            >
              {TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.label}
                </option>
              ))}
            </select>
          )}

          {layoutMode !== "infinite" && (
            <button
              type="button"
              onClick={() => handleAddSheet()}
              title="Add sheet"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium hover:bg-[var(--hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sheet</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportSvg}
            title="Export as SVG"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Export</span>
          </button>

          {onSwitchToWorkbenchMode && (
            <button
              type="button"
              onClick={() => {
                flushSave();
                onSwitchToWorkbenchMode({
                  ...note,
                  title: titleRef.current,
                  sketchbookData: buildSerializedData(),
                });
              }}
              title="Convert / open this Sketchbook in Workbench spatial mode"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Workbench Mode</span>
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
        onPointerCancelCapture={handleCanvasPointerEndCapture}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        style={{
          cursor:
            tool === "pan" || spacePressed
              ? "grab"
              : tool === "text"
                ? "text"
                : tool === "select"
                  ? "default"
                  : "crosshair",
        }}
        className="relative min-h-0 min-w-0 flex-1 touch-none overflow-hidden select-none bg-[color-mix(in_srgb,var(--foreground)_4%,var(--background))]"
      >
        {/* World Transform Layer */}
        <div
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
            transformOrigin: "0 0",
          }}
          className="absolute inset-0 overflow-visible"
        >
          {/* Paper Sheets */}
          {sheetRects.map(({ sheet, x, y, index }) => (
            <PaperSheet
              key={sheet.id}
              sheet={sheet}
              x={x}
              y={y}
              index={index}
              isActive={activeSheet?.id === sheet.id}
              onSelectSheet={() => setActiveSheetId(sheet.id)}
            />
          ))}

          {/* Add Sheet Button below sheets */}
          {addButtonPos && (
            <button
              type="button"
              data-sketchbook-ui="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => handleAddSheet()}
              style={{
                left: addButtonPos.x,
                top: addButtonPos.y,
                transform: "translateX(-50%)",
              }}
              className="absolute inline-flex items-center gap-1.5 rounded-full border border-dashed border-[var(--border)] bg-[var(--surface)]/90 px-4 py-2 text-xs font-medium text-[var(--muted)] shadow-sm transition-colors hover:border-[var(--accent)] hover:text-[var(--foreground)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Page
            </button>
          )}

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
              onSelectStroke={(id) => {
                setSelectedStrokeId(id);
                setSelectedStrokeIds(id ? new Set([id]) : new Set());
              }}
              onEraseStroke={(id) =>
                commitStrokes(strokesRef.current.filter((s) => s.id !== id))
              }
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
              onStrokeContextMenu={() => {}}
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
                color: strokeColor,
              }}
              placeholder="Type note..."
              className="font-excalidraw-virgil absolute z-30 min-h-[36px] min-w-[140px] resize-none rounded-lg border border-[var(--accent)] bg-[var(--surface)]/95 px-2.5 py-1.5 text-base shadow-lg focus:outline-none"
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
      </div>
    </section>
  );
}

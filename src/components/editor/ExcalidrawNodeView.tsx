"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  GripVertical,
  Loader2,
  Maximize2,
  Minimize2,
  PenTool,
  Trash2,
} from "lucide-react";
import "@excalidraw/excalidraw/index.css";

const Excalidraw = dynamic(
  () => import("@excalidraw/excalidraw").then((mod) => mod.Excalidraw),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[var(--background)] text-[var(--muted)]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[var(--accent)]" />
        <span className="text-xs">Loading Excalidraw...</span>
      </div>
    ),
  },
);

const emptySubscribe = () => () => {};

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function ExcalidrawNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
  editor,
  getPos,
}: NodeViewProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedElementsRef = useRef<string>(
    (node.attrs.elements as string) || "[]",
  );
  const pendingAttrsRef = useRef<Record<string, unknown> | null>(null);
  const updateAttributesRef = useRef(updateAttributes);
  const editorRef = useRef(editor);

  useEffect(() => {
    updateAttributesRef.current = updateAttributes;
    editorRef.current = editor;
  }, [updateAttributes, editor]);

  // Track app dark/light mode for Excalidraw theme
  useEffect(() => {
    const checkDark = () => {
      const root = document.documentElement;
      const hasDarkClass =
        root.classList.contains("dark") ||
        root.getAttribute("data-theme-mode") === "dark";
      const bg = getComputedStyle(root).getPropertyValue("--background").trim();
      if (hasDarkClass) {
        setIsDark(true);
      } else if (bg.startsWith("#")) {
        const hex = bg.replace("#", "");
        if (hex.length === 6) {
          const r = parseInt(hex.slice(0, 2), 16);
          const g = parseInt(hex.slice(2, 4), 16);
          const b = parseInt(hex.slice(4, 6), 16);
          const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          setIsDark(luminance < 0.5);
        }
      }
    };

    checkDark();

    const observer = new MutationObserver(checkDark);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingAttrsRef.current && !editorRef.current.isDestroyed) {
        const unsaved = pendingAttrsRef.current;
        pendingAttrsRef.current = null;
        updateAttributesRef.current(unsaved);
      }
    };
  }, []);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen]);

  const initialData = useMemo(() => {
    const elements = safeParseJson<readonly Record<string, unknown>[]>(
      node.attrs.elements,
      [],
    );
    const appState = safeParseJson<Record<string, unknown>>(
      node.attrs.appState,
      {},
    );
    const files = safeParseJson<Record<string, unknown>>(node.attrs.files, {});

    return {
      elements: elements as never,
      appState: {
        ...appState,
        collaborators: new Map(),
      } as never,
      files: files as never,
    };
    // Intentionally re-read when toggling fullscreen so the modal gets latest state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFullscreen]);

  const handleChange = useCallback(
    (
      elements: readonly unknown[],
      appState: { viewBackgroundColor?: string },
      files: Record<string, unknown>,
    ) => {
      const serializedElements = JSON.stringify(elements);
      if (serializedElements === lastSavedElementsRef.current) return;

      const nextAttrs = {
        elements: serializedElements,
        appState: JSON.stringify({
          viewBackgroundColor: appState.viewBackgroundColor,
        }),
        files: JSON.stringify(files || {}),
      };
      pendingAttrsRef.current = nextAttrs;

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        pendingAttrsRef.current = null;
        lastSavedElementsRef.current = serializedElements;
        updateAttributes(nextAttrs);
      }, 300);
    },
    [updateAttributes],
  );

  const handleSelect = () => {
    const pos = getPos();
    if (typeof pos === "number") {
      editor.commands.setNodeSelection(pos);
    }
  };

  const renderCanvas = (heightClass: string) => (
    <div
      className={`w-full ${heightClass}`}
      onKeyDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {isMounted && (
        <Excalidraw
          theme={isDark ? "dark" : "light"}
          initialData={initialData}
          onChange={handleChange}
          UIOptions={{
            canvasActions: {
              loadScene: false,
              saveToActiveFile: false,
            },
          }}
        />
      )}
    </div>
  );

  return (
    <NodeViewWrapper className="my-4 block w-full min-w-0 clear-both">
      <div
        onClick={(e) => {
          if (
            (e.target as HTMLElement).closest(
              "button, a, input, [data-drag-handle], .excalidraw",
            )
          ) {
            return;
          }
          handleSelect();
        }}
        className={`w-full min-w-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs transition-all ${
          selected
            ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--background)]"
            : ""
        }`}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 select-none sm:px-3">
          <div className="flex items-center gap-2">
            <div
              data-drag-handle
              title="Drag to move drawing"
              className="cursor-grab active:cursor-grabbing rounded p-1 text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </div>
            <PenTool className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="text-xs font-medium text-[var(--foreground)]">
              Excalidraw
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Open fullscreen"
              onClick={() => setIsFullscreen(true)}
              className="rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title="Delete drawing"
              onClick={deleteNode}
              className="rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-red-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Inline Excalidraw Canvas */}
        {!isFullscreen && renderCanvas("h-[280px] sm:h-[360px] md:h-[420px]")}
      </div>

      {/* Fullscreen Modal */}
      {isMounted &&
        isFullscreen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex flex-col bg-[var(--background)] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
            onKeyDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 sm:px-4">
              <div className="flex items-center gap-2">
                <PenTool className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-sm font-semibold text-[var(--foreground)]">
                  Excalidraw Canvas
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                title="Exit fullscreen (Esc)"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Done
              </button>
            </div>

            <div className="min-h-0 flex-1">{renderCanvas("h-full")}</div>
          </div>,
          document.body,
        )}
    </NodeViewWrapper>
  );
}

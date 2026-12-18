"use client";

import React, { useEffect } from "react";
import { MessageSquare, MousePointer2, X } from "lucide-react";
import { useOptionalCollab } from "./CollabContext";

interface RemoteCursorsOverlayProps {
  viewport: { x: number; y: number; zoom: number };
  surface: "sketchbook" | "workbench";
  canvasRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Renders live collaborator world-space cursors, interactive anchored canvas
 * comment pins, and one-click "Place Comment Pin" mode over Sketchbook & Workbench canvases.
 */
export function RemoteCursorsOverlay({
  viewport,
  surface,
  canvasRef,
}: RemoteCursorsOverlayProps) {
  const collab = useOptionalCollab();

  useEffect(() => {
    if (!collab?.requestCanvasPinMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        collab.setRequestCanvasPinMode(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [collab]);

  if (!collab) return null;

  const remoteUsers = (collab.snapshot?.remotePresence ?? []).filter(
    (u) => u.surface === surface && u.cursor,
  );

  const canvasPins = (collab.snapshot?.messages ?? []).filter(
    (m) =>
      !m.threadRootId &&
      !m.deletedAt &&
      m.status === "OPEN" &&
      (m.anchorType === "CANVAS_POINT" || m.anchorType === "CANVAS_CARD") &&
      typeof (m.anchorData as { worldX?: unknown } | null)?.worldX === "number" &&
      typeof (m.anchorData as { worldY?: unknown } | null)?.worldY === "number",
  );

  const handlePlacePinClick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!collab.requestCanvasPinMode) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const worldX = Math.round((e.clientX - rect.left - viewport.x) / viewport.zoom);
    const worldY = Math.round((e.clientY - rect.top - viewport.y) / viewport.zoom);

    collab.openThreadComposer("CANVAS_POINT", {
      worldX,
      worldY,
      surface,
    });
  };

  return (
    <>
      {/* Pin-placement interception layer when active */}
      {collab.requestCanvasPinMode && (
        <div
          onPointerDown={handlePlacePinClick}
          className="absolute inset-0 z-30 cursor-crosshair bg-[var(--accent)]/[0.03]"
        >
          <div className="pointer-events-auto mx-auto mt-3 flex w-fit items-center gap-2 rounded-full border border-[var(--accent)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--foreground)] shadow-lg">
            <MessageSquare className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>Click anywhere on the canvas to pin a comment</span>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                collab.setRequestCanvasPinMode(false);
              }}
              aria-label="Cancel comment pin placement"
              className="rounded-full p-0.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Anchored canvas comment pins */}
      {canvasPins.map((msg, idx) => {
        const anchor = msg.anchorData as {
          worldX: number;
          worldY: number;
          cardTitle?: string;
        };
        const screenX = anchor.worldX * viewport.zoom + viewport.x;
        const screenY = anchor.worldY * viewport.zoom + viewport.y;

        return (
          <button
            key={msg.id}
            type="button"
            data-testid={`canvas-comment-pin-${idx + 1}`}
            title={`${msg.authorName}: ${msg.body}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              collab.setChatTab("threads");
              collab.setChatOpen(true);
            }}
            style={{
              transform: `translate(${screenX}px, ${screenY}px) translate(-50%, -100%)`,
            }}
            className="absolute left-0 top-0 z-20 flex h-7 min-w-7 items-center justify-center gap-1 rounded-full rounded-bl-sm border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[var(--foreground)] shadow-md transition-transform hover:scale-105 hover:border-[var(--accent)]"
          >
            <MessageSquare className="h-3 w-3 text-[var(--accent)]" />
            <span>{idx + 1}</span>
          </button>
        );
      })}

      {/* Live remote collaborator pointers */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {remoteUsers.map((remote) => {
          if (!remote.cursor) return null;
          const screenX = remote.cursor.x * viewport.zoom + viewport.x;
          const screenY = remote.cursor.y * viewport.zoom + viewport.y;
          return (
            <div
              key={remote.clientId}
              data-testid={`remote-cursor-${remote.userId}`}
              style={{
                transform: `translate3d(${screenX}px, ${screenY}px, 0)`,
              }}
              className="absolute left-0 top-0 transition-transform duration-100 ease-out"
            >
              <MousePointer2
                className="h-4 w-4 -rotate-6 drop-shadow-sm"
                style={{ color: remote.color, fill: remote.color }}
              />
              <div
                style={{ backgroundColor: remote.color }}
                className="ml-3 -mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm"
              >
                <span>{remote.name}</span>
                {remote.tool && (
                  <span className="opacity-80">· {remote.tool}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

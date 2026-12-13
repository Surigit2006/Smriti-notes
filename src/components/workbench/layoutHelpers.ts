import type { WorkbenchCard } from "@/database/dexie";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function rectsOverlap(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

/**
 * Finds the nearest collision-free position to `preferredPos` by spiralling outward.
 */
export function findEmptyPosition(
  cards: WorkbenchCard[],
  width: number,
  height: number,
  preferredPos: { x: number; y: number },
  gap = 24,
): { x: number; y: number } {
  const candidate: Rect = {
    x: Math.round(preferredPos.x),
    y: Math.round(preferredPos.y),
    width,
    height,
  };

  const hasCollision = (r: Rect) => cards.some((c) => rectsOverlap(r, c, gap));
  if (!hasCollision(candidate)) {
    return { x: candidate.x, y: candidate.y };
  }

  const stepX = Math.max(48, Math.round((width + gap) * 0.5));
  const stepY = Math.max(48, Math.round((height + gap) * 0.5));

  for (let ring = 1; ring <= 16; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
        const test: Rect = {
          x: Math.round(preferredPos.x + dx * stepX),
          y: Math.round(preferredPos.y + dy * stepY),
          width,
          height,
        };
        if (!hasCollision(test)) {
          return { x: test.x, y: test.y };
        }
      }
    }
  }

  // Fallback offset if canvas is extremely dense
  return {
    x: Math.round(preferredPos.x + 36),
    y: Math.round(preferredPos.y + 36),
  };
}

/**
 * Arranges all cards into a clean, non-overlapping grid anchored near `anchor`.
 */
export function tidyUpCards(
  cards: WorkbenchCard[],
  anchor: { x: number; y: number },
  gap = 28,
  options?: { maxColumns?: number; centerOnAnchor?: boolean },
): WorkbenchCard[] {
  if (cards.length === 0) return cards;

  // Sort top-to-bottom, left-to-right so arrangement feels predictable
  const sorted = [...cards].sort((a, b) => {
    const rowDiff = Math.round(a.y / 120) - Math.round(b.y / 120);
    return rowDiff !== 0 ? rowDiff : a.x - b.x;
  });

  const maxCols = Math.max(1, options?.maxColumns ?? 5);
  const cols = Math.max(1, Math.min(maxCols, Math.ceil(Math.sqrt(sorted.length))));
  const positioned: WorkbenchCard[] = [];

  let cursorX = Math.round(anchor.x);
  let cursorY = Math.round(anchor.y);
  let rowMaxHeight = 0;

  sorted.forEach((card, index) => {
    if (index > 0 && index % cols === 0) {
      cursorX = Math.round(anchor.x);
      cursorY += rowMaxHeight + gap;
      rowMaxHeight = 0;
    }

    positioned.push({
      ...card,
      x: cursorX,
      y: cursorY,
    });

    cursorX += card.width + gap;
    rowMaxHeight = Math.max(rowMaxHeight, card.height);
  });

  if (options?.centerOnAnchor && positioned.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of positioned) {
      minX = Math.min(minX, c.x);
      minY = Math.min(minY, c.y);
      maxX = Math.max(maxX, c.x + c.width);
      maxY = Math.max(maxY, c.y + c.height);
    }
    const offsetX = Math.round(anchor.x - (minX + maxX) / 2);
    const offsetY = Math.round(anchor.y - (minY + maxY) / 2);
    return positioned.map((c) => ({
      ...c,
      x: c.x + offsetX,
      y: c.y + offsetY,
    }));
  }

  return positioned;
}

/**
 * Clamps default new-card dimensions so cards fit comfortably on compact screens.
 */
export function clampCardDimensions(
  width: number,
  height: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom = 1,
): { width: number; height: number } {
  if (canvasWidth <= 0 || canvasHeight <= 0) {
    return { width, height };
  }
  const safeZoom = Math.max(0.25, zoom);
  const maxW = Math.max(160, Math.floor(canvasWidth / safeZoom - 36));
  const maxH = Math.max(120, Math.floor(canvasHeight / safeZoom - 120));
  return {
    width: Math.min(width, maxW),
    height: Math.min(height, maxH),
  };
}

export function getNextZIndex(cards: WorkbenchCard[]): number {
  let max = 1;
  for (const c of cards) {
    if (typeof c.zIndex === "number" && c.zIndex > max) {
      max = c.zIndex;
    }
  }
  return max + 1;
}

/**
 * Produces a clean human-readable title for video/audio/web links instead of showing raw URLs.
 */
export function deriveMediaTitle(
  rawUrl: string,
  customTitle?: string,
  category?: "video" | "audio" | "image" | "link",
): string {
  const trimmedCustom = customTitle?.trim();
  if (trimmedCustom) return trimmedCustom;

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, "");

    if (host.includes("youtube.com") || host === "youtu.be") {
      return "YouTube Video";
    }
    if (host.includes("vimeo.com")) {
      return "Vimeo Video";
    }

    const lastSegment = parsed.pathname.split("/").filter(Boolean).pop();
    if (lastSegment) {
      const decoded = decodeURIComponent(lastSegment).replace(/\.[^.]+$/, "");
      const cleaned = decoded.replace(/[-_]+/g, " ").trim();
      if (cleaned) return cleaned;
    }

    if (category === "audio") return `Audio · ${host}`;
    if (category === "video") return `Video · ${host}`;
    return host;
  } catch {
    return category === "audio"
      ? "Audio Track"
      : category === "video"
        ? "Video Clip"
        : "Web Clipping";
  }
}

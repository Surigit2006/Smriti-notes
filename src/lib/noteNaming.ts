import type { LocalNote, SketchbookMode } from "@/database/dexie";
import {
  isSketchbookNote,
  isWorkbenchSketchbook,
  parseSketchbookData,
} from "./sketchbookHelpers";

const UNTITLED_PLACEHOLDERS = new Set([
  "",
  "untitled",
  "untitled page",
  "untitled subpage",
  "untitled sketchbook",
  "untitled workbench",
]);

const GENERIC_CARD_TITLES = new Set([
  "",
  "sticky note",
  "untitled",
  "untitled page",
  "file",
  "image",
]);

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function truncateCleanTitle(raw: string, max = 56): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(max * 0.55)) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced.trim();
}

export function isUntitledPlaceholder(title: string | null | undefined): boolean {
  return UNTITLED_PLACEHOLDERS.has((title ?? "").trim().toLowerCase());
}

export function hasRichTextContent(html: string | null | undefined): boolean {
  if (!html) return false;
  if (
    /<(?:img|table|hr|iframe|video|audio)\b|data-type="(?:excalidraw|media-embed|bookmark-card|page-block|page-link|resizable-image)"/i.test(
      html,
    )
  ) {
    return true;
  }
  const plain = decodeEntities(html.replace(/<[^>]+>/g, " ")).trim();
  return plain.length > 0;
}

/**
 * Extracts a concise single-line title from HTML editor content (or block fallback label for media-only notes).
 */
export function deriveTitleFromNoteContent(
  html: string | null | undefined,
): string {
  if (!html) return "";

  const tokenized = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|h[1-6]|li|blockquote|pre|div|tr)>/gi, "\n");
  const withoutTags = decodeEntities(tokenized.replace(/<[^>]+>/g, " "));
  const lines = withoutTags
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (lines.length > 0) {
    return truncateCleanTitle(lines[0], 56);
  }

  if (/data-type="excalidraw"/i.test(html)) return "Drawing";
  if (/<table\b/i.test(html)) return "Table";
  if (/<img\b|data-type="resizable-image"/i.test(html)) return "Image";
  if (/data-type="media-embed"|<iframe\b/i.test(html)) return "Media";
  if (/data-type="bookmark-card"/i.test(html)) return "Bookmark";
  if (/data-type="page-block"/i.test(html)) return "Nested Page";
  if (/<hr\b/i.test(html)) return "Note";

  return "";
}

function formatCompactSketchTimestamp(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return safeDate.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Derives a human-readable title for a Sketchbook or Workboard from canvas text,
 * card titles/contents, or template + timestamp when non-empty drawings exist.
 */
export function deriveTitleFromSketchbook(
  sketchbookDataJson: string | undefined,
  mode: SketchbookMode = "notebook",
  fallbackIso?: string,
): string {
  const data = parseSketchbookData(sketchbookDataJson, mode);

  if (mode === "workbench") {
    for (const card of data.cards) {
      const cardTitle = card.title?.trim() ?? "";
      if (cardTitle && !GENERIC_CARD_TITLES.has(cardTitle.toLowerCase())) {
        return truncateCleanTitle(cardTitle, 48);
      }
      const firstLine = (card.content ?? "").split(/\n+/)[0]?.trim() ?? "";
      if (firstLine) {
        return truncateCleanTitle(firstLine, 48);
      }
      if (card.fileName?.trim()) {
        return truncateCleanTitle(card.fileName.replace(/\.[^.]+$/, ""), 48);
      }
    }

    for (const stroke of data.strokes) {
      if (stroke.tool === "text" && stroke.text?.trim()) {
        const line = stroke.text.split(/\n+/)[0]?.trim() ?? "";
        if (line) return truncateCleanTitle(line, 48);
      }
    }

    if (data.cards.length > 0 || data.strokes.length > 0) {
      return `Board · ${formatCompactSketchTimestamp(fallbackIso)}`;
    }
    return "";
  }

  for (const stroke of data.strokes) {
    if (stroke.tool === "text" && stroke.text?.trim()) {
      const line = stroke.text.split(/\n+/)[0]?.trim() ?? "";
      if (line) return truncateCleanTitle(line, 48);
    }
  }

  for (const card of data.cards) {
    const label =
      card.title?.trim() || card.fileName?.replace(/\.[^.]+$/, "").trim() || "";
    if (label && !GENERIC_CARD_TITLES.has(label.toLowerCase())) {
      return truncateCleanTitle(label, 48);
    }
  }

  const hasLegacyContent = data.sheets.some((s) => Boolean(s.backgroundAssetId));
  if (data.strokes.length > 0 || data.cards.length > 0 || hasLegacyContent) {
    const tpl = data.canvasTemplate ?? "grid";
    const prefix =
      tpl === "dotted"
        ? "Dot Sketch"
        : tpl === "ruled"
          ? "Ruled Sketch"
          : tpl === "grid"
            ? "Grid Sketch"
            : "Sketch";
    return `${prefix} · ${formatCompactSketchTimestamp(fallbackIso)}`;
  }

  return "";
}

export function extractConnectedPageIds(
  html: string | null | undefined,
): string[] {
  if (!html) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  const re = /data-page-id="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const id = match[1]?.trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export function hasNoteData(
  note: Pick<LocalNote, "kind" | "content" | "sketchbookData" | "icon" | "cover">,
): boolean {
  if (note.icon || note.cover) {
    return true;
  }
  if (isSketchbookNote(note)) {
    const mode: SketchbookMode = isWorkbenchSketchbook(note)
      ? "workbench"
      : "notebook";
    const data = parseSketchbookData(note.sketchbookData, mode);
    if (data.cards.length > 0 || data.strokes.length > 0) {
      return true;
    }
    if (data.sheets.some((sheet) => Boolean(sheet.backgroundAssetId))) {
      return true;
    }
    return hasRichTextContent(note.content);
  }

  return hasRichTextContent(note.content);
}

/**
 * True strictly when a note has an untitled placeholder (or empty title) AND zero stored data.
 * Named pages without data intentionally return false so user-named empty pages are preserved.
 */
export function isEmptyUntitledNote(
  note: Pick<LocalNote, "title" | "kind" | "content" | "sketchbookData" | "icon" | "cover">,
): boolean {
  if (!isUntitledPlaceholder(note.title)) return false;
  return !hasNoteData(note);
}

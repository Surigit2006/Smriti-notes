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
  "untitled sketch page",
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

export function truncateCleanTitle(
  raw: string,
  maxChars = 48,
  maxWords = 5,
): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const words = clean.split(" ").filter(Boolean);
  const wordCapped =
    maxWords > 0 && words.length > maxWords
      ? words.slice(0, maxWords).join(" ")
      : clean;
  if (wordCapped.length <= maxChars) return wordCapped;
  const sliced = wordCapped.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxChars * 0.55)) {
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
    /<(?:img|table|hr|iframe|video|audio)\b|data-(?:type="(?:excalidraw|media-embed|bookmark-card|page-block|page-link|resizable-image|callout|toggle|columns|toc)"|math-block|math-inline|file-attachment|callout-block|toggle-block|columns-block|toc-block)/i.test(
      html,
    )
  ) {
    return true;
  }
  const plain = decodeEntities(html.replace(/<[^>]+>/g, " ")).trim();
  return plain.length > 0;
}

const GENERIC_SECTION_LABELS = new Set([
  "abstract",
  "introduction",
  "intro",
  "summary",
  "overview",
  "background",
  "conclusion",
  "conclusions",
  "discussion",
  "method",
  "methods",
  "methodology",
  "results",
  "notes",
  "note",
  "description",
  "details",
  "context",
]);

const TITLE_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "because",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "each",
  "for",
  "from",
  "get",
  "gets",
  "had",
  "has",
  "have",
  "here",
  "how",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "may",
  "might",
  "more",
  "most",
  "must",
  "need",
  "no",
  "not",
  "now",
  "of",
  "on",
  "only",
  "or",
  "our",
  "out",
  "over",
  "paper",
  "part",
  "section",
  "should",
  "so",
  "some",
  "such",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "to",
  "under",
  "up",
  "use",
  "used",
  "using",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "will",
  "with",
  "would",
  "you",
  "your",
  "about",
  "discusses",
  "describes",
  "presents",
  "provides",
  "explains",
  "introduces",
  "covers",
  "shows",
  "transitions",
  "focuses",
]);

const LEADING_PREAMBLE_PATTERNS = [
  /^(?:abstract|summary|overview|introduction|background|conclusion|notes?|details)\s*[:\-–—]\s*/i,
  /^(?:the|this)\s+(?:paper|article|document|doc|section|note|guide|report|proposal)\s+(?:discusses|describes|presents|provides|explains|introduces|covers|focuses\s+on|outlines|examines|explores|proposes)\s+/i,
  /^(?:in\s+this\s+(?:section|paper|document|note|guide)\s*,?\s*(?:we|i)\s+(?:will\s+)?(?:discuss|describe|cover|present|outline|examine|explore)?\s*)/i,
  /^(?:here\s+(?:is|are)\s+(?:the|a|an|some)\s+)/i,
];

function stripHtmlBlockText(fragmentHtml: string): string {
  const spacedTags = fragmentHtml
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|h[1-6]|li|blockquote|pre|div|tr)>/gi, "\n")
    .replace(/<\/(?:strong|b|em|span|td|th)>(?=[A-Za-z0-9])/gi, " ");
  return decodeEntities(spacedTags.replace(/<[^>]+>/g, " "))
    .replace(
      /\b(Abstract|Introduction|Summary|Overview|Background|Conclusion|Methods?)(?=[A-Z][a-z])/g,
      "$1\n",
    );
}

function cleanPreamble(rawLine: string): string {
  let line = rawLine.replace(/\s+/g, " ").trim();
  for (const pattern of LEADING_PREAMBLE_PATTERNS) {
    const stripped = line.replace(pattern, "").trim();
    if (stripped.length >= 4) {
      line = stripped;
    }
  }
  return line;
}

function extractSalientPhrase(text: string, maxWords = 5, maxChars = 48): string {
  const cleaned = cleanPreamble(text)
    .replace(/["""'()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";

  const rawWords = cleaned
    .split(/\s+/)
    .map((w) => w.replace(/^[,.:;!?]+|[,.:;!?]+$/g, ""))
    .filter(Boolean);

  if (rawWords.length === 0) return "";
  if (rawWords.length <= maxWords && cleaned.length <= maxChars) {
    return truncateCleanTitle(rawWords.join(" "), maxChars, maxWords);
  }

  // Filter out pure stopwords if enough content words exist, preserving original reading order.
  const scored = rawWords.map((word, index) => {
    const lower = word.toLowerCase();
    const isStop = TITLE_STOPWORDS.has(lower);
    let score = isStop ? -5 : 4;
    if (!isStop && index < 4) score += 2.5;
    if (/^[A-Z]{2,}[0-9]*$/.test(word)) score += 3; // Acronyms: DB, API, Q4
    else if (index > 0 && /^[A-Z]/.test(word)) score += 2.2; // Proper nouns / names
    if (word.includes("-") || word.includes("/")) score += 1.5;
    if (word.length >= 6) score += 1.2;
    else if (word.length <= 2 && !/^[A-Z0-9]{2}$/.test(word)) score -= 1;
    // Slight recency decay so earlier core subject phrases stay anchored.
    score -= index * 0.15;
    return { word, index, score, isStop };
  });

  const nonStop = scored.filter((item) => !item.isStop);
  if (nonStop.length === 0) {
    return truncateCleanTitle(rawWords.join(" "), maxChars, maxWords);
  }

  // Keep original reading order of the top scored keywords (limit cleanly to maxWords).
  const chosenIndices = new Set(
    [...nonStop]
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, maxWords)
      .map((item) => item.index),
  );

  // If the very first word wasn't chosen and has decent meaning or completes a proper pair (e.g. "Project Alpha"), keep adjacent pair.
  const ordered = scored
    .filter((item) => chosenIndices.has(item.index))
    .sort((a, b) => a.index - b.index)
    .map((item) => item.word);

  const result = truncateCleanTitle(ordered.join(" "), maxChars, maxWords);
  return result ? result.charAt(0).toUpperCase() + result.slice(1) : "";
}

/**
 * Extracts a concise, high-signal title from HTML editor content (preferring headings
 * and key topic words over naive raw prefixes, with media fallbacks).
 */
export function deriveTitleFromNoteContent(
  html: string | null | undefined,
): string {
  if (!html) return "";

  // 1. Prefer an explicit short non-generic heading when present near the top.
  const headingMatches = [...html.matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi)];
  for (const match of headingMatches.slice(0, 3)) {
    const headingText = stripHtmlBlockText(match[1] ?? "")
      .replace(/\s+/g, " ")
      .trim();
    if (!headingText) continue;
    const words = headingText.split(/\s+/).filter(Boolean);
    if (
      headingMatches.length > 1 &&
      GENERIC_SECTION_LABELS.has(headingText.toLowerCase())
    ) {
      continue;
    }
    if (words.length <= 6 && headingText.length <= 52) {
      return truncateCleanTitle(headingText, 48, 5);
    }
    const condensed = extractSalientPhrase(headingText, 5, 48);
    if (condensed) return condensed;
  }

  const lines = stripHtmlBlockText(html)
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (lines.length > 0) {
    // Skip standalone generic boilerplate labels like "Abstract" when richer content follows.
    const substantive =
      lines.find(
        (line, idx) =>
          !(idx < lines.length - 1 && GENERIC_SECTION_LABELS.has(line.toLowerCase())),
      ) ?? lines[0];
    const phrase = extractSalientPhrase(substantive, 5, 48);
    if (phrase) return phrase;
    return truncateCleanTitle(substantive, 48, 5);
  }

  if (/data-type="excalidraw"/i.test(html)) return "Drawing";
  if (/<table\b/i.test(html)) return "Table";
  if (/<img\b|data-type="resizable-image"/i.test(html)) return "Image";
  if (/data-type="media-embed"|<iframe\b/i.test(html)) return "Media";
  if (/data-type="bookmark-card"/i.test(html)) return "Bookmark";
  if (/data-type="page-block"/i.test(html)) return "Subpage";
  if (/data-file-attachment\b/i.test(html)) return "Attachment";
  if (/data-math-(?:block|inline)\b/i.test(html)) return "Equation";
  if (/data-callout-block\b/i.test(html)) return "Callout";
  if (/data-toggle-block\b/i.test(html)) return "Toggle";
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

import compactEmojis from "emojibase-data/en/compact.json";
import emojibaseShortcodes from "emojibase-data/en/shortcodes/emojibase.json";

export interface EmojiEntry {
  unicode: string;
  label: string;
  shortcodes: string[];
  tags: string[];
  group: number;
  searchText: string;
}

export const EMOJI_CATEGORIES: Array<{
  id: number;
  label: string;
  icon: string;
}> = [
  { id: -1, label: "All", icon: "✨" },
  { id: 0, label: "Smileys", icon: "😀" },
  { id: 1, label: "People", icon: "👋" },
  { id: 3, label: "Nature", icon: "🌿" },
  { id: 4, label: "Food", icon: "☕" },
  { id: 5, label: "Travel", icon: "🚀" },
  { id: 6, label: "Activities", icon: "🎯" },
  { id: 7, label: "Objects", icon: "💡" },
  { id: 8, label: "Symbols", icon: "✅" },
];

const RECENT_KEY = "smriti-recent-emojis-v1";
const MAX_RECENT = 18;

let cachedEntries: EmojiEntry[] | null = null;

export function getAllEmojis(): EmojiEntry[] {
  if (cachedEntries) return cachedEntries;

  const shortcodeMap = emojibaseShortcodes as Record<string, string | string[]>;
  const list: EmojiEntry[] = [];

  for (const raw of compactEmojis as Array<{
    hexcode: string;
    label: string;
    unicode: string;
    group?: number;
    tags?: string[];
  }>) {
    // Skip component modifiers & regional flags (group 2/9) so grids stay crisp
    if (typeof raw.group !== "number" || raw.group === 2 || raw.group === 9) {
      continue;
    }
    if (!raw.unicode || !raw.label) continue;

    const scRaw = shortcodeMap[raw.hexcode];
    const shortcodes = Array.isArray(scRaw)
      ? scRaw
      : typeof scRaw === "string"
        ? [scRaw]
        : [];
    const tags = Array.isArray(raw.tags) ? raw.tags : [];
    const searchText = [raw.label, ...shortcodes, ...tags]
      .join(" ")
      .toLowerCase();

    list.push({
      unicode: raw.unicode,
      label: raw.label,
      shortcodes,
      tags,
      group: raw.group,
      searchText,
    });
  }

  cachedEntries = list;
  return cachedEntries;
}

export function searchEmojis(
  query: string,
  categoryId = -1,
  limit = 160,
): EmojiEntry[] {
  const all = getAllEmojis();
  const normalized = query.trim().toLowerCase().replace(/^:/, "");
  const out: EmojiEntry[] = [];

  for (const entry of all) {
    if (categoryId !== -1 && entry.group !== categoryId) continue;
    if (normalized && !entry.searchText.includes(normalized)) continue;
    out.push(entry);
    if (out.length >= limit) break;
  }

  if (normalized) {
    out.sort((a, b) => {
      const aExact = a.shortcodes.some((s) => s.startsWith(normalized)) ? 0 : 1;
      const bExact = b.shortcodes.some((s) => s.startsWith(normalized)) ? 0 : 1;
      return aExact - bExact;
    });
  }

  return out;
}

export function getRecentEmojis(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentEmoji(unicode: string): void {
  if (typeof window === "undefined" || !unicode) return;
  try {
    const current = getRecentEmojis().filter((item) => item !== unicode);
    const next = [unicode, ...current].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function pickRandomEmoji(): string {
  const all = getAllEmojis();
  if (all.length === 0) return "📝";
  return all[Math.floor(Math.random() * all.length)]!.unicode;
}

import type { SketchbookPaperTemplate } from "@/database/dexie";

export type TopbarMode = "tools" | "clean";
export type EditorMenuStyle = "studio" | "radial" | "command" | "notion";
export type PageIndicatorPlacement =
  | "topbar"
  | "page-left"
  | "page-right"
  | "hidden";
export type OutlinePosition = "right" | "left" | "hidden";
export type EditorFontStyle = "sans" | "serif" | "mono";

export interface SmritiSettings {
  topbarMode: TopbarMode;
  blockMenuStyle: EditorMenuStyle;
  selectionMenuStyle: EditorMenuStyle;
  pageIndicatorPlacement: PageIndicatorPlacement;
  outlinePosition: OutlinePosition;
  editorFont: EditorFontStyle;
  smallText: boolean;
  fullWidth: boolean;
  showItemCounts: boolean;
  showOfflineIndicator: boolean;
  defaultSketchTemplate: SketchbookPaperTemplate;
  workbenchShowGrid: boolean;
  touchTwoFingerContextMenu: boolean;
}

export const SETTINGS_STORAGE_KEY = "smriti-settings-v1";

export const DEFAULT_SMRITI_SETTINGS: SmritiSettings = {
  topbarMode: "tools",
  blockMenuStyle: "studio",
  selectionMenuStyle: "studio",
  pageIndicatorPlacement: "topbar",
  outlinePosition: "right",
  editorFont: "sans",
  smallText: false,
  fullWidth: false,
  showItemCounts: false,
  showOfflineIndicator: true,
  defaultSketchTemplate: "grid",
  workbenchShowGrid: true,
  touchTwoFingerContextMenu: true,
};

const VALID_TOPBAR_MODES = new Set<TopbarMode>(["tools", "clean"]);
const VALID_MENU_STYLES = new Set<EditorMenuStyle>([
  "studio",
  "radial",
  "command",
  "notion",
]);
const VALID_PLACEMENTS = new Set<PageIndicatorPlacement>([
  "topbar",
  "page-left",
  "page-right",
  "hidden",
]);
const VALID_OUTLINES = new Set<OutlinePosition>(["right", "left", "hidden"]);
const VALID_FONTS = new Set<EditorFontStyle>(["sans", "serif", "mono"]);
const VALID_TEMPLATES = new Set<SketchbookPaperTemplate>([
  "grid",
  "dotted",
  "ruled",
  "blank",
]);

export function parseStoredSettings(raw: string | null): SmritiSettings {
  if (!raw) return { ...DEFAULT_SMRITI_SETTINGS };

  try {
    const parsed = JSON.parse(raw) as
      | (Partial<SmritiSettings> & { menuStyle?: EditorMenuStyle })
      | null;
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_SMRITI_SETTINGS };
    }

    const legacyMenuStyle =
      parsed.menuStyle && VALID_MENU_STYLES.has(parsed.menuStyle)
        ? parsed.menuStyle
        : undefined;

    return {
      topbarMode:
        parsed.topbarMode && VALID_TOPBAR_MODES.has(parsed.topbarMode)
          ? parsed.topbarMode
          : DEFAULT_SMRITI_SETTINGS.topbarMode,
      blockMenuStyle:
        parsed.blockMenuStyle && VALID_MENU_STYLES.has(parsed.blockMenuStyle)
          ? parsed.blockMenuStyle
          : (legacyMenuStyle ?? DEFAULT_SMRITI_SETTINGS.blockMenuStyle),
      selectionMenuStyle:
        parsed.selectionMenuStyle &&
        VALID_MENU_STYLES.has(parsed.selectionMenuStyle)
          ? parsed.selectionMenuStyle
          : (legacyMenuStyle ?? DEFAULT_SMRITI_SETTINGS.selectionMenuStyle),
      pageIndicatorPlacement:
        parsed.pageIndicatorPlacement &&
        VALID_PLACEMENTS.has(parsed.pageIndicatorPlacement)
          ? parsed.pageIndicatorPlacement
          : DEFAULT_SMRITI_SETTINGS.pageIndicatorPlacement,
      outlinePosition:
        parsed.outlinePosition && VALID_OUTLINES.has(parsed.outlinePosition)
          ? parsed.outlinePosition
          : DEFAULT_SMRITI_SETTINGS.outlinePosition,
      editorFont:
        parsed.editorFont && VALID_FONTS.has(parsed.editorFont)
          ? parsed.editorFont
          : DEFAULT_SMRITI_SETTINGS.editorFont,
      smallText:
        typeof parsed.smallText === "boolean"
          ? parsed.smallText
          : DEFAULT_SMRITI_SETTINGS.smallText,
      fullWidth:
        typeof parsed.fullWidth === "boolean"
          ? parsed.fullWidth
          : DEFAULT_SMRITI_SETTINGS.fullWidth,
      showItemCounts:
        typeof parsed.showItemCounts === "boolean"
          ? parsed.showItemCounts
          : DEFAULT_SMRITI_SETTINGS.showItemCounts,
      showOfflineIndicator:
        typeof parsed.showOfflineIndicator === "boolean"
          ? parsed.showOfflineIndicator
          : DEFAULT_SMRITI_SETTINGS.showOfflineIndicator,
      defaultSketchTemplate:
        parsed.defaultSketchTemplate &&
        VALID_TEMPLATES.has(parsed.defaultSketchTemplate)
          ? parsed.defaultSketchTemplate
          : DEFAULT_SMRITI_SETTINGS.defaultSketchTemplate,
      workbenchShowGrid:
        typeof parsed.workbenchShowGrid === "boolean"
          ? parsed.workbenchShowGrid
          : DEFAULT_SMRITI_SETTINGS.workbenchShowGrid,
      touchTwoFingerContextMenu:
        typeof parsed.touchTwoFingerContextMenu === "boolean"
          ? parsed.touchTwoFingerContextMenu
          : DEFAULT_SMRITI_SETTINGS.touchTwoFingerContextMenu,
    };
  } catch {
    return { ...DEFAULT_SMRITI_SETTINGS };
  }
}

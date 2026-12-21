import { describe, expect, it } from "vitest";

import {
  DEFAULT_SMRITI_SETTINGS,
  parseStoredSettings,
} from "@/settings/types";
import {
  SYSTEM_DARK_THEME_ID,
  SYSTEM_LIGHT_THEME_ID,
  SYSTEM_THEME_ID,
  defaultThemeId,
  getThemeById,
} from "@/themes/themes";
import { belongsToWorkspace } from "@/database/workspaces";
import { TwoFingerTapTracker } from "@/lib/touchGestures";

describe("Smriti Settings & Touch Gestures", () => {
  it("falls back to defaults on null or invalid JSON and sanitizes unknown enum values", () => {
    expect(parseStoredSettings(null)).toEqual(DEFAULT_SMRITI_SETTINGS);
    expect(parseStoredSettings("{not-valid-json")).toEqual(
      DEFAULT_SMRITI_SETTINGS,
    );

    const parsed = parseStoredSettings(
      JSON.stringify({
        topbarMode: "clean",
        blockMenuStyle: "radial",
        selectionMenuStyle: "command",
        pageIndicatorPlacement: "page-right",
        outlinePosition: "left",
        editorFont: "serif",
        smallText: true,
        fullWidth: true,
        showItemCounts: true,
        defaultSketchTemplate: "dotted",
        sketchDockStyle: "side-left",
        sketchAutoAlignShapes: false,
        enableNoteContextMenu: true,
        workbenchShowGrid: false,
        touchTwoFingerContextMenu: false,
        unknownKey: "ignored",
      }),
    );

    expect(parsed).toEqual({
      ...DEFAULT_SMRITI_SETTINGS,
      topbarMode: "clean",
      blockMenuStyle: "radial",
      selectionMenuStyle: "command",
      pageIndicatorPlacement: "page-right",
      outlinePosition: "left",
      editorFont: "serif",
      smallText: true,
      fullWidth: true,
      showItemCounts: true,
      defaultSketchTemplate: "dotted",
      sketchDockStyle: "side-left",
      sketchAutoAlignShapes: false,
      enableNoteContextMenu: true,
      workbenchShowGrid: false,
      touchTwoFingerContextMenu: false,
    });

    const invalidEnum = parseStoredSettings(
      JSON.stringify({
        topbarMode: "invalid",
        blockMenuStyle: "unknown",
        selectionMenuStyle: "invalid",
        pageIndicatorPlacement: "bottom",
        outlinePosition: "center",
        editorFont: "comic",
        sketchDockStyle: "floating-bad",
      }),
    );
    expect(invalidEnum).toEqual(DEFAULT_SMRITI_SETTINGS);
    expect(DEFAULT_SMRITI_SETTINGS.enableNoteContextMenu).toBe(false);
    expect(DEFAULT_SMRITI_SETTINGS.sketchDockStyle).toBe("pill-bottom");
    expect(DEFAULT_SMRITI_SETTINGS.sketchAutoAlignShapes).toBe(true);
    expect(DEFAULT_SMRITI_SETTINGS.appStyle).toBe("notion");
    expect(parseStoredSettings(JSON.stringify({ appStyle: "studio" })).appStyle).toBe("studio");
    expect(parseStoredSettings(JSON.stringify({ appStyle: "glass" })).appStyle).toBe("glass");
    expect(parseStoredSettings(JSON.stringify({ appStyle: "brutal" })).appStyle).toBe("brutal");
    expect(parseStoredSettings(JSON.stringify({ appStyle: "bad-style" })).appStyle).toBe("notion");

    // Default theme is system and resolves cleanly to Notion Light / Notion Dark
    expect(defaultThemeId).toBe(SYSTEM_THEME_ID);
    expect(getThemeById("system", false).id).toBe(SYSTEM_LIGHT_THEME_ID);
    expect(getThemeById("system", true).id).toBe(SYSTEM_DARK_THEME_ID);

    // Workspace membership resolves unassigned legacy records to default workspace
    expect(belongsToWorkspace(null, "ws-default", "ws-default")).toBe(true);
    expect(belongsToWorkspace(undefined, "ws-second", "ws-default")).toBe(false);
    expect(belongsToWorkspace("ws-second", "ws-second", "ws-default")).toBe(true);

    // Migrates legacy unified menuStyle cleanly when separate keys are absent.
    const migrated = parseStoredSettings(JSON.stringify({ menuStyle: "notion" }));
    expect(migrated.blockMenuStyle).toBe("notion");
    expect(migrated.selectionMenuStyle).toBe("notion");
  });

  it("recognizes a quick two-finger tap and rejects pinch drags, slow holds, and single/triple taps", () => {
    const tracker = new TwoFingerTapTracker({
      maxDurationMs: 320,
      maxMovementPx: 12,
      maxStaggerMs: 200,
    });

    // 1. Clean two-finger tap -> returns midpoint when 2nd finger lifts
    tracker.onPointerDown(1, 100, 200, 1000);
    tracker.onPointerDown(2, 140, 220, 1020);
    tracker.onPointerMove(1, 103, 202);
    tracker.onPointerMove(2, 138, 219);
    expect(tracker.onPointerUp(1, 1120)).toBeNull();
    expect(tracker.onPointerUp(2, 1140)).toEqual({
      x: (103 + 138) / 2,
      y: (202 + 219) / 2,
    });

    // 2. Pinch / drag (> 12px movement) -> cancelled
    tracker.onPointerDown(3, 100, 100, 2000);
    tracker.onPointerDown(4, 150, 100, 2010);
    tracker.onPointerMove(4, 190, 100);
    expect(tracker.onPointerUp(3, 2100)).toBeNull();
    expect(tracker.onPointerUp(4, 2110)).toBeNull();

    // 3. Long two-finger hold (> 320ms) -> cancelled
    tracker.onPointerDown(5, 200, 200, 3000);
    tracker.onPointerDown(6, 220, 220, 3010);
    expect(tracker.onPointerUp(5, 3400)).toBeNull();
    expect(tracker.onPointerUp(6, 3420)).toBeNull();

    // 4. Single-finger tap -> null
    tracker.onPointerDown(7, 50, 50, 4000);
    expect(tracker.onPointerUp(7, 4080)).toBeNull();

    // 5. Three-finger tap -> null
    tracker.onPointerDown(8, 10, 10, 5000);
    tracker.onPointerDown(9, 20, 10, 5010);
    tracker.onPointerDown(10, 30, 10, 5020);
    expect(tracker.onPointerUp(8, 5080)).toBeNull();
    expect(tracker.onPointerUp(9, 5090)).toBeNull();
    expect(tracker.onPointerUp(10, 5100)).toBeNull();

    // 6. Pointer cancel -> resets cleanly without triggering
    tracker.onPointerDown(11, 100, 100, 6000);
    tracker.onPointerDown(12, 120, 100, 6010);
    tracker.onPointerCancel(11);
    expect(tracker.onPointerUp(12, 6080)).toBeNull();
  });
});

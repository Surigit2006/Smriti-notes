"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  LayoutTemplate,
  Palette,
  PenTool,
  RotateCcw,
  SlidersHorizontal,
  Type,
  X,
} from "lucide-react";

import type { SketchbookPaperTemplate } from "@/database/dexie";
import { useIsMounted } from "@/hooks/useIsMounted";
import { useSmritiTheme } from "@/themes/ThemeProvider";
import { themeCategories } from "@/themes/themes";
import { useSmritiSettings } from "@/settings/SettingsProvider";
import type {
  EditorFontStyle,
  EditorMenuStyle,
  OutlinePosition,
  PageIndicatorPlacement,
  TopbarMode,
} from "@/settings/types";

type SettingsTab = "editor" | "indicators" | "themes" | "canvas";

interface WorkspaceSettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}

const ALL = "All";

function SettingRow({
  title,
  description,
  control,
}: {
  title: string;
  description: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[var(--foreground)]">
          {title}
        </div>
        <div className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
          {description}
        </div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function SwitchControl({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
        checked ? "bg-[var(--accent)]" : "bg-[var(--border)]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export default function WorkspaceSettingsModal({
  open,
  initialTab = "editor",
  onClose,
}: WorkspaceSettingsModalProps) {
  const mounted = useIsMounted();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [category, setCategory] = useState<string>(ALL);
  const { themeId, setThemeId, themes } = useSmritiTheme();
  const { settings, updateSetting, resetSettings } = useSmritiSettings();

  const categories = useMemo(
    () => [
      ALL,
      ...themeCategories.filter((name) =>
        themes.some((theme) => theme.category === name),
      ),
    ],
    [themes],
  );

  const visibleThemes = useMemo(
    () =>
      category === ALL
        ? themes
        : themes.filter((theme) => theme.category === category),
    [themes, category],
  );

  if (!mounted || !open) return null;

  const segWrap =
    "inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5";
  const segBtn = (active: boolean) =>
    `rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
      active
        ? "bg-[var(--active)] text-[var(--foreground)] shadow-sm"
        : "text-[var(--muted)] hover:text-[var(--foreground)]"
    }`;

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ size?: number }>;
  }> = [
    { id: "editor", label: "Editor & Topbar", icon: Type },
    { id: "indicators", label: "Indicators & Layout", icon: LayoutTemplate },
    { id: "themes", label: "Themes", icon: Palette },
    { id: "canvas", label: "Canvas & Touch", icon: PenTool },
  ];

  return createPortal(
    <div className="ds-scrim-enter fixed inset-0 z-[100] flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close workspace settings"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="smriti-workspace-settings-title"
        className="ds-modal ds-modal-enter relative z-10 flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-b-none sm:max-h-[85dvh] sm:rounded-[var(--radius-xl)]"
      >
        <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)]">
              <SlidersHorizontal size={16} />
            </span>
            <div>
              <h2
                id="smriti-workspace-settings-title"
                className="text-base font-semibold"
              >
                Workspace Settings
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Customize your editor, topbar, indicators, themes, and canvases.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace settings"
            className="rounded-lg p-2 text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <X size={18} />
          </button>
        </header>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--border)] px-4 py-2"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[var(--active)] text-[var(--foreground)]"
                    : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                }`}
              >
                <Icon size={14} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === "editor" && (
            <div className="space-y-3">
              <SettingRow
                title="Topbar style"
                description="Show the full editor formatting toolbar or keep a clean Notion-style topbar with tools inside the 3-dots menu."
                control={
                  <div className={segWrap}>
                    {(
                      [
                        { id: "tools", label: "Editor Tools" },
                        { id: "clean", label: "Clean (3 dots)" },
                      ] as Array<{ id: TopbarMode; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSetting("topbarMode", opt.id)}
                        className={segBtn(settings.topbarMode === opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Block handler menu style"
                description="Choose the layout for the ⋮⋮ block menu: Studio tabbed slab, Orbital radial ring, Command dual-pane deck, or classic Notion."
                control={
                  <div
                    className={`${segWrap} flex-wrap`}
                    data-testid="setting-block-menu-style"
                  >
                    {(
                      [
                        { id: "studio", label: "Studio" },
                        { id: "radial", label: "Radial" },
                        { id: "command", label: "Command" },
                        { id: "notion", label: "Notion" },
                      ] as Array<{ id: EditorMenuStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSetting("blockMenuStyle", opt.id)}
                        className={segBtn(settings.blockMenuStyle === opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Selection context menu style"
                description="Choose the floating menu when selecting text: Studio magnetic dock, Orbital halo arc, Command keyboard ribbon, or classic Notion."
                control={
                  <div
                    className={`${segWrap} flex-wrap`}
                    data-testid="setting-selection-menu-style"
                  >
                    {(
                      [
                        { id: "studio", label: "Studio" },
                        { id: "radial", label: "Radial" },
                        { id: "command", label: "Command" },
                        { id: "notion", label: "Notion" },
                      ] as Array<{ id: EditorMenuStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSetting("selectionMenuStyle", opt.id)
                        }
                        className={segBtn(
                          settings.selectionMenuStyle === opt.id,
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Page typography"
                description="Choose the default font style for pages."
                control={
                  <div className={segWrap}>
                    {(
                      [
                        { id: "sans", label: "Default" },
                        { id: "serif", label: "Serif" },
                        { id: "mono", label: "Mono" },
                      ] as Array<{ id: EditorFontStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSetting("editorFont", opt.id)}
                        className={segBtn(settings.editorFont === opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Small text"
                description="Use a slightly tighter text scale (14px) across note pages."
                control={
                  <SwitchControl
                    label="Small text"
                    checked={settings.smallText}
                    onChange={(next) => updateSetting("smallText", next)}
                  />
                }
              />

              <SettingRow
                title="Full width pages"
                description="Expand note content across the full width instead of centering a 4xl column."
                control={
                  <SwitchControl
                    label="Full width pages"
                    checked={settings.fullWidth}
                    onChange={(next) => updateSetting("fullWidth", next)}
                  />
                }
              />
            </div>
          )}

          {tab === "indicators" && (
            <div className="space-y-3">
              <SettingRow
                title="Page & subpages indicator"
                description="Choose whether the collection, page breadcrumb, and cascading subpages menu sits in the topbar, left/right above the page title, or hidden."
                control={
                  <div className={segWrap}>
                    {(
                      [
                        { id: "topbar", label: "Topbar" },
                        { id: "page-left", label: "Left" },
                        { id: "page-right", label: "Right" },
                        { id: "hidden", label: "Hidden" },
                      ] as Array<{ id: PageIndicatorPlacement; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSetting("pageIndicatorPlacement", opt.id)
                        }
                        className={segBtn(
                          settings.pageIndicatorPlacement === opt.id,
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Document outline minimap"
                description="Show the heading minimap ticks on the right edge, left edge, or hide it completely."
                control={
                  <div className={segWrap}>
                    {(
                      [
                        { id: "right", label: "Right" },
                        { id: "left", label: "Left" },
                        { id: "hidden", label: "Hidden" },
                      ] as Array<{ id: OutlinePosition; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSetting("outlinePosition", opt.id)}
                        className={segBtn(settings.outlinePosition === opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Show item count indicators"
                description="Display note, subpage, collection, pinned, sticky, library, and trash item counts across the workspace."
                control={
                  <SwitchControl
                    label="Show item count indicators"
                    checked={settings.showItemCounts}
                    onChange={(next) =>
                      updateSetting("showItemCounts", next)
                    }
                  />
                }
              />

              <SettingRow
                title="Offline status indicator"
                description="Show the offline notification banner and page-corner cloud icon when disconnected."
                control={
                  <SwitchControl
                    label="Offline status indicator"
                    checked={settings.showOfflineIndicator}
                    onChange={(next) =>
                      updateSetting("showOfflineIndicator", next)
                    }
                  />
                }
              />
            </div>
          )}

          {tab === "themes" && (
            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  <Palette size={16} />
                  Theme gallery
                </h3>
                <span className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)]">
                  {visibleThemes.length} themes
                </span>
              </div>

              <div
                className="mb-4 flex flex-wrap gap-1.5"
                role="tablist"
                aria-label="Theme categories"
              >
                {categories.map((name) => {
                  const active = category === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategory(name)}
                      className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--active)] text-[var(--foreground)]"
                          : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {visibleThemes.map((theme) => {
                  const colors = theme.palette;
                  const selected = themeId === theme.id;

                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setThemeId(theme.id)}
                      aria-pressed={selected}
                      title={theme.description}
                      className={`group rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--active)] ring-1 ring-[var(--accent)]"
                          : "border-[var(--border)] hover:-translate-y-0.5 hover:bg-[var(--hover)]"
                      }`}
                    >
                      <span
                        className={`mb-3 flex h-16 items-end gap-1 overflow-hidden rounded-lg border border-black/10 p-1.5 ${
                          theme.transparent ? "smriti-checker" : ""
                        }`}
                        style={
                          theme.transparent
                            ? undefined
                            : { backgroundColor: colors.background }
                        }
                        aria-hidden="true"
                      >
                        <span
                          className="h-9 w-[27%] rounded-sm"
                          style={{
                            backgroundColor: colors.sidebarBackground,
                          }}
                        />
                        <span
                          className="h-12 flex-1 rounded-sm"
                          style={{ backgroundColor: colors.surface }}
                        />
                        <span
                          className="h-6 w-2 rounded-sm"
                          style={{ backgroundColor: colors.accent }}
                        />
                      </span>

                      <span className="flex min-w-0 items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">
                          {theme.name}
                        </span>
                        {selected && (
                          <Check
                            size={16}
                            className="shrink-0 text-[var(--accent)]"
                            aria-label="Selected"
                          />
                        )}
                      </span>

                      <span className="mt-1 block text-xs leading-relaxed text-[var(--muted)]">
                        {theme.description}
                      </span>

                      <span className="mt-3 flex gap-1" aria-hidden="true">
                        {[
                          colors.accent,
                          colors.active,
                          colors.border,
                          colors.foreground,
                        ].map((color, index) => (
                          <span
                            key={`${theme.id}-swatch-${index}`}
                            className="h-1.5 flex-1 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "canvas" && (
            <div className="space-y-3">
              <SettingRow
                title="Default sketchbook background"
                description="Canvas paper style used when creating a new Sketchbook."
                control={
                  <div className={segWrap}>
                    {(
                      [
                        { id: "grid", label: "Grid" },
                        { id: "dotted", label: "Dotted" },
                        { id: "ruled", label: "Ruled" },
                        { id: "blank", label: "Blank" },
                      ] as Array<{
                        id: SketchbookPaperTemplate;
                        label: string;
                      }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSetting("defaultSketchTemplate", opt.id)
                        }
                        className={segBtn(
                          settings.defaultSketchTemplate === opt.id,
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Workbench background grid"
                description="Display the alignment grid by default when working in Workbench boards."
                control={
                  <SwitchControl
                    label="Workbench background grid"
                    checked={settings.workbenchShowGrid}
                    onChange={(next) =>
                      updateSetting("workbenchShowGrid", next)
                    }
                  />
                }
              />

              <SettingRow
                title="Touchscreen two-finger tap context menu"
                description="Tap Sketchbook or Workbench canvases quickly with two fingers on touchscreens to open their context menu (mouse right-click and trackpad 2-finger tap always work)."
                control={
                  <SwitchControl
                    label="Touchscreen two-finger tap context menu"
                    checked={settings.touchTwoFingerContextMenu}
                    onChange={(next) =>
                      updateSetting("touchTwoFingerContextMenu", next)
                    }
                  />
                }
              />
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-5 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] text-xs text-[var(--muted)]">
          <span>Saved locally on this device.</span>
          <button
            type="button"
            onClick={resetSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
          >
            <RotateCcw size={12} />
            Reset defaults
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}

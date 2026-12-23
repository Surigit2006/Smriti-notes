"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Database,
  KeyRound,
  LayoutTemplate,
  Loader2,
  Palette,
  PenTool,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Type,
  UserX,
  X,
} from "lucide-react";

import type { SketchbookPaperTemplate } from "@/database/dexie";
import { useIsMounted } from "@/hooks/useIsMounted";
import { useSmritiTheme } from "@/themes/ThemeProvider";
import { SYSTEM_THEME_ID, themeCategories } from "@/themes/themes";
import { useSmritiSettings } from "@/settings/SettingsProvider";
import { useSyncStatus } from "@/components/SyncProvider";
import { linkSocial } from "@/lib/auth-client";
import {
  clearWorkspaceDataLocally,
  configureSyncSession,
} from "@/database/syncEngine";
import type {
  AppAppearanceStyle,
  EditorFontStyle,
  EditorMenuStyle,
  OutlinePosition,
  PageIndicatorPlacement,
  SketchDockStyle,
  TopbarMode,
} from "@/settings/types";

export type SettingsTab = "editor" | "indicators" | "themes" | "canvas" | "account";

interface WorkspaceSettingsModalProps {
  open: boolean;
  asPage?: boolean;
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
  asPage = false,
  initialTab = "editor",
  onClose,
}: WorkspaceSettingsModalProps) {
  const mounted = useIsMounted();
  const router = useRouter();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [category, setCategory] = useState<string>(ALL);
  const { themeId, resolvedTheme, setThemeId, themes } = useSmritiTheme();
  const { settings, updateSetting, resetSettings } = useSmritiSettings();
  const { user, signOut } = useSyncStatus();

  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [clearStatus, setClearStatus] = useState<string | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [securityInfo, setSecurityInfo] = useState<{
    hasPassword: boolean;
    providers: string[];
    googleOAuthEnabled: boolean;
  } | null>(null);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [linkGoogleError, setLinkGoogleError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || tab !== "account" || !user?.id) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setSecurityLoading(true);
    });
    fetch("/api/account/security", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          hasPassword: boolean;
          providers: string[];
          googleOAuthEnabled: boolean;
        };
      })
      .then((data) => {
        if (!cancelled && data) setSecurityInfo(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSecurityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, user?.id]);

  const handleLinkGoogle = async () => {
    setLinkGoogleError(null);
    if (!securityInfo?.googleOAuthEnabled) {
      setLinkGoogleError(
        "Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to link a Google account.",
      );
      return;
    }
    setLinkingGoogle(true);
    try {
      const result = await linkSocial({
        provider: "google",
        callbackURL: "/",
      });
      if (result.error) {
        setLinkGoogleError(
          result.error.message || "Could not connect Google account.",
        );
        setLinkingGoogle(false);
      }
    } catch (err) {
      setLinkGoogleError(
        err instanceof Error ? err.message : "Could not connect Google account.",
      );
      setLinkingGoogle(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordStatus(null);
    const hasPw = securityInfo?.hasPassword ?? true;
    if (hasPw && !currentPassword) {
      setPasswordError("Current password is required.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    setUpdatingPassword(true);
    try {
      const res = await fetch("/api/account/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...(hasPw ? { currentPassword } : {}),
          newPassword,
          revokeOtherSessions,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        mode?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Unable to update password.");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSecurityInfo((prev) =>
        prev
          ? {
              ...prev,
              hasPassword: true,
              providers: prev.providers.includes("credential")
                ? prev.providers
                : [...prev.providers, "credential"],
            }
          : prev,
      );
      setPasswordStatus(
        data.mode === "set"
          ? "Password set! You can now sign in with email & password too."
          : "Password updated successfully.",
      );
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : "Unable to update password.",
      );
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleClearAllData = async () => {
    setClearingData(true);
    setClearError(null);
    setClearStatus(null);
    try {
      if (user) {
        const res = await fetch("/api/account/clear-data", {
          method: "POST",
          credentials: "include",
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || "Failed to clear cloud data.");
        }
      }
      await clearWorkspaceDataLocally({ preserveActiveUserId: Boolean(user) });
      setClearConfirmOpen(false);
      setClearStatus(
        user
          ? "All cloud and local workspace data has been cleared."
          : "All local IndexedDB workspace data has been cleared.",
      );
      router.replace("/");
      router.refresh();
    } catch (err) {
      setClearError(
        err instanceof Error ? err.message : "Failed to clear all data.",
      );
    } finally {
      setClearingData(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const requiresPassword = securityInfo?.hasPassword ?? true;
    if (!user || !deletePassword) {
      setDeleteError(
        requiresPassword
          ? "Please enter your password to confirm deletion."
          : "Please type your account email to confirm deletion.",
      );
      return;
    }
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(
          requiresPassword
            ? { password: deletePassword }
            : { confirmEmail: deletePassword },
        ),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Unable to delete account.");
      }
      await clearWorkspaceDataLocally();
      await signOut().catch(() => {});
      await configureSyncSession(null);
      onClose();
      router.replace("/");
      router.refresh();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Unable to delete account.",
      );
    } finally {
      setDeletingAccount(false);
    }
  };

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
    { id: "themes", label: "Themes & Appearance", icon: Palette },
    { id: "canvas", label: "Canvas & Touch", icon: PenTool },
    { id: "account", label: "Account & Data", icon: Database },
  ];

  const panel = (
      <section
        role={asPage ? undefined : "dialog"}
        aria-modal={asPage ? undefined : true}
        aria-labelledby="smriti-workspace-settings-title"
        className={
          asPage
            ? "flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--surface)] text-[var(--foreground)]"
            : "ds-modal ds-modal-enter relative z-10 flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-b-none sm:max-h-[86dvh] sm:rounded-[var(--radius-xl)]"
        }
      >
        <header className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {asPage && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Back to Home"
                title="Back to Home"
                data-testid="settings-back-home-btn"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] active:bg-[var(--active)]"
              >
                <ArrowLeft size={17} />
              </button>
            )}
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)]">
              <SlidersHorizontal size={16} />
            </span>
            <div className="min-w-0">
              <h2
                id="smriti-workspace-settings-title"
                className="truncate text-sm font-semibold sm:text-base"
              >
                Workspace Settings
              </h2>
              <p className="hidden text-xs text-[var(--muted)] sm:block">
                Customize your editor, topbar, indicators, themes, and canvases.
              </p>
            </div>
          </div>

          {!asPage && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close workspace settings"
              className="shrink-0 rounded-lg p-2 text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <X size={18} />
            </button>
          )}
        </header>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex shrink-0 flex-wrap gap-1 border-b border-[var(--border)] px-3 py-2 sm:flex-nowrap sm:overflow-x-auto sm:px-4"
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs ${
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
                description="Display note, subpage, collection, pinned, quick note, library, and trash item counts across the workspace."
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
            <div className="space-y-6">
              {/* App Appearance Style Switcher (Notion default + alternate full-feature UI styles) */}
              <div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-medium">
                      <LayoutTemplate size={16} />
                      App Style &amp; Appearance
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      Switch visual language across surfaces, sidebars, and cards. All styles include the exact same full toolset.
                    </p>
                  </div>
                </div>

                <div
                  data-testid="setting-app-style-grid"
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                >
                  {(
                    [
                      {
                        id: "notion",
                        name: "Notion Classic",
                        badge: "Default",
                        desc: "Crisp flat workspace paper, 1px hairline borders, and clean edge-to-edge layout.",
                        previewShape: "rounded-md border border-[var(--border-strong)] bg-[var(--background)]",
                        previewAccent: "bg-[var(--sidebar-background)]",
                      },
                      {
                        id: "studio",
                        name: "Craft Islands",
                        badge: "Tactile",
                        desc: "Warm floating island sidebar, card-elevated document sheet, amber glow & rounded pills.",
                        previewShape: "rounded-2xl border-2 border-amber-500/40 bg-[#f6f1ea] shadow-md",
                        previewAccent: "rounded-xl bg-[#eadfce]",
                      },
                      {
                        id: "minimal",
                        name: "Editorial Studio",
                        badge: "Bear Serif",
                        desc: "Centered Georgia editorial paper sheet, crimson-rose ink focus, and crisp squared geometry.",
                        previewShape: "rounded-xs border border-rose-500/50 bg-[#fcfaf7]",
                        previewAccent: "bg-rose-500/20",
                      },
                      {
                        id: "glass",
                        name: "Arc Vibrancy",
                        badge: "Translucent",
                        desc: "Translucent frosted dock & sidebars, sky-indigo neon aura, and deep layered depth.",
                        previewShape: "rounded-xl border border-indigo-400/50 bg-indigo-500/15 backdrop-blur-md shadow-lg",
                        previewAccent: "rounded-lg bg-sky-400/30",
                      },
                      {
                        id: "brutal",
                        name: "Neo-Brutal Ink",
                        badge: "Bold",
                        desc: "Sharp zero-radius frames, thick ink borders, hard offset drop shadows, and mono labels.",
                        previewShape: "rounded-none border-2 border-black bg-[#fffdf7] shadow-[3px_3px_0px_#000]",
                        previewAccent: "rounded-none border-r-2 border-black bg-[#fde047]",
                      },
                    ] as Array<{
                      id: AppAppearanceStyle;
                      name: string;
                      badge: string;
                      desc: string;
                      previewShape: string;
                      previewAccent: string;
                    }>
                  ).map((styleOpt) => {
                    const selected = settings.appStyle === styleOpt.id;
                    return (
                      <button
                        key={styleOpt.id}
                        type="button"
                        data-testid={`app-style-${styleOpt.id}`}
                        onClick={() => updateSetting("appStyle", styleOpt.id)}
                        className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-all ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--active)] ring-1 ring-[var(--accent)]"
                            : "border-[var(--border)] bg-[var(--surface)]/50 hover:bg-[var(--hover)]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-11 w-14 shrink-0 items-center justify-center p-1 ${styleOpt.previewShape}`}
                        >
                          <span className={`h-full w-3.5 ${styleOpt.previewAccent}`} />
                          <span className="ml-1 flex-1 space-y-1">
                            <span className="block h-1.5 w-full rounded-xs bg-[var(--foreground)]/75" />
                            <span className="block h-1.5 w-2/3 rounded-xs bg-[var(--muted)]/55" />
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[var(--foreground)]">
                              {styleOpt.name}
                            </span>
                            <span className="rounded-full bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                              {styleOpt.badge}
                            </span>
                            {selected && (
                              <Check
                                size={14}
                                className="ml-auto shrink-0 text-[var(--accent)]"
                              />
                            )}
                          </span>
                          <span className="mt-1 block text-[11px] leading-relaxed text-[var(--muted)]">
                            {styleOpt.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* System Auto Theme Option */}
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-sm font-medium">
                    <Palette size={16} />
                    Color Theme
                  </h3>
                  <span className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)]">
                    {visibleThemes.length + 1} options
                  </span>
                </div>

                <button
                  type="button"
                  data-testid="theme-system-card"
                  onClick={() => setThemeId(SYSTEM_THEME_ID)}
                  aria-pressed={themeId === SYSTEM_THEME_ID}
                  className={`mb-4 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all ${
                    themeId === SYSTEM_THEME_ID
                      ? "border-[var(--accent)] bg-[var(--active)] ring-1 ring-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface)]/50 hover:bg-[var(--hover)]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border)]"
                    >
                      <span className="h-full w-1/2 bg-white" />
                      <span className="h-full w-1/2 bg-[#191919]" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                        <span>System (Match OS Light / Dark)</span>
                        <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                          Default
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--muted)]">
                        {themeId === SYSTEM_THEME_ID
                          ? `Following OS preference — currently active: ${resolvedTheme.name}`
                          : "Automatically switches between Notion Light and Notion Dark based on your device"}
                      </div>
                    </div>
                  </div>
                  {themeId === SYSTEM_THEME_ID && (
                    <Check
                      size={16}
                      className="shrink-0 text-[var(--accent)]"
                      aria-label="Selected"
                    />
                  )}
                </button>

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
            </div>
          )}

          {tab === "canvas" && (
            <div className="space-y-3">
              <SettingRow
                title="Default sketch page background"
                description="Canvas paper style used when creating a new Sketch Page."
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
                title="Sketch toolbar layout"
                description="Switch between the floating bottom pill dock, vertical left studio strip, or full Excalidraw canvas."
                control={
                  <div className={segWrap}>
                    {(
                      [
                        { id: "pill-bottom", label: "Pill Dock" },
                        { id: "side-left", label: "Side Strip" },
                        { id: "excalidraw-board", label: "Excalidraw" },
                      ] as Array<{ id: SketchDockStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSetting("sketchDockStyle", opt.id)}
                        className={segBtn(settings.sketchDockStyle === opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingRow
                title="Auto-align held shapes"
                description="Hold briefly at the end of a rough circle, line, rectangle, or triangle to snap it cleanly without affecting fast handwriting."
                control={
                  <SwitchControl
                    label="Auto-align held shapes"
                    checked={settings.sketchAutoAlignShapes}
                    onChange={(next) =>
                      updateSetting("sketchAutoAlignShapes", next)
                    }
                  />
                }
              />

              <SettingRow
                title="Note editor right-click menu"
                description="Show a custom formatting context menu on right-click inside page editors (off by default to keep native browser menus)."
                control={
                  <SwitchControl
                    label="Note editor right-click menu"
                    checked={settings.enableNoteContextMenu}
                    onChange={(next) =>
                      updateSetting("enableNoteContextMenu", next)
                    }
                  />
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
                description="Tap Sketch Page or Workbench canvases quickly with two fingers on touchscreens to open their context menu (mouse right-click and trackpad 2-finger tap always work)."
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

          {tab === "account" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                <div className="text-sm font-medium text-[var(--foreground)]">
                  {user ? "Signed-in Account" : "Local Guest Workspace"}
                </div>
                <div className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                  {user
                    ? `Signed in as ${user.name || user.email} (${user.email}). Local IndexedDB is isolated per account; unlogged-in local data is cleared on sign-in.`
                    : "You are working in local guest mode on this device. Signing into an account clears unlogged-in IndexedDB data and loads only that account's cloud data."}
                </div>
              </div>

              {user && (
                <>
                  {/* Connected Sign-In Methods & Google Auth */}
                  <div
                    data-testid="settings-connected-auth"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                        <ShieldCheck size={16} className="text-[var(--accent)]" />
                        <span>Connected Sign-In Methods</span>
                      </div>
                      {securityLoading && (
                        <Loader2
                          size={14}
                          className="animate-spin text-[var(--muted)]"
                        />
                      )}
                    </div>

                    <div className="mt-3 space-y-2">
                      <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-xs">
                        <div>
                          <div className="font-medium text-[var(--foreground)]">
                            Google Authentication
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {securityInfo?.providers.includes("google")
                              ? "Google account linked for 1-click sign-in"
                              : securityInfo?.googleOAuthEnabled
                                ? "Link your Google account for quick sign-in"
                                : "Requires GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in .env"}
                          </div>
                        </div>
                        {securityInfo?.providers.includes("google") ? (
                          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500">
                            Connected
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={linkingGoogle}
                            onClick={() => void handleLinkGoogle()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--hover)] disabled:opacity-50"
                          >
                            {linkingGoogle && (
                              <Loader2 size={12} className="animate-spin" />
                            )}
                            <span>Connect Google</span>
                          </button>
                        )}
                      </div>

                      {linkGoogleError && (
                        <p className="text-xs text-[var(--danger)]">
                          {linkGoogleError}
                        </p>
                      )}

                      <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-xs">
                        <div>
                          <div className="font-medium text-[var(--foreground)]">
                            Email & Password
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {securityInfo?.hasPassword === false
                              ? "No password set yet (signed in with Google)"
                              : "Credential password active"}
                          </div>
                        </div>
                        <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                          {securityInfo?.hasPassword === false
                            ? "Not set"
                            : "Active"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Change / Set Password */}
                  <form
                    onSubmit={handleUpdatePassword}
                    data-testid="settings-password-form"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                      <KeyRound size={16} className="text-[var(--accent)]" />
                      <span>
                        {securityInfo?.hasPassword === false
                          ? "Set Account Password"
                          : "Change Password"}
                      </span>
                    </div>

                    {securityInfo?.hasPassword !== false && (
                      <input
                        type="password"
                        autoComplete="current-password"
                        data-testid="settings-current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Current password"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="password"
                        minLength={8}
                        autoComplete="new-password"
                        data-testid="settings-new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="New password (min 8 chars)"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <input
                        type="password"
                        minLength={8}
                        autoComplete="new-password"
                        data-testid="settings-confirm-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirm new password"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
                        <input
                          type="checkbox"
                          checked={revokeOtherSessions}
                          onChange={(e) =>
                            setRevokeOtherSessions(e.target.checked)
                          }
                          className="rounded border-[var(--border)] accent-[var(--accent)]"
                        />
                        <span>Sign out other devices</span>
                      </label>

                      <button
                        type="submit"
                        disabled={updatingPassword}
                        data-testid="settings-save-password-btn"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {updatingPassword && (
                          <Loader2 size={13} className="animate-spin" />
                        )}
                        <span>
                          {securityInfo?.hasPassword === false
                            ? "Set password"
                            : "Update password"}
                        </span>
                      </button>
                    </div>

                    {passwordError && (
                      <p className="text-xs text-[var(--danger)]">
                        {passwordError}
                      </p>
                    )}
                    {passwordStatus && (
                      <p className="text-xs text-emerald-500">
                        {passwordStatus}
                      </p>
                    )}
                  </form>
                </>
              )}

              {/* Clear all data */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="text-sm font-medium text-[var(--foreground)]">
                      Clear all data
                    </div>
                    <div className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                      {user
                        ? "Permanently remove all your notes, folders, quick notes, sketchbooks, workboards, and uploads from both this device and your cloud account."
                        : "Remove all notes, folders, quick notes, sketchbooks, workboards, and local uploads from this browser's IndexedDB storage."}
                    </div>
                  </div>
                  {!clearConfirmOpen && (
                    <button
                      type="button"
                      data-testid="settings-clear-data-btn"
                      onClick={() => {
                        setClearConfirmOpen(true);
                        setClearError(null);
                      }}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-500 transition-colors hover:bg-amber-500/20"
                    >
                      <Trash2 size={14} />
                      <span>Clear all data</span>
                    </button>
                  )}
                </div>

                {clearConfirmOpen && (
                  <div
                    data-testid="settings-clear-data-confirm"
                    className="mt-3 space-y-2.5 rounded-lg border border-amber-500/40 bg-[var(--background)] p-3"
                  >
                    <div className="flex items-start gap-2 text-xs text-amber-500">
                      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                      <span>
                        This cannot be undone.{" "}
                        {user
                          ? "Your cloud workspace and local IndexedDB will be wiped cleanly while keeping your account active."
                          : "All local IndexedDB workspace data will be permanently erased."}
                      </span>
                    </div>
                    {clearError && (
                      <p className="text-xs text-[var(--danger)]">{clearError}</p>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={clearingData}
                        onClick={() => setClearConfirmOpen(false)}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--hover)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        data-testid="settings-confirm-clear-data-btn"
                        disabled={clearingData}
                        onClick={() => void handleClearAllData()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-60"
                      >
                        {clearingData && (
                          <Loader2 size={13} className="animate-spin" />
                        )}
                        <span>Yes, clear all data</span>
                      </button>
                    </div>
                  </div>
                )}

                {clearStatus && (
                  <p className="mt-2 text-xs text-emerald-500">{clearStatus}</p>
                )}
              </div>

              {/* Delete Account (Password Required) */}
              <div className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-soft)]/30 p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="text-sm font-medium text-[var(--danger)]">
                      Delete account
                    </div>
                    <div className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                      {user
                        ? securityInfo?.hasPassword === false
                          ? "Permanently delete your Smriti account, login credentials, and all stored cloud & local data. Email confirmation is required."
                          : "Permanently delete your Smriti account, login credentials, and all stored cloud & local data. Password verification is required."
                        : "Sign in to an account to delete your cloud account and profile."}
                    </div>
                  </div>
                  {user && !deleteConfirmOpen && (
                    <button
                      type="button"
                      data-testid="settings-delete-account-btn"
                      onClick={() => {
                        setDeleteConfirmOpen(true);
                        setDeletePassword("");
                        setDeleteError(null);
                      }}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--danger)] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                    >
                      <UserX size={14} />
                      <span>Delete account</span>
                    </button>
                  )}
                </div>

                {user && deleteConfirmOpen && (
                  <form
                    onSubmit={handleDeleteAccount}
                    data-testid="settings-delete-account-form"
                    className="mt-3 space-y-2.5 rounded-lg border border-[var(--danger)]/40 bg-[var(--background)] p-3"
                  >
                    <p className="text-xs text-[var(--muted)]">
                      {securityInfo?.hasPassword === false ? (
                        <>
                          Type your email{" "}
                          <span className="font-medium text-[var(--foreground)]">
                            {user.email}
                          </span>{" "}
                          to permanently delete your account:
                        </>
                      ) : (
                        <>
                          Enter the password for{" "}
                          <span className="font-medium text-[var(--foreground)]">
                            {user.email}
                          </span>{" "}
                          to permanently delete your account:
                        </>
                      )}
                    </p>
                    <input
                      type={securityInfo?.hasPassword === false ? "email" : "password"}
                      required
                      autoComplete={
                        securityInfo?.hasPassword === false
                          ? "email"
                          : "current-password"
                      }
                      data-testid="delete-account-password-input"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder={
                        securityInfo?.hasPassword === false
                          ? user.email
                          : "Current password"
                      }
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--danger)] focus:outline-none"
                    />
                    {deleteError && (
                      <p
                        data-testid="delete-account-error"
                        className="text-xs text-[var(--danger)]"
                      >
                        {deleteError}
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={deletingAccount}
                        onClick={() => {
                          setDeleteConfirmOpen(false);
                          setDeletePassword("");
                          setDeleteError(null);
                        }}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--hover)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        data-testid="settings-confirm-delete-account-btn"
                        disabled={deletingAccount || !deletePassword}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                      >
                        {deletingAccount && (
                          <Loader2 size={13} className="animate-spin" />
                        )}
                        <span>Delete my account permanently</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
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
  );

  if (asPage) {
    return (
      <div
        data-testid="settings-page"
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface)]"
      >
        {panel}
      </div>
    );
  }

  return createPortal(
    <div className="ds-scrim-enter fixed inset-0 z-[100] flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close workspace settings"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      {panel}
    </div>,
    document.body,
  );
}

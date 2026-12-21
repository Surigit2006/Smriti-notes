
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  SYSTEM_THEME_ID,
  defaultThemeId,
  getThemeById,
  themes,
  type SmritiTheme,
} from "@/themes/themes";

type SmritiThemeContextValue = {
  themeId: string;
  resolvedTheme: SmritiTheme;
  prefersDark: boolean;
  setThemeId: (id: string) => void;
  themes: typeof themes;
};

const SmritiThemeContext =
  createContext<SmritiThemeContextValue | undefined>(undefined);

const STORAGE_KEY = "smriti-theme";

function isValidStoredTheme(id: string | null): id is string {
  return Boolean(
    id && (id === SYSTEM_THEME_ID || themes.some((theme) => theme.id === id)),
  );
}

function getInitialThemeId(): string {
  try {
    const savedThemeId = window.localStorage.getItem(STORAGE_KEY);
    if (isValidStoredTheme(savedThemeId)) {
      return savedThemeId;
    }
  } catch {
    // Continue with the default system theme if storage is unavailable.
  }

  return defaultThemeId;
}

function readSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function ThemeManager({ children }: { children: ReactNode }) {
  const [themeId, setThemeIdState] = useState(getInitialThemeId);
  const [prefersDark, setPrefersDark] = useState(readSystemPrefersDark);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    queueMicrotask(() => setPrefersDark(mq.matches));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolvedTheme = getThemeById(themeId, prefersDark);

  useEffect(() => {
    const selectedTheme = resolvedTheme;
    const root = document.documentElement;
    const palette = selectedTheme.palette;
    const isTransparent = Boolean(selectedTheme.transparent);

    const isDarkMode = selectedTheme.mode === "dark";
    const variables = {
      "--background": palette.background,
      "--sidebar-background": palette.sidebarBackground,
      "--theme-color-scheme": selectedTheme.mode,
      "--surface": palette.surface,
      "--surface-elevated": `color-mix(in srgb, ${palette.surface} 94%, ${palette.foreground})`,
      "--surface-subtle": `color-mix(in srgb, ${palette.foreground} 4%, transparent)`,
      "--foreground": palette.foreground,
      "--muted": palette.muted,
      "--border": palette.border,
      "--border-subtle": `color-mix(in srgb, ${palette.border} 65%, transparent)`,
      "--border-strong": `color-mix(in srgb, ${palette.foreground} 22%, ${palette.border})`,
      "--hover": palette.hover,
      "--active": palette.active,
      "--accent": palette.accent,
      "--accent-soft": `color-mix(in srgb, ${palette.accent} 13%, transparent)`,
      "--accent-foreground": palette.accentForeground,
      "--scrim": isDarkMode ? "rgba(0, 0, 0, 0.62)" : "rgba(15, 23, 42, 0.36)",
      "--danger": isDarkMode ? "#f87171" : "#dc2626",
      "--danger-soft": isDarkMode
        ? "rgba(248, 113, 113, 0.14)"
        : "rgba(220, 38, 38, 0.1)",
      "--warning": isDarkMode ? "#fbbf24" : "#d97706",
      "--success": isDarkMode ? "#34d399" : "#059669",
      "--surface-blur": `${isTransparent ? (selectedTheme.blur ?? 18) : 0}px`,
      "--surface-shadow": isTransparent
        ? "0 8px 32px rgba(0, 0, 0, 0.18)"
        : "none",
    };

    Object.entries(variables).forEach(([name, value]) => {
      root.style.setProperty(name, value);
    });

    root.classList.toggle("dark", isDarkMode);
    root.dataset.theme = selectedTheme.id;
    root.dataset.themePreference = themeId;
    root.dataset.themeMode = selectedTheme.mode;
    root.dataset.transparent = isTransparent ? "true" : "false";
    root.style.colorScheme = selectedTheme.mode;
  }, [resolvedTheme, themeId]);

  const setThemeId = useCallback((id: string) => {
    if (!isValidStoredTheme(id)) return;

    setThemeIdState(id);

    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // The theme still changes for this session if storage is unavailable.
    }
  }, []);

  return (
    <SmritiThemeContext.Provider
      value={{ themeId, resolvedTheme, prefersDark, setThemeId, themes }}
    >
      {children}
    </SmritiThemeContext.Provider>
  );
}


export function SmritiThemeProvider({
  children,
}: {
  children: ReactNode;
}) {
  return <ThemeManager>{children}</ThemeManager>;
}

export function useSmritiTheme() {
  const context = useContext(SmritiThemeContext);

  if (!context) {
    throw new Error(
      "useSmritiTheme must be used inside SmritiThemeProvider",
    );
  }

  return context;
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  DEFAULT_SMRITI_SETTINGS,
  SETTINGS_STORAGE_KEY,
  parseStoredSettings,
  type SmritiSettings,
} from "./types";

interface SmritiSettingsContextValue {
  settings: SmritiSettings;
  updateSetting: <K extends keyof SmritiSettings>(
    key: K,
    value: SmritiSettings[K],
  ) => void;
  updateSettings: (patch: Partial<SmritiSettings>) => void;
  resetSettings: () => void;
}

const SmritiSettingsContext = createContext<
  SmritiSettingsContextValue | undefined
>(undefined);

function writeStoredSettings(next: SmritiSettings) {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/private-mode errors; keep in-memory state.
  }
}

export function SmritiSettingsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [settings, setSettings] = useState<SmritiSettings>(
    DEFAULT_SMRITI_SETTINGS,
  );

  // Hydrate client preferences after mount so SSR and initial client markup match.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = parseStoredSettings(raw);
        queueMicrotask(() => setSettings(parsed));
      }
    } catch {
      // Ignore storage access errors.
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === SETTINGS_STORAGE_KEY) {
        setSettings(parseStoredSettings(event.newValue));
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.appStyle = settings.appStyle;
    }
  }, [settings.appStyle]);

  const updateSettings = useCallback((patch: Partial<SmritiSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      writeStoredSettings(next);
      return next;
    });
  }, []);

  const updateSetting = useCallback(
    <K extends keyof SmritiSettings>(key: K, value: SmritiSettings[K]) => {
      setSettings((prev) => {
        if (prev[key] === value) return prev;
        const next = { ...prev, [key]: value };
        writeStoredSettings(next);
        return next;
      });
    },
    [],
  );

  const resetSettings = useCallback(() => {
    const next = { ...DEFAULT_SMRITI_SETTINGS };
    setSettings(next);
    writeStoredSettings(next);
  }, []);

  const value = useMemo(
    () => ({ settings, updateSetting, updateSettings, resetSettings }),
    [settings, updateSetting, updateSettings, resetSettings],
  );

  return (
    <SmritiSettingsContext.Provider value={value}>
      {children}
    </SmritiSettingsContext.Provider>
  );
}

export function useSmritiSettings(): SmritiSettingsContextValue {
  const context = useContext(SmritiSettingsContext);
  if (!context) {
    throw new Error(
      "useSmritiSettings must be used inside SmritiSettingsProvider",
    );
  }
  return context;
}

export function useOptionalSmritiSettings(): SmritiSettingsContextValue | null {
  return useContext(SmritiSettingsContext) ?? null;
}

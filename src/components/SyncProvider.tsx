"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { signOut as authSignOut, useSession } from "@/lib/auth-client";
import {
  clearWorkspaceDataLocally,
  configureSyncSession,
  getSyncStatusSnapshot,
  refreshPendingCount,
  subscribeSyncStatus,
  syncNow,
  type SyncStatusSnapshot,
} from "@/database/syncEngine";

export interface SyncUserInfo {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

interface SyncContextValue extends SyncStatusSnapshot {
  user: SyncUserInfo | null;
  sessionPending: boolean;
  triggerSync: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending: sessionPending } = useSession();
  const [syncSnapshot, setSyncSnapshot] = useState<SyncStatusSnapshot>(() =>
    getSyncStatusSnapshot(),
  );

  const user: SyncUserInfo | null = session?.user
    ? {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        image: session.user.image ?? null,
      }
    : null;

  useEffect(() => {
    const unsubscribe = subscribeSyncStatus(setSyncSnapshot);
    void refreshPendingCount();
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (sessionPending) return;
    void configureSyncSession(user?.id ?? null);
  }, [user?.id, sessionPending]);

  useEffect(() => {
    const handleOnline = () => {
      void syncNow();
    };
    const handleOffline = () => {
      void configureSyncSession(user?.id ?? null);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && user?.id) {
        void syncNow();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible" && user?.id && navigator.onLine) {
        void syncNow();
      }
    }, 60_000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [user?.id]);

  const triggerSync = useCallback(async () => {
    await syncNow();
  }, []);

  const signOut = useCallback(async () => {
    await authSignOut();
    await clearWorkspaceDataLocally();
    await configureSyncSession(null);
  }, []);

  return (
    <SyncContext.Provider
      value={{
        ...syncSnapshot,
        user,
        sessionPending,
        triggerSync,
        signOut,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSyncStatus(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    return {
      ...getSyncStatusSnapshot(),
      user: null,
      sessionPending: false,
      triggerSync: async () => {},
      signOut: async () => {},
    };
  }
  return ctx;
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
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

const RETRY_SYNC_INTERVAL_MS = 300_000; // 5 min retry when pending/error
const FOCUS_SYNC_THROTTLE_MS = 300_000; // Throttle idle focus/visibility pulls to 5 min

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending: sessionPending } = useSession();
  const [syncSnapshot, setSyncSnapshot] = useState<SyncStatusSnapshot>(() =>
    getSyncStatusSnapshot(),
  );
  const lastFocusSyncAtRef = useRef<number>(0);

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
    if (user?.id) {
      lastFocusSyncAtRef.current = Date.now();
    }
    void configureSyncSession(user?.id ?? null);
  }, [user?.id, sessionPending]);

  const needsRetry =
    syncSnapshot.pendingCount > 0 || syncSnapshot.state === "error";

  useEffect(() => {
    const maybeSyncOnFocusOrVisible = () => {
      if (
        document.visibilityState !== "visible" ||
        !user?.id ||
        !navigator.onLine
      ) {
        return;
      }
      const now = Date.now();
      const elapsed = now - lastFocusSyncAtRef.current;
      const latest = getSyncStatusSnapshot();
      const hasPendingOrError =
        latest.pendingCount > 0 || latest.state === "error";
      if (!hasPendingOrError && elapsed < FOCUS_SYNC_THROTTLE_MS) {
        return;
      }
      lastFocusSyncAtRef.current = now;
      void syncNow();
    };

    const handleOnline = () => {
      lastFocusSyncAtRef.current = Date.now();
      void syncNow();
    };
    const handleOffline = () => {
      void configureSyncSession(user?.id ?? null);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", maybeSyncOnFocusOrVisible);
    document.addEventListener("visibilitychange", maybeSyncOnFocusOrVisible);

    // Smart retry: only poll when there are pending outbox mutations or a sync error,
    // costing 0 Worker requests while idle and synced.
    const intervalId =
      user?.id && needsRetry
        ? window.setInterval(() => {
            if (
              document.visibilityState === "visible" &&
              navigator.onLine
            ) {
              lastFocusSyncAtRef.current = Date.now();
              void syncNow();
            }
          }, RETRY_SYNC_INTERVAL_MS)
        : null;

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", maybeSyncOnFocusOrVisible);
      document.removeEventListener("visibilitychange", maybeSyncOnFocusOrVisible);
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, [user?.id, needsRetry]);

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

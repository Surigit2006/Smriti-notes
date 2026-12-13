
"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CloudOff, Wifi } from "lucide-react";

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export default function OfflineIndicator() {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => navigator.onLine,
    () => true,
  );
  const [showOnlineMessage, setShowOnlineMessage] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleOnline = () => {
      setShowOnlineMessage(true);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        setShowOnlineMessage(false);
      }, 2500);
    };

    const handleOffline = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setShowOnlineMessage(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline && !showOnlineMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-1/2 top-3 z-[9999] flex -translate-x-1/2 items-center gap-2 rounded-full border px-4 py-2 text-sm shadow-lg backdrop-blur-md ${
        isOnline
          ? "border-green-500/20 bg-green-50/95 text-green-800 dark:bg-green-950/95 dark:text-green-200"
          : "border-amber-500/20 bg-amber-50/95 text-amber-900 dark:bg-amber-950/95 dark:text-amber-200"
      }`}
    >
      {isOnline ? <Wifi size={16} /> : <CloudOff size={16} />}
      <span>
        {isOnline
          ? "Back online — local changes are saved on this device"
          : "You're offline — your local notes remain available on this device"}
      </span>
    </div>
  );
}

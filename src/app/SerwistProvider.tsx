"use client";

import { useEffect, useState, type ReactNode } from "react";
import { SerwistProvider as BaseSerwistProvider } from "@serwist/next/react";

export function SerwistProvider({
  swUrl,
  children,
}: {
  swUrl: string;
  children: ReactNode;
}) {
  const isDev = process.env.NODE_ENV === "development";
  const [swAvailable, setSwAvailable] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    if (isDev) {
      void navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const reg of registrations) {
          void reg.unregister();
        }
      });
      return;
    }

    let cancelled = false;
    void fetch(swUrl, { method: "HEAD", cache: "no-store" })
      .then((res) => {
        if (!cancelled && res.ok) {
          setSwAvailable(true);
        }
      })
      .catch(() => {
        // Ignore offline/missing SW check cleanly without throwing console errors
      });

    return () => {
      cancelled = true;
    };
  }, [isDev, swUrl]);

  return (
    <BaseSerwistProvider swUrl={swUrl} disable={isDev || !swAvailable}>
      {children}
    </BaseSerwistProvider>
  );
}

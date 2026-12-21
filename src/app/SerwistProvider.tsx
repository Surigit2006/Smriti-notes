"use client";

import { useEffect, type ReactNode } from "react";
import { SerwistProvider as BaseSerwistProvider } from "@serwist/next/react";

export function SerwistProvider({
  swUrl,
  children,
}: {
  swUrl: string;
  children: ReactNode;
}) {
  const isDev = process.env.NODE_ENV === "development";

  useEffect(() => {
    if (!isDev || typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    void navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        void reg.unregister();
      }
    });
  }, [isDev]);

  return (
    <BaseSerwistProvider swUrl={swUrl} disable={isDev}>
      {children}
    </BaseSerwistProvider>
  );
}

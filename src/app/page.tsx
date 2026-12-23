"use client";

import dynamic from "next/dynamic";

function AppBootSkeleton() {
  return (
    <main className="flex h-dvh overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <aside className="hidden w-[var(--sidebar-width)] shrink-0 border-r border-[var(--border)] bg-[var(--sidebar-background)] lg:block">
        <div className="flex h-full flex-col p-4">
          <div className="mb-7 h-6 w-28 animate-pulse rounded-md bg-[var(--hover)]" />
          <div className="space-y-2.5">
            <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
            <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
            <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
          </div>
          <div className="mt-7 space-y-2.5">
            <div className="h-4 w-20 animate-pulse rounded bg-[var(--hover)]" />
            <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
            <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
            <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
          </div>
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[var(--topbar-height)] shrink-0 items-center border-b border-[var(--border)] bg-[var(--surface)] px-4">
          <div className="h-6 w-28 animate-pulse rounded-md bg-[var(--hover)]" />
        </header>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-4 sm:px-8 sm:py-5">
            <div className="h-8 w-48 animate-pulse rounded-md bg-[var(--hover)] sm:w-72" />
            <div className="h-4 w-12 animate-pulse rounded bg-[var(--hover)]" />
          </div>
          <div className="flex flex-1 items-start px-4 py-6 sm:px-8 sm:py-8">
            <div className="w-full max-w-3xl space-y-5">
              <div className="h-5 w-3/4 animate-pulse rounded bg-[var(--hover)]" />
              <div className="h-5 w-full animate-pulse rounded bg-[var(--hover)]" />
              <div className="h-5 w-5/6 animate-pulse rounded bg-[var(--hover)]" />
              <div className="h-5 w-2/3 animate-pulse rounded bg-[var(--hover)]" />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

// Load the full interactive workspace strictly on the client so Cloudflare Workers
// SSR does not parse or evaluate multi-megabyte editor/Excalidraw/KaTeX bundles
// on every page request (which caused Error 1102 CPU/memory limit exceeded).
const SmritiAppShell = dynamic(() => import("@/components/SmritiAppShell"), {
  ssr: false,
  loading: () => <AppBootSkeleton />,
});

export default function HomePage() {
  return <SmritiAppShell />;
}

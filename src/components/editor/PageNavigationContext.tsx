"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { LocalNote, NoteKind } from "@/database/dexie";

export interface PageNavigationContextValue {
  notes: LocalNote[];
  currentNoteId: string | null;
  onOpenNoteById: (noteId: string) => void;
  onCreateSubpage: (
    parentId: string,
    title?: string,
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
  onOpenPagePicker?: () => void;
}

const PageNavigationContext = createContext<PageNavigationContextValue>({
  notes: [],
  currentNoteId: null,
  onOpenNoteById: () => {},
  onCreateSubpage: async () => null,
});

export function PageNavigationProvider({
  value,
  children,
}: {
  value: PageNavigationContextValue;
  children: ReactNode;
}) {
  return (
    <PageNavigationContext.Provider value={value}>
      {children}
    </PageNavigationContext.Provider>
  );
}

export function usePageNavigation() {
  return useContext(PageNavigationContext);
}

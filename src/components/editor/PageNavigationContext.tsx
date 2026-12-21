"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { LocalFolder, LocalNote, NoteKind } from "@/database/dexie";

export interface PageNavigationContextValue {
  notes: LocalNote[];
  folders?: LocalFolder[];
  currentNoteId: string | null;
  onOpenNoteById: (noteId: string) => void;
  onCreateSubpage: (
    parentId: string,
    title?: string,
    options?: {
      id?: string;
      openAfterCreate?: boolean;
      kind?: NoteKind;
      initialContent?: string;
    },
  ) => Promise<LocalNote | null>;
  onCreatePrimaryPage?: (
    title?: string,
    options?: {
      id?: string;
      folderId?: string | null;
      openAfterCreate?: boolean;
      kind?: NoteKind;
      initialContent?: string;
    },
  ) => Promise<LocalNote | null>;
  onDeleteOwnedSubpage?: (subpageId: string) => Promise<void>;
  onRestoreSubpageSnapshot?: (snapshot: LocalNote) => Promise<LocalNote | null>;
  onConvertSubpageToPrimary?: (
    subpageId: string,
    folderId?: string | null,
  ) => Promise<void>;
  onMoveNoteToFolder?: (noteId: string, folderId: string | null) => Promise<void>;
  onTogglePinById?: (noteId: string) => Promise<void>;
  onUpdateNoteMeta?: (
    noteId: string,
    changes: Partial<Omit<LocalNote, "id" | "createdAt">>,
  ) => Promise<void>;
  onOpenPagePicker?: () => void;
  onSendSelectionToPage?: (
    targetNoteId: string,
    selectedText: string,
  ) => Promise<boolean>;
}

const PageNavigationContext = createContext<PageNavigationContextValue>({
  notes: [],
  folders: [],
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

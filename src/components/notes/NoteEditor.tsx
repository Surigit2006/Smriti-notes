"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { CloudOff, FileText } from "lucide-react";
import "katex/dist/katex.min.css";

import {
  db,
  type LocalFolder,
  type LocalNote,
  type NoteKind,
} from "@/database/dexie";
import { isSketchbookNote } from "@/lib/sketchbookHelpers";
import { saveLocalAsset } from "@/database/assets";
import { updateLocalNoteFromRemoteCollab } from "@/database/notes";
import { NotionPagesMenu } from "@/components/notes/NotionPagesMenu";
import PageTopbar from "@/components/notes/PageTopbar";
import {
  PageCoverBanner,
  PageIconAndControls,
} from "@/components/notes/PageHeaderMedia";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import { useIsMobile } from "@/hooks/useIsMobile";
import {
  deriveTitleFromNoteContent,
  isUntitledPlaceholder,
} from "@/lib/noteNaming";

import BlockDragHandle from "@/components/editor/BlockDragHandle";
import CompactNoteBottomBar from "@/components/editor/CompactNoteBottomBar";
import TableFloatingBar from "@/components/editor/TableFloatingBar";
import SlashCommandMenu, {
  buildSlashMenuItems,
  filterSlashMenuItems,
  type SlashMenuItem,
} from "@/components/editor/SlashCommandMenu";
import NoteOutlineMinimap from "@/components/editor/NoteOutlineMinimap";
import PageContextMenu from "@/components/editor/PageContextMenu";
import { SelectionContextMenu } from "@/components/editor/SelectionContextMenu";
import { PageNavigationProvider } from "@/components/editor/PageNavigationContext";
import PageLinkPicker from "@/components/editor/PageLinkPicker";
import { createEditorExtensions } from "@/components/editor/EditorExtensions";
import { clearCollabUndoHistory } from "@/components/editor/blockActions";
import { useOptionalCollab } from "@/components/collab/CollabContext";
import {
  getDocMetaMap,
  patchDocMetaInYDoc,
  readDocMetaFromYDoc,
} from "@/lib/collab/crdtSchema";
import type { ImageLayout } from "@/components/editor/ResizableImageWrapper";
import {
  classifyUrl,
  type UrlCategory,
  type ParsedVideoInfo,
} from "@/lib/media/urlParser";
import LinkPastePopover, {
  type PasteMode,
} from "@/components/editor/LinkPastePopover";
import { insertFileAttachmentToEditor } from "@/components/editor/mediaAndTableActions";
import { recordRecentEmoji, searchEmojis } from "@/lib/emoji/emojiLibrary";

type NoteEditorProps = {
  note: LocalNote | null;
  notes?: LocalNote[];
  folders?: LocalFolder[];
  onNoteChange: (
    noteId: string,
    changes: Partial<Omit<LocalNote, "id" | "createdAt">>,
  ) => void | Promise<void>;
  onOpenNoteById?: (noteId: string) => void;
  onCreateSubpage?: (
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
  onTogglePin?: () => void;
  onTrashNote?: () => void;
  onGoHome?: () => void;
};

function isYjsFragmentEffectivelyEmpty(
  fragment: { length: number; toString(): string },
  editor: Editor,
): boolean {
  if (fragment.length === 0) return true;
  const doc = editor.state.doc;
  if (
    doc.childCount === 1 &&
    doc.firstChild?.type.name === "paragraph" &&
    doc.firstChild.content.size === 0
  ) {
    return true;
  }
  const xml = fragment.toString().trim();
  return (
    xml === "" ||
    /^<paragraph(?:\s[^>]*)?>(?:<br\s*\/?>|\s)*<\/paragraph>$/i.test(xml)
  );
}

function extractOwnedPageBlockIds(doc: Editor["state"]["doc"]): Set<string> {
  const ids = new Set<string>();
  doc.descendants((node) => {
    if (
      node.type.name === "pageBlock" &&
      node.attrs.linkMode !== "linked" &&
      typeof node.attrs.pageId === "string" &&
      node.attrs.pageId.trim().length > 0
    ) {
      ids.add(node.attrs.pageId);
    }
  });
  return ids;
}

type PendingChanges = {
  title?: string;
  content?: string;
};

type SlashMenuState = {
  query: string;
  range: { from: number; to: number };
  position: { x: number; y: number } | null;
};

type InlinePopupState = {
  kind: "emoji" | "mention";
  query: string;
  range: { from: number; to: number };
  position: { x: number; y: number } | null;
};

type InlineSuggestionItem =
  | {
      key: string;
      kind: "emoji";
      unicode: string;
      label: string;
      hint: string;
    }
  | {
      key: string;
      kind: "mention";
      id: string;
      label: string;
      mentionKind: "user" | "page";
      hint: string;
    };

export default function NoteEditor({
  note,
  notes = [],
  folders = [],
  onNoteChange,
  onOpenNoteById,
  onCreateSubpage,
  onCreatePrimaryPage,
  onDeleteOwnedSubpage,
  onRestoreSubpageSnapshot,
  onConvertSubpageToPrimary,
  onMoveNoteToFolder,
  onTogglePinById,
  onTogglePin,
  onTrashNote,
  onGoHome,
}: NoteEditorProps) {
  const settingsCtx = useOptionalSmritiSettings();
  const isCompactViewport = useIsMobile(1024);
  const collab = useOptionalCollab();
  const canEditDoc = collab?.canEditDoc ?? true;
  const pageIndicatorPlacement =
    settingsCtx?.settings.pageIndicatorPlacement ?? "topbar";
  const editorFont = settingsCtx?.settings.editorFont ?? "sans";
  const smallText = settingsCtx?.settings.smallText ?? false;
  const fullWidth = settingsCtx?.settings.fullWidth ?? false;
  const showOfflineIndicator =
    settingsCtx?.settings.showOfflineIndicator ?? true;
  const enableNoteContextMenu =
    settingsCtx?.settings.enableNoteContextMenu ?? false;

  const [title, setTitle] = useState(() =>
    isUntitledPlaceholder(note?.title) ? "" : (note?.title ?? ""),
  );
  const [isOnline, setIsOnline] = useState(true);

  const [slashState, setSlashState] = useState<SlashMenuState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [inlinePopupState, setInlinePopupState] =
    useState<InlinePopupState | null>(null);
  const [inlinePopupIndex, setInlinePopupIndex] = useState(0);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [selectionMenu, setSelectionMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [pagePickerState, setPagePickerState] = useState<{
    position: { x: number; y: number } | null;
    triggerFrom: number | null;
  } | null>(null);
  const [linkPasteState, setLinkPasteState] = useState<{
    url: string;
    category: UrlCategory;
    videoInfo?: ParsedVideoInfo;
    position: { x: number; y: number } | null;
  } | null>(null);

  const activeNoteIdRef = useRef(note?.id ?? null);
  const loadedNoteIdRef = useRef<string | null>(null);
  const titleInputFocusedRef = useRef(false);
  const titleRef = useRef(title);
  const manualTitleRef = useRef(!isUntitledPlaceholder(note?.title));
  const autoTitleRef = useRef(
    isUntitledPlaceholder(note?.title) ? "" : (note?.title ?? ""),
  );
  const onNoteChangeRef = useRef(onNoteChange);

  const pendingChangesRef = useRef<Map<string, PendingChanges>>(new Map());

  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const editorRef = useRef<Editor | null>(null);
  const titleTextareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const notesRef = useRef<LocalNote[]>(notes);
  const onDeleteOwnedSubpageRef = useRef(onDeleteOwnedSubpage);
  const onRestoreSubpageSnapshotRef = useRef(onRestoreSubpageSnapshot);
  const ownedBlocksHydratedForIdRef = useRef<string | null>(null);
  const lastOwnedBlockIdsRef = useRef<Set<string>>(new Set());
  const cachedChildrenSnapshotRef = useRef<Map<string, LocalNote>>(new Map());
  const removedSubpageSnapshotsRef = useRef<Map<string, LocalNote>>(new Map());
  const slashStateRef = useRef<SlashMenuState | null>(null);
  const slashIndexRef = useRef(0);
  const slashItemsRef = useRef<SlashMenuItem[]>([]);
  const executeSlashItemRef = useRef<(item: SlashMenuItem) => void>(() => {});
  const inlinePopupStateRef = useRef<InlinePopupState | null>(null);
  const inlinePopupIndexRef = useRef(0);
  const inlineSuggestionsRef = useRef<InlineSuggestionItem[]>([]);
  const executeInlineSuggestionRef = useRef<
    (item: InlineSuggestionItem) => void
  >(() => {});
  const isPointerSelectingRef = useRef(false);
  const selectionMenuRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const updateOnlineStatus = () => {
      setIsOnline(navigator.onLine);
    };

    updateOnlineStatus();

    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);

    return () => {
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
    };
  }, []);

  useEffect(() => {
    onNoteChangeRef.current = onNoteChange;
    notesRef.current = notes;
    onDeleteOwnedSubpageRef.current = onDeleteOwnedSubpage;
    onRestoreSubpageSnapshotRef.current = onRestoreSubpageSnapshot;
    if (note?.id) {
      for (const item of notes) {
        if (item.parentId === note.id && !item.isTrashed) {
          cachedChildrenSnapshotRef.current.set(item.id, item);
        }
      }
    }
  }, [
    note?.id,
    notes,
    onDeleteOwnedSubpage,
    onNoteChange,
    onRestoreSubpageSnapshot,
  ]);

  useLayoutEffect(() => {
    const el = titleTextareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [title, smallText, fullWidth, editorFont, note?.id]);

  useEffect(() => {
    activeNoteIdRef.current = note?.id ?? null;
  }, [note?.id]);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  const handleSelectPasteMode = useCallback(
    (mode: PasteMode) => {
      const currentEditor = editorRef.current;
      if (!currentEditor || !linkPasteState) {
        setLinkPasteState(null);
        return;
      }

      const { url, videoInfo } = linkPasteState;

      switch (mode) {
        case "embed": {
          currentEditor
            .chain()
            .focus()
            .setMediaEmbed({
              url,
              embedUrl: videoInfo?.embedUrl || url,
              provider: videoInfo?.provider || "youtube",
              align: "center",
            })
            .run();
          break;
        }

        case "bookmark": {
          let domain = "";
          try {
            domain = new URL(url).hostname.replace(/^www\./, "");
          } catch {}

          currentEditor
            .chain()
            .focus()
            .setBookmarkCard({
              url,
              siteName: domain,
              title: domain ? `Link to ${domain}` : url,
            })
            .run();
          break;
        }

        case "image": {
          currentEditor
            .chain()
            .focus()
            .insertContent({
              type: "resizableImage",
              attrs: {
                src: url,
                layout: "center",
              },
            })
            .run();
          break;
        }

        case "link": {
          currentEditor
            .chain()
            .focus()
            .insertContent({
              type: "text",
              text: url,
              marks: [
                {
                  type: "link",
                  attrs: {
                    href: url,
                  },
                },
              ],
            })
            .unsetLink()
            .run();
          break;
        }

        case "text": {
          currentEditor
            .chain()
            .focus()
            .unsetLink()
            .insertContent({
              type: "text",
              text: url,
            })
            .run();
          break;
        }
      }

      setLinkPasteState(null);
    },
    [linkPasteState],
  );

  const flushSave = useCallback(async (noteId: string) => {
    const pending = pendingChangesRef.current.get(noteId);

    if (!pending) return;

    pendingChangesRef.current.delete(noteId);

    const timer = saveTimersRef.current.get(noteId);

    if (timer) {
      clearTimeout(timer);
      saveTimersRef.current.delete(noteId);
    }

    try {
      await onNoteChangeRef.current(noteId, pending);
    } catch {
      const current = pendingChangesRef.current.get(noteId) ?? {};

      pendingChangesRef.current.set(noteId, {
        ...pending,
        ...current,
      });
    }
  }, []);

  const scheduleSave = useCallback(
    (noteId: string) => {
      const existingTimer = saveTimersRef.current.get(noteId);

      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        void flushSave(noteId);
      }, 500);

      saveTimersRef.current.set(noteId, timer);
    },
    [flushSave],
  );

  useEffect(() => {
    return () => {
      const leavingId = activeNoteIdRef.current;
      if (leavingId && ownedBlocksHydratedForIdRef.current === leavingId) {
        void flushSave(leavingId);
      }
    };
  }, [flushSave]);

  const collabClient = collab?.client ?? null;
  const collabBootstrapDoneRef = useRef<string | null>(null);

  const editorExtensionsResolved = useMemo(
    () =>
      createEditorExtensions(
        collabClient
          ? {
              ydoc: collabClient.ydoc,
              provider: collabClient.tiptapProvider,
              user: {
                name: collab?.userName ?? "You",
                color: collab?.userColor ?? "#2563eb",
              },
            }
          : null,
      ),
    [collabClient, collab?.userName, collab?.userColor],
  );

  const editor = useEditor(
    {
      extensions: editorExtensionsResolved,
      content: "",
      editable: canEditDoc,
      immediatelyRender: false,

      editorProps: {
        attributes: {
          class:
            "smriti-editor-content min-h-full max-w-none outline-none focus:outline-none",
          spellcheck: "true",
        },

        handleKeyDown(_view, event) {
          const activeSlash = slashStateRef.current;
          if (activeSlash) {
            const items = slashItemsRef.current;

            if (event.key === "Escape") {
              event.preventDefault();
              setSlashState(null);
              return true;
            }

            if (items.length === 0) return false;

            if (event.key === "ArrowDown") {
              event.preventDefault();
              setSlashIndex((slashIndexRef.current + 1) % items.length);
              return true;
            }

            if (event.key === "ArrowUp") {
              event.preventDefault();
              setSlashIndex(
                (slashIndexRef.current - 1 + items.length) % items.length,
              );
              return true;
            }

            if (event.key === "Enter") {
              event.preventDefault();
              const chosen = items[slashIndexRef.current] ?? items[0];
              if (chosen) {
                executeSlashItemRef.current(chosen);
              }
              return true;
            }

            return false;
          }

          const activeInline = inlinePopupStateRef.current;
          if (!activeInline) return false;
          const suggestions = inlineSuggestionsRef.current;

          if (event.key === "Escape") {
            event.preventDefault();
            setInlinePopupState(null);
            return true;
          }

          if (suggestions.length === 0) return false;

          if (event.key === "ArrowDown") {
            event.preventDefault();
            setInlinePopupIndex(
              (inlinePopupIndexRef.current + 1) % suggestions.length,
            );
            return true;
          }

          if (event.key === "ArrowUp") {
            event.preventDefault();
            setInlinePopupIndex(
              (inlinePopupIndexRef.current - 1 + suggestions.length) %
                suggestions.length,
            );
            return true;
          }

          if (event.key === "Enter") {
            event.preventDefault();
            const chosen =
              suggestions[inlinePopupIndexRef.current] ?? suggestions[0];
            if (chosen) {
              executeInlineSuggestionRef.current(chosen);
            }
            return true;
          }

          return false;
        },

        handlePaste(view, event) {
          const id = activeNoteIdRef.current;
          const currentEditor = editorRef.current;

          // Helper to insert image synchronously without async lag or stale state
          const insertImageSynchronously = (attrs: {
            assetId?: string | null;
            src?: string;
            alt?: string;
            caption?: string;
            width?: number | null;
            layout?:
              | "left"
              | "center"
              | "right"
              | "float-left"
              | "float-right"
              | "full";
          }) => {
            if (currentEditor) {
              currentEditor
                .chain()
                .focus()
                .setResizableImage(attrs)
                .run();
            } else {
              const node = view.state.schema.nodes.resizableImage.create(attrs);
              view.dispatch(view.state.tr.replaceSelectionWith(node));
            }
          };

          // 1. Check for image files in clipboardData.files or items (e.g. screenshots, "Copy Image", or copied files)
          let imageFile: File | null = null;
          if (event.clipboardData?.files?.length) {
            for (let i = 0; i < event.clipboardData.files.length; i++) {
              const file = event.clipboardData.files[i];
              if (file.type.startsWith("image/")) {
                imageFile = file;
                break;
              }
            }
          }

          if (!imageFile && event.clipboardData?.items?.length) {
            for (let i = 0; i < event.clipboardData.items.length; i++) {
              const item = event.clipboardData.items[i];
              if (item.type.startsWith("image/")) {
                imageFile = item.getAsFile();
                if (imageFile) break;
              }
            }
          }

          if (imageFile) {
            event.preventDefault();
            const file = imageFile;
            const assetId =
              typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `asset_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

            if (id) {
              // Registers blob synchronously in memory before awaiting Dexie
              void saveLocalAsset(
                id,
                file,
                file.type,
                file.name || "pasted-image.png",
                assetId,
              ).catch((err) => {
                console.error("Failed to save pasted asset to Dexie:", err);
              });

              insertImageSynchronously({
                assetId,
                layout: "center",
              });
            } else {
              insertImageSynchronously({
                src: URL.createObjectURL(file),
                layout: "center",
              });
            }

            return true;
          }

          // 1b. Check for video files in clipboardData.files or items
          let videoFile: File | null = null;
          if (event.clipboardData?.files?.length) {
            for (let i = 0; i < event.clipboardData.files.length; i++) {
              const file = event.clipboardData.files[i];
              if (file.type.startsWith("video/")) {
                videoFile = file;
                break;
              }
            }
          }

          if (!videoFile && event.clipboardData?.items?.length) {
            for (let i = 0; i < event.clipboardData.items.length; i++) {
              const item = event.clipboardData.items[i];
              if (item.type.startsWith("video/")) {
                videoFile = item.getAsFile();
                if (videoFile) break;
              }
            }
          }

          if (videoFile) {
            event.preventDefault();
            const file = videoFile;
            const assetId =
              typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `asset_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

            if (id) {
              void saveLocalAsset(
                id,
                file,
                file.type,
                file.name || "pasted-video.mp4",
                assetId,
              ).catch((err) => {
                console.error("Failed to save pasted video asset to Dexie:", err);
              });

              if (currentEditor) {
                currentEditor
                  .chain()
                  .focus()
                  .setMediaEmbed({
                    assetId,
                    provider: "video",
                    align: "center",
                  })
                  .run();
              }
            } else if (currentEditor) {
              const fallbackUrl = URL.createObjectURL(file);
              currentEditor
                .chain()
                .focus()
                .setMediaEmbed({
                  url: fallbackUrl,
                  embedUrl: fallbackUrl,
                  provider: "video",
                  align: "center",
                })
                .run();
            }

            return true;
          }

          // 1c. Check for generic file attachments (PDF, ZIP, docs, etc.)
          let otherFile: File | null = null;
          if (event.clipboardData?.files?.length) {
            for (let i = 0; i < event.clipboardData.files.length; i++) {
              const file = event.clipboardData.files[i];
              if (
                !file.type.startsWith("image/") &&
                !file.type.startsWith("video/")
              ) {
                otherFile = file;
                break;
              }
            }
          }

          if (otherFile && currentEditor && id) {
            event.preventDefault();
            void insertFileAttachmentToEditor(currentEditor, otherFile, id);
            return true;
          }

          // 2. Check for HTML with <img src="..."> (e.g. copying an image from a webpage or external document)
          const html = event.clipboardData?.getData("text/html");
          if (html && /<\s*img\b/i.test(html)) {
            try {
              const parser = new DOMParser();
              const doc = parser.parseFromString(html, "text/html");
              const img = doc.querySelector("img");
              if (img) {
                let src =
                  img.getAttribute("src") ||
                  img.getAttribute("data-src") ||
                  img.getAttribute("data-original") ||
                  "";

                // If src is a placeholder 1x1 gif or empty, fallback to data-src or data-original
                if (
                  (!src ||
                    src.startsWith("data:image/gif") ||
                    src.startsWith("data:image/svg") ||
                    src.length < 100) &&
                  (img.getAttribute("data-src") ||
                    img.getAttribute("data-original"))
                ) {
                  src =
                    img.getAttribute("data-src") ||
                    img.getAttribute("data-original") ||
                    src;
                }

                if (
                  src &&
                  (src.startsWith("http://") ||
                    src.startsWith("https://") ||
                    src.startsWith("data:image/") ||
                    src.startsWith("blob:"))
                ) {
                  event.preventDefault();
                  const alt = img.getAttribute("alt") || "";
                  const existingAssetId =
                    img.getAttribute("data-asset-id") ||
                    doc
                      .querySelector("[data-asset-id]")
                      ?.getAttribute("data-asset-id") ||
                    null;
                  const resizableContainer = doc.querySelector(
                    "[data-resizable-image]",
                  );
                  const widthAttr =
                    resizableContainer?.getAttribute("data-width") ||
                    img.getAttribute("data-width") ||
                    img.getAttribute("width");
                  const width = widthAttr ? parseInt(widthAttr, 10) : undefined;
                  const layout =
                    (resizableContainer?.getAttribute("data-layout") as ImageLayout) ||
                    (img.getAttribute("data-layout") as ImageLayout) ||
                    "center";
                  const rawCaption =
                    resizableContainer?.getAttribute("data-caption") ||
                    img.getAttribute("data-caption") ||
                    undefined;
                  let caption = rawCaption;
                  if (caption) {
                    try {
                      caption = decodeURIComponent(caption);
                    } catch {}
                  }

                  insertImageSynchronously({
                    assetId: existingAssetId,
                    src:
                      existingAssetId && src.startsWith("blob:")
                        ? undefined
                        : src,
                    alt,
                    width: Number.isNaN(width) ? undefined : width,
                    layout,
                    caption,
                  });
                  return true;
                }
              }
            } catch {
              // Fall through to default paste parser
            }
          }

          // 3. Check for URLs or base64 data URIs
          const text = event.clipboardData?.getData("text/plain")?.trim();
          if (text) {
            // Direct data:image URI
            if (/^data:image\/[a-zA-Z+]+;base64,/.test(text)) {
              event.preventDefault();
              insertImageSynchronously({
                src: text,
                layout: "center",
              });
              return true;
            }

            // Valid HTTP/HTTPS URLs (video, image, or website)
            const classified = classifyUrl(text);
            if (classified) {
              event.preventDefault();

              // If text is currently selected in editor, turn that selected text into a link immediately
              if (!view.state.selection.empty && currentEditor) {
                currentEditor
                  .chain()
                  .focus()
                  .setLink({ href: classified.url })
                  .run();
                return true;
              }

              // Otherwise calculate cursor position coordinates to anchor the popover
              let coords: { x: number; y: number } | null = null;
              try {
                const { from } = view.state.selection;
                const coordsAtPos = view.coordsAtPos(from);
                if (coordsAtPos) {
                  coords = {
                    x: coordsAtPos.left,
                    y: coordsAtPos.bottom + 8,
                  };
                }
              } catch {
                // Ignore positioning errors
              }

              setLinkPasteState({
                url: classified.url,
                category: classified.category,
                videoInfo: classified.videoInfo,
                position: coords,
              });
              return true;
            }
          }

          return false;
        },

        handleDrop(view, event, _slice, moved) {
          // If ProseMirror is moving an existing node within the document, don't intercept!
          if (moved) return false;

          const id = activeNoteIdRef.current;
          const currentEditor = editorRef.current;

          let imageFile: File | null = null;
          if (event.dataTransfer?.files?.length) {
            for (let i = 0; i < event.dataTransfer.files.length; i++) {
              const file = event.dataTransfer.files[i];
              if (file.type.startsWith("image/")) {
                imageFile = file;
                break;
              }
            }
          }

          if (imageFile) {
            event.preventDefault();
            const file = imageFile;
            const coordinates = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            });
            const pos = coordinates?.pos ?? view.state.selection.from;
            const assetId =
              typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `asset_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

            if (id) {
              void saveLocalAsset(
                id,
                file,
                file.type,
                file.name || "dropped-image.png",
                assetId,
              ).catch((err) => {
                console.error("Failed to save dropped asset to Dexie:", err);
              });
            }

            const imageAttrs = id
              ? { assetId, layout: "center" as const }
              : { src: URL.createObjectURL(file), layout: "center" as const };

            if (currentEditor && pos !== undefined) {
              currentEditor
                .chain()
                .focus()
                .insertContentAt(pos, {
                  type: "resizableImage",
                  attrs: imageAttrs,
                })
                .run();
            } else {
              const node =
                view.state.schema.nodes.resizableImage.create(imageAttrs);
              view.dispatch(view.state.tr.insert(pos, node));
            }

            return true;
          }

          let videoFile: File | null = null;
          if (event.dataTransfer?.files?.length) {
            for (let i = 0; i < event.dataTransfer.files.length; i++) {
              const file = event.dataTransfer.files[i];
              if (file.type.startsWith("video/")) {
                videoFile = file;
                break;
              }
            }
          }

          if (videoFile) {
            event.preventDefault();
            const file = videoFile;
            const coordinates = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            });
            const pos = coordinates?.pos ?? view.state.selection.from;
            const assetId =
              typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `asset_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

            if (id) {
              void saveLocalAsset(
                id,
                file,
                file.type,
                file.name || "dropped-video.mp4",
                assetId,
              ).catch((err) => {
                console.error("Failed to save dropped video to Dexie:", err);
              });
            }

            if (currentEditor && pos !== undefined) {
              const fallbackUrl = id ? undefined : URL.createObjectURL(file);
              currentEditor
                .chain()
                .focus()
                .insertContentAt(pos, {
                  type: "mediaEmbed",
                  attrs: id
                    ? {
                        assetId,
                        provider: "video",
                        align: "center",
                      }
                    : {
                        url: fallbackUrl,
                        embedUrl: fallbackUrl,
                        provider: "video",
                        align: "center",
                      },
                })
                .run();
            }

            return true;
          }

          let otherDropFile: File | null = null;
          if (event.dataTransfer?.files?.length) {
            for (let i = 0; i < event.dataTransfer.files.length; i++) {
              const file = event.dataTransfer.files[i];
              if (
                !file.type.startsWith("image/") &&
                !file.type.startsWith("video/")
              ) {
                otherDropFile = file;
                break;
              }
            }
          }

          if (otherDropFile && currentEditor && id) {
            event.preventDefault();
            void insertFileAttachmentToEditor(currentEditor, otherDropFile, id);
            return true;
          }

          return false;
        },
      },

      onUpdate({ editor: currentEditor, transaction }) {
        const id = activeNoteIdRef.current;
        if (!id) return;

        const isRemoteYjsTx = Boolean(transaction?.getMeta("y-sync$"));
        if (isRemoteYjsTx) {
          const remoteHtml = currentEditor.getHTML();
          void updateLocalNoteFromRemoteCollab(id, { content: remoteHtml });
          return;
        }

        // Detect `[[` typed in editor to trigger page reference picker, or `/` for slash blocks
        const { from, empty, $from } = currentEditor.state.selection;
        if (empty && from >= 3) {
          const twoChars = currentEditor.state.doc.textBetween(from - 2, from);
          if (twoChars === "[[") {
            try {
              const coords = currentEditor.view.coordsAtPos(from);
              setPagePickerState({
                position: { x: coords.left, y: coords.bottom + 6 },
                triggerFrom: from - 2,
              });
            } catch {
              setPagePickerState({
                position: null,
                triggerFrom: from - 2,
              });
            }
          }
        }

        if (
          empty &&
          $from.parent.isTextblock &&
          $from.parent.type.name !== "codeBlock"
        ) {
          const textBefore = $from.parent.textBetween(
            0,
            $from.parentOffset,
            "\n",
            "\ufffc",
          );
          const slashMatch = /(?:^|\s)\/([a-zA-Z0-9 _-]*)$/.exec(textBefore);
          if (slashMatch) {
            const slashLength = 1 + slashMatch[1].length;
            const rangeFrom = from - slashLength;
            try {
              const coords = currentEditor.view.coordsAtPos(from);
              setSlashState({
                query: slashMatch[1],
                range: { from: rangeFrom, to: from },
                position: { x: coords.left, y: coords.bottom + 6 },
              });
            } catch {
              setSlashState({
                query: slashMatch[1],
                range: { from: rangeFrom, to: from },
                position: null,
              });
            }
            setSlashIndex(0);
            setInlinePopupState(null);
          } else {
            setSlashState(null);
            const emojiMatch = /(?:^|\s):([a-zA-Z0-9_+-]{1,24})$/.exec(
              textBefore,
            );
            const mentionMatch = !emojiMatch
              ? /(?:^|\s)@([a-zA-Z0-9 _-]{0,24})$/.exec(textBefore)
              : null;

            if (emojiMatch || mentionMatch) {
              const kind = emojiMatch ? "emoji" : "mention";
              const query = (emojiMatch ?? mentionMatch)![1];
              const rangeFrom = from - (1 + query.length);
              try {
                const coords = currentEditor.view.coordsAtPos(from);
                setInlinePopupState({
                  kind,
                  query,
                  range: { from: rangeFrom, to: from },
                  position: { x: coords.left, y: coords.bottom + 6 },
                });
              } catch {
                setInlinePopupState({
                  kind,
                  query,
                  range: { from: rangeFrom, to: from },
                  position: null,
                });
              }
              setInlinePopupIndex(0);
            } else {
              setInlinePopupState(null);
            }
          }
        } else {
          setSlashState(null);
          setInlinePopupState(null);
        }

        // Never overwrite saved note content in IndexedDB before initial hydration/Collab bootstrap settles!
        if (ownedBlocksHydratedForIdRef.current !== id) {
          return;
        }

        const content = currentEditor.getHTML();
        const current = pendingChangesRef.current.get(id) ?? {};
        const nextPending: PendingChanges = {
          ...current,
          content,
        };

        if (!manualTitleRef.current) {
          const derived = deriveTitleFromNoteContent(content);
          if (derived && derived !== autoTitleRef.current) {
            autoTitleRef.current = derived;
            setTitle(derived);
            nextPending.title = derived;
          } else if (!derived && autoTitleRef.current) {
            autoTitleRef.current = "";
            setTitle("");
            nextPending.title = "";
          }
        }

        pendingChangesRef.current.set(id, nextPending);
        if (collabClient) {
          collabClient.setProjectedFields({
            content,
            ...(nextPending.title !== undefined
              ? { title: nextPending.title }
              : {}),
          });
        }

        // Owned subpage lifecycle sync: deleting a subpage block removes its owned subpage permanently;
        // Undo/Redo restores or removes it using the cached snapshot.
        if (ownedBlocksHydratedForIdRef.current === id) {
          const prevOwned = lastOwnedBlockIdsRef.current;
          const nextOwned = extractOwnedPageBlockIds(currentEditor.state.doc);
          for (const removedId of prevOwned) {
            if (!nextOwned.has(removedId)) {
              const removedSnap: LocalNote | undefined =
                notesRef.current.find(
                  (n) => n.id === removedId && n.parentId === id,
                ) ?? cachedChildrenSnapshotRef.current.get(removedId);
              if (removedSnap && removedSnap.parentId === id) {
                removedSubpageSnapshotsRef.current.set(removedId, removedSnap);
                void onDeleteOwnedSubpageRef.current?.(removedId);
              }
            }
          }
          for (const restoredId of nextOwned) {
            if (!prevOwned.has(restoredId)) {
              const stillActive = notesRef.current.some(
                (n) => n.id === restoredId && !n.isTrashed,
              );
              const restoredSnap: LocalNote | undefined =
                removedSubpageSnapshotsRef.current.get(restoredId);
              if (!stillActive && restoredSnap) {
                void onRestoreSubpageSnapshotRef.current?.(restoredSnap);
              }
            }
          }
          lastOwnedBlockIdsRef.current = nextOwned;
        }

        scheduleSave(id);
      },

      onSelectionUpdate({ editor: currentEditor }) {
        if (
          currentEditor.state.selection.empty &&
          selectionMenuRef.current !== null
        ) {
          setSelectionMenu(null);
        }
        const { from, empty } = currentEditor.state.selection;
        const activeSlash = slashStateRef.current;
        if (
          activeSlash &&
          (!empty ||
            from < activeSlash.range.from + 1 ||
            from > activeSlash.range.to + 1)
        ) {
          setSlashState(null);
        }
        const activeInline = inlinePopupStateRef.current;
        if (
          activeInline &&
          (!empty ||
            from < activeInline.range.from + 1 ||
            from > activeInline.range.to + 1)
        ) {
          setInlinePopupState(null);
        }
      },
    },
    [scheduleSave, collabClient],
  );

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    selectionMenuRef.current = selectionMenu;
  }, [selectionMenu]);

  // Open floating SelectionContextMenu on desktop (>= 1024px) only; mobile/tablet use bottom toolbar
  useEffect(() => {
    if (!editor || editor.isDestroyed || isCompactViewport) return;
    const dom = editor.view.dom;

    const showSelectionMenuFromEditor = () => {
      if (editor.isDestroyed) return;
      const { from, to, empty } = editor.state.selection;
      if (empty || from >= to) return;
      const text = editor.state.doc.textBetween(from, to, "\n");
      if (!text.trim()) return;
      try {
        const startCoords = editor.view.coordsAtPos(from);
        const endCoords = editor.view.coordsAtPos(to);
        setContextMenu(null);
        setSlashState(null);
        setSelectionMenu({
          x: Math.min(startCoords.left, endCoords.left),
          y: Math.max(startCoords.bottom, endCoords.bottom),
        });
      } catch {
        // Ignore coordinate lookup errors
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button === 0) {
        isPointerSelectingRef.current = true;
        setSelectionMenu(null);
      }
    };

    const handleDblClick = () => {
      window.requestAnimationFrame(showSelectionMenuFromEditor);
      window.setTimeout(showSelectionMenuFromEditor, 40);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectionMenu(null);
        return;
      }
      if (
        (e.shiftKey &&
          (e.key.startsWith("Arrow") ||
            e.key === "Home" ||
            e.key === "End" ||
            e.key === "PageUp" ||
            e.key === "PageDown")) ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a")
      ) {
        window.requestAnimationFrame(showSelectionMenuFromEditor);
      }
    };

    const handleDelayedSelectionCheck = () => {
      if (!isPointerSelectingRef.current) return;
      isPointerSelectingRef.current = false;
      window.requestAnimationFrame(showSelectionMenuFromEditor);
      window.setTimeout(showSelectionMenuFromEditor, 40);
    };

    dom.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handleDelayedSelectionCheck);
    dom.addEventListener("dblclick", handleDblClick);
    dom.addEventListener("keyup", handleKeyUp);

    return () => {
      dom.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handleDelayedSelectionCheck);
      dom.removeEventListener("dblclick", handleDblClick);
      dom.removeEventListener("keyup", handleKeyUp);
    };
  }, [editor, isCompactViewport]);

  // Only hydrate editor content when switching notes or applying an external update
  // while the user is not actively editing this note. This prevents autosave
  // cycles from resetting selection/list state mid-typing.
  useEffect(() => {
    if (!note) {
      loadedNoteIdRef.current = null;
      return;
    }

    const previousId = loadedNoteIdRef.current;
    const switchedNote = previousId !== note.id;

    if (switchedNote) {
      if (previousId && pendingChangesRef.current.has(previousId)) {
        void flushSave(previousId);
      }

      loadedNoteIdRef.current = note.id;
      ownedBlocksHydratedForIdRef.current = null;
      lastOwnedBlockIdsRef.current = new Set();
      cachedChildrenSnapshotRef.current.clear();
      removedSubpageSnapshotsRef.current.clear();
      for (const item of notesRef.current) {
        if (item.parentId === note.id && !item.isTrashed) {
          cachedChildrenSnapshotRef.current.set(item.id, item);
        }
      }
      const initialCleanTitle = isUntitledPlaceholder(note.title)
        ? ""
        : (note.title ?? "");
      manualTitleRef.current = !isUntitledPlaceholder(note.title);
      autoTitleRef.current = initialCleanTitle;
      setTitle(initialCleanTitle);
      setContextMenu(null);
      setSelectionMenu(null);
      setSlashState(null);
      setInlinePopupState(null);
      setPagePickerState(null);
      setLinkPasteState(null);
    } else if (
      !titleInputFocusedRef.current &&
      !pendingChangesRef.current.get(note.id)?.title &&
      !isUntitledPlaceholder(note.title) &&
      titleRef.current !== (note.title ?? "")
    ) {
      manualTitleRef.current = true;
      autoTitleRef.current = note.title ?? "";
      setTitle(note.title ?? "");
    }

    if (!editor) return;

    if (collab) {
      if (!collabClient || !collab.collabReady) {
        ownedBlocksHydratedForIdRef.current = null;
        return;
      }
      const hasCollabPlugin = editor.extensionManager.extensions.some(
        (ext) => ext.name === "collaboration",
      );
      if (!hasCollabPlugin) {
        ownedBlocksHydratedForIdRef.current = null;
        return;
      }
      const bootstrapKey = `${note.id}:${collabClient.clientId}`;
      if (collabBootstrapDoneRef.current === bootstrapKey) return;

      const fragment = collabClient.ydoc.getXmlFragment("prosemirror");
      const savedContent = note.content ?? "";

      if (
        !collab.hadServerCrdtState &&
        isYjsFragmentEffectivelyEmpty(fragment, editor) &&
        savedContent.trim().length > 0
      ) {
        queueMicrotask(() => {
          if (editor.isDestroyed) return;
          const stillHasCollab = editor.extensionManager.extensions.some(
            (ext) => ext.name === "collaboration",
          );
          if (!stillHasCollab) return;
          collabBootstrapDoneRef.current = bootstrapKey;
          editor.commands.setContent(savedContent, { emitUpdate: false });
          clearCollabUndoHistory(editor);
          lastOwnedBlockIdsRef.current = extractOwnedPageBlockIds(editor.state.doc);
          ownedBlocksHydratedForIdRef.current = note.id;
          void collabClient.bootstrapServerOnce({
            content: savedContent,
            title: note.title,
            icon: note.icon,
            cover: note.cover,
          });
        });
      } else {
        collabBootstrapDoneRef.current = bootstrapKey;
        lastOwnedBlockIdsRef.current = extractOwnedPageBlockIds(editor.state.doc);
        ownedBlocksHydratedForIdRef.current = note.id;
        const meta = readDocMetaFromYDoc(collabClient.ydoc);
        if (!meta.title && note.title && canEditDoc) {
          patchDocMetaInYDoc(
            collabClient.ydoc,
            {
              title: note.title,
              icon: note.icon ?? null,
              cover: note.cover ?? null,
            },
            "local",
          );
        }
      }
      return;
    }

    const savedContent = note.content ?? "";

    if (!switchedNote) {
      if (editor.isFocused || pendingChangesRef.current.has(note.id)) {
        return;
      }
      if (editor.getHTML() === savedContent) {
        return;
      }
    }

    let cancelled = false;

    // Code blocks render through a React node view, which uses flushSync.
    // React forbids that inside an effect, so run it right after the effect.
    queueMicrotask(() => {
      if (cancelled || editor.isDestroyed) return;

      editor.commands.setContent(savedContent, {
        emitUpdate: false,
      });

      lastOwnedBlockIdsRef.current = extractOwnedPageBlockIds(editor.state.doc);
      ownedBlocksHydratedForIdRef.current = note.id;

      // Automatically repair any irregular or broken table structures safely
      try {
        editor.commands.fixTables();
      } catch {
        // Ignored
      }
    });

    return () => {
      cancelled = true;
    };
  }, [editor, flushSave, note, collab, collabClient, canEditDoc]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(canEditDoc);
  }, [editor, canEditDoc]);

  // Sync doc-meta (title, icon, cover) live across collaborators
  useEffect(() => {
    if (!collabClient || !note) return;
    const yMeta = getDocMetaMap(collabClient.ydoc);

    const observer = (
      _events: unknown,
      transaction: { origin?: unknown },
    ) => {
      if (transaction?.origin !== "remote") return;
      const meta = readDocMetaFromYDoc(collabClient.ydoc);
      const patch: Partial<Omit<LocalNote, "id" | "createdAt">> = {};
      if (meta.title !== undefined && meta.title !== titleRef.current) {
        manualTitleRef.current = meta.title.trim().length > 0;
        autoTitleRef.current = meta.title;
        setTitle(meta.title);
        patch.title = meta.title;
      }
      if (meta.icon !== undefined && meta.icon !== note.icon) {
        patch.icon = meta.icon;
      }
      if (meta.cover !== undefined && meta.cover !== note.cover) {
        patch.cover = meta.cover;
      }
      if (Object.keys(patch).length > 0) {
        void updateLocalNoteFromRemoteCollab(note.id, patch);
      }
    };

    yMeta.observe(observer);
    return () => {
      yMeta.unobserve(observer);
    };
  }, [collabClient, note]);

  // Register anchor jump handler so clicking a thread in the Chat Sidebar focuses/scrolls to its block
  useEffect(() => {
    if (!collab || !editor) return;
    collab.registerAnchorJumpHandler((_anchorType, anchorData) => {
      const container = editor.view.dom;
      const needle = anchorData.quoteText?.trim().toLowerCase();
      if (!needle) {
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const candidates = Array.from(
        container.querySelectorAll("p, h1, h2, h3, h4, li, blockquote, pre"),
      ) as HTMLElement[];
      const target = candidates.find((el) =>
        el.textContent?.toLowerCase().includes(needle),
      );
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.style.transition = "background-color 280ms ease";
        const prevBg = target.style.backgroundColor;
        target.style.backgroundColor =
          "color-mix(in srgb, var(--accent) 18%, transparent)";
        window.setTimeout(() => {
          target.style.backgroundColor = prevBg;
        }, 1600);
      }
    });
    return () => collab.registerAnchorJumpHandler(null);
  }, [collab, editor]);

  useEffect(() => {
    const timers = saveTimersRef.current;
    const pending = pendingChangesRef.current;

    const flushAllPending = () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();

      if (pending.size === 0) return;

      const pendingToFlush = new Map(pending);
      pending.clear();

      for (const [noteId, changes] of pendingToFlush) {
        void onNoteChangeRef.current(noteId, changes);
      }
    };

    window.addEventListener("pagehide", flushAllPending);

    return () => {
      window.removeEventListener("pagehide", flushAllPending);
      flushAllPending();
    };
  }, []);

  function handleTitleChange(value: string) {
    setTitle(value);
    autoTitleRef.current = value;
    manualTitleRef.current = value.trim().length > 0;

    const id = activeNoteIdRef.current;
    if (!id) return;

    const current = pendingChangesRef.current.get(id) ?? {};

    pendingChangesRef.current.set(id, {
      ...current,
      title: value,
    });

    if (collabClient && canEditDoc) {
      patchDocMetaInYDoc(collabClient.ydoc, { title: value }, "local");
      collabClient.setProjectedFields({ title: value });
    }

    scheduleSave(id);
  }

  const handleOpenPagePickerFromToolbar = useCallback(() => {
    if (!editor) return;
    try {
      const { from } = editor.state.selection;
      const coords = editor.view.coordsAtPos(from);
      setPagePickerState({
        position: { x: coords.left, y: coords.bottom + 8 },
        triggerFrom: null,
      });
    } catch {
      setPagePickerState({ position: null, triggerFrom: null });
    }
  }, [editor]);

  const handleInsertPageLink = useCallback(
    (target: LocalNote) => {
      if (!editor) {
        setPagePickerState(null);
        return;
      }

      const chain = editor.chain().focus();
      if (pagePickerState && pagePickerState.triggerFrom !== null) {
        const { from } = editor.state.selection;
        if (from >= pagePickerState.triggerFrom) {
          chain.deleteRange({ from: pagePickerState.triggerFrom, to: from });
        }
      }

      const { $from } = editor.state.selection;
      const isEmptyLine =
        $from.parent.type.name === "paragraph" &&
        ($from.parent.textContent.trim() === "" ||
          $from.parent.textContent.trim() === "[[");

      const pageTitle = target.title?.trim() || "Untitled Page";

      if (isEmptyLine) {
        chain
          .setPageBlock({
            pageId: target.id,
            title: pageTitle,
          })
          .run();
      } else {
        chain
          .setPageLink({
            pageId: target.id,
            title: pageTitle,
          })
          .insertContent(" ")
          .run();
      }

      setPagePickerState(null);
    },
    [editor, pagePickerState],
  );

  const insertSubpageBlockAndSave = useCallback(
    async (created: LocalNote) => {
      if (editor && note) {
        editor
          .chain()
          .focus()
          .setPageBlock({
            pageId: created.id,
            title:
              created.title?.trim() ||
              (isSketchbookNote(created) ? "Sketchbook" : "Subpage"),
          })
          .run();

        const html = editor.getHTML();
        await onNoteChange(note.id, { content: html });
      }
    },
    [editor, note, onNoteChange],
  );

  const handleCreateAndLinkSubpage = useCallback(
    async (subpageTitle: string, kind: NoteKind = "note") => {
      if (!note || !onCreateSubpage) {
        setPagePickerState(null);
        return;
      }

      const created = await onCreateSubpage(note.id, subpageTitle, {
        openAfterCreate: false,
        kind,
      });
      if (created) {
        if (pagePickerState && pagePickerState.triggerFrom !== null) {
          handleInsertPageLink(created);
        } else {
          await insertSubpageBlockAndSave(created);
        }
        await flushSave(note.id);
        onOpenNoteById?.(created.id);
      } else {
        setPagePickerState(null);
      }
    },
    [
      note,
      onCreateSubpage,
      pagePickerState,
      handleInsertPageLink,
      insertSubpageBlockAndSave,
      flushSave,
      onOpenNoteById,
    ],
  );

  const handlePageNavCreateSubpage = useCallback(
    async (
      parentId: string,
      subTitle?: string,
      options?: {
        id?: string;
        openAfterCreate?: boolean;
        kind?: NoteKind;
        initialContent?: string;
        skipInsertBlock?: boolean;
      },
    ) => {
      if (!onCreateSubpage) return null;
      await flushSave(parentId);
      const created = await onCreateSubpage(parentId, subTitle, {
        id: options?.id,
        openAfterCreate: false,
        kind: options?.kind,
        initialContent: options?.initialContent,
      });
      if (created) {
        if (note?.id === parentId) {
          cachedChildrenSnapshotRef.current.set(created.id, created);
        }
        if (!options?.skipInsertBlock) {
          await insertSubpageBlockAndSave(created);
        }
        if (options?.openAfterCreate !== false) {
          onOpenNoteById?.(created.id);
        }
      }
      return created;
    },
    [
      flushSave,
      insertSubpageBlockAndSave,
      note?.id,
      onCreateSubpage,
      onOpenNoteById,
    ],
  );

  const pageNavValue = useMemo(
    () => ({
      notes,
      folders,
      currentNoteId: note?.id ?? null,
      onOpenNoteById: (id: string) => onOpenNoteById?.(id),
      onCreateSubpage: handlePageNavCreateSubpage,
      onCreatePrimaryPage: async (
        subTitle?: string,
        options?: {
          id?: string;
          folderId?: string | null;
          openAfterCreate?: boolean;
          kind?: NoteKind;
          initialContent?: string;
        },
      ) => {
        if (!onCreatePrimaryPage) return null;
        return onCreatePrimaryPage(subTitle, options);
      },
      onDeleteOwnedSubpage: async (subpageId: string) => {
        await onDeleteOwnedSubpage?.(subpageId);
      },
      onRestoreSubpageSnapshot: async (snapshot: LocalNote) => {
        if (!onRestoreSubpageSnapshot) return null;
        return onRestoreSubpageSnapshot(snapshot);
      },
      onConvertSubpageToPrimary: async (
        subpageId: string,
        folderId?: string | null,
      ) => {
        await onConvertSubpageToPrimary?.(subpageId, folderId);
      },
      onMoveNoteToFolder: async (noteId: string, folderId: string | null) => {
        await onMoveNoteToFolder?.(noteId, folderId);
      },
      onTogglePinById: async (noteId: string) => {
        await onTogglePinById?.(noteId);
      },
      onUpdateNoteMeta: async (
        noteId: string,
        changes: Partial<Omit<LocalNote, "id" | "createdAt">>,
      ) => {
        await onNoteChange(noteId, changes);
      },
      onOpenPagePicker: handleOpenPagePickerFromToolbar,
      onSendSelectionToPage: async (
        targetNoteId: string,
        selectedText: string,
      ) => {
        const target =
          notes.find((n) => n.id === targetNoteId && !n.isTrashed) ??
          (await db.notes.get(targetNoteId));
        const clean = selectedText.trim();
        if (!target || target.isTrashed || !clean) return false;
        const escaped = clean
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .split(/\n+/)
          .filter(Boolean)
          .map((line) => `<p>${line}</p>`)
          .join("");
        const nextContent = `${target.content ?? ""}${escaped}`;
        await onNoteChange(target.id, { content: nextContent });
        return true;
      },
    }),
    [
      notes,
      folders,
      note?.id,
      onNoteChange,
      onOpenNoteById,
      handlePageNavCreateSubpage,
      onCreatePrimaryPage,
      onDeleteOwnedSubpage,
      onRestoreSubpageSnapshot,
      onConvertSubpageToPrimary,
      onMoveNoteToFolder,
      onTogglePinById,
      handleOpenPagePickerFromToolbar,
    ],
  );

  const handleCreateSubpageFromSlash = useCallback(
    async (kind: NoteKind) => {
      if (!note || !onCreateSubpage) return;
      const created = await onCreateSubpage(note.id, undefined, {
        openAfterCreate: false,
        kind,
      });
      if (created) {
        await insertSubpageBlockAndSave(created);
        await flushSave(note.id);
        onOpenNoteById?.(created.id);
      }
    },
    [flushSave, insertSubpageBlockAndSave, note, onCreateSubpage, onOpenNoteById],
  );

  const slashItems = useMemo(
    () =>
      filterSlashMenuItems(
        buildSlashMenuItems(Boolean(onCreateSubpage)),
        slashState?.query ?? "",
      ),
    [onCreateSubpage, slashState?.query],
  );

  const executeSlashItem = useCallback(
    (item: SlashMenuItem) => {
      const currentEditor = editorRef.current;
      const activeSlash = slashStateRef.current;
      if (currentEditor && activeSlash) {
        item.run(currentEditor, activeSlash.range);
      }
      setSlashState(null);
      if (item.subpageKind) {
        void handleCreateSubpageFromSlash(item.subpageKind);
      }
    },
    [handleCreateSubpageFromSlash],
  );

  const inlineSuggestions = useMemo<InlineSuggestionItem[]>(() => {
    if (!inlinePopupState) return [];
    if (inlinePopupState.kind === "emoji") {
      return searchEmojis(inlinePopupState.query, -1, 10).map((entry) => ({
        key: `emoji-${entry.unicode}-${entry.label}`,
        kind: "emoji",
        unicode: entry.unicode,
        label: entry.label,
        hint: entry.shortcodes[0] ? `:${entry.shortcodes[0]}` : entry.label,
      }));
    }

    const q = inlinePopupState.query.trim().toLowerCase();
    const out: InlineSuggestionItem[] = [];
    const seenUsers = new Set<string>();

    if (collab?.userName) {
      const selfLabel = collab.userName;
      seenUsers.add(selfLabel.toLowerCase());
      if (!q || selfLabel.toLowerCase().includes(q)) {
        out.push({
          key: `user-self`,
          kind: "mention",
          id: collab.currentUserId ?? "self",
          label: selfLabel,
          mentionKind: "user",
          hint: "You",
        });
      }
    }

    for (const remote of collab?.snapshot?.remotePresence ?? []) {
      const name = remote.name?.trim();
      if (!name || seenUsers.has(name.toLowerCase())) continue;
      seenUsers.add(name.toLowerCase());
      if (!q || name.toLowerCase().includes(q)) {
        out.push({
          key: `user-${remote.userId}`,
          kind: "mention",
          id: remote.userId,
          label: name,
          mentionKind: "user",
          hint: "Collaborator",
        });
      }
    }

    for (const p of notes) {
      if (p.isTrashed) continue;
      const pageTitle = p.title?.trim() || "Untitled page";
      if (!q || pageTitle.toLowerCase().includes(q)) {
        out.push({
          key: `page-${p.id}`,
          kind: "mention",
          id: p.id,
          label: pageTitle,
          mentionKind: "page",
          hint: isSketchbookNote(p) ? "Sketchbook" : "Page",
        });
      }
      if (out.length >= 10) break;
    }

    return out.slice(0, 10);
  }, [collab, inlinePopupState, notes]);

  const executeInlineSuggestion = useCallback((item: InlineSuggestionItem) => {
    const currentEditor = editorRef.current;
    const active = inlinePopupStateRef.current;
    if (currentEditor && active) {
      if (item.kind === "emoji") {
        recordRecentEmoji(item.unicode);
        currentEditor
          .chain()
          .focus()
          .deleteRange(active.range)
          .insertContent(`${item.unicode} `)
          .run();
      } else {
        currentEditor
          .chain()
          .focus()
          .deleteRange(active.range)
          .insertMentionPill({
            id: item.id,
            label: item.label,
            kind: item.mentionKind,
          })
          .run();
      }
    }
    setInlinePopupState(null);
  }, []);

  useEffect(() => {
    slashStateRef.current = slashState;
    slashIndexRef.current = slashIndex;
    slashItemsRef.current = slashItems;
    executeSlashItemRef.current = executeSlashItem;
    inlinePopupStateRef.current = inlinePopupState;
    inlinePopupIndexRef.current = inlinePopupIndex;
    inlineSuggestionsRef.current = inlineSuggestions;
    executeInlineSuggestionRef.current = executeInlineSuggestion;
  }, [
    executeInlineSuggestion,
    executeSlashItem,
    inlinePopupIndex,
    inlinePopupState,
    inlineSuggestions,
    slashIndex,
    slashItems,
    slashState,
  ]);

  const handleCopyPageContents = useCallback(async () => {
    const text = [title.trim(), editor?.getText() ?? ""]
      .filter(Boolean)
      .join("\n\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard permission errors
    }
  }, [editor, title]);

  const handleContextMenu = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!editor || !enableNoteContextMenu || isCompactViewport) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        target.closest("input, textarea, select") &&
        !target.closest(".ProseMirror")
      ) {
        return;
      }

      event.preventDefault();
      setSlashState(null);
      setInlinePopupState(null);
      setPagePickerState(null);
      setLinkPasteState(null);

      // Right-clicking non-empty selected text inside the editor opens the compact SelectionContextMenu.
      const { from, to, empty } = editor.state.selection;
      if (
        !empty &&
        target?.closest(".ProseMirror") &&
        editor.state.doc.textBetween(from, to, "\n").trim().length > 0
      ) {
        setContextMenu(null);
        setSelectionMenu({ x: event.clientX, y: event.clientY });
        return;
      }

      setSelectionMenu(null);

      // If selection is empty, place caret at the right-clicked cell/block so table & formatting actions act where the user clicked.
      if (empty) {
        try {
          const hit = editor.view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });
          if (hit && typeof hit.pos === "number") {
            editor.commands.setTextSelection(hit.pos);
          }
        } catch {
          // Ignore coordinate mapping errors
        }
      }

      setContextMenu({ x: event.clientX, y: event.clientY });
    },
    [editor, enableNoteContextMenu, isCompactViewport],
  );

  if (!note) {
    return (
      <section className="flex h-full flex-col bg-[var(--background)] text-[var(--foreground)]">
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface)]">
              <FileText className="h-6 w-6 text-[var(--muted)]" />
            </div>

            <div>
              <h2 className="text-sm font-medium text-[var(--foreground)]">
                No page open
              </h2>

              <p className="mt-1 text-xs text-[var(--muted)]">
                Choose a page from the sidebar to start writing.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const fontClass =
    editorFont === "serif"
      ? "font-serif"
      : editorFont === "mono"
        ? "font-mono"
        : "font-sans";

  return (
    <PageNavigationProvider value={pageNavValue}>
    <section className="relative flex h-full min-w-0 flex-col bg-[var(--background)] text-[var(--foreground)]">
      <PageTopbar
        note={note}
        notes={notes}
        folders={folders}
        editor={editor}
        liveTitle={title}
        onOpenNoteById={onOpenNoteById}
        onCreateSubpage={pageNavValue.onCreateSubpage}
        onTogglePin={onTogglePin}
        onTrashNote={onTrashNote}
        onGoHome={onGoHome}
      />

      <div
        ref={scrollContainerRef}
        data-editor-scroll
        onContextMenu={handleContextMenu}
        className="relative flex-1 overflow-y-auto bg-[var(--background)]"
      >
        <PageCoverBanner
          noteId={note.id}
          cover={note.cover}
          readOnly={!canEditDoc}
          onChangeCover={(nextCover) => {
            if (!canEditDoc) return;
            void onNoteChange(note.id, { cover: nextCover });
            if (collabClient) {
              patchDocMetaInYDoc(collabClient.ydoc, { cover: nextCover }, "local");
              collabClient.setProjectedFields({ cover: nextCover });
            }
          }}
        />

        <div
          className={`smriti-page-sheet group/page-header mx-auto w-full px-4 sm:px-8 md:px-12 ${
            note.cover ? "pb-6 pt-4 sm:pb-10 sm:pt-6" : "py-5 sm:py-9"
          } ${
            fullWidth ? "max-w-none" : "max-w-[var(--page-measure)]"
          } ${fontClass}`}
        >
          {/* Single Page & Subpages Indicator when positioned above title */}
          {(pageIndicatorPlacement === "page-left" ||
            pageIndicatorPlacement === "page-right") && (
            <div
              className={`mb-3 flex flex-wrap items-center gap-2 ${
                pageIndicatorPlacement === "page-right"
                  ? "justify-end"
                  : "justify-start"
              }`}
            >
              <NotionPagesMenu
                currentNote={note}
                notes={notes}
                folders={folders}
                align={
                  pageIndicatorPlacement === "page-right" ? "right" : "left"
                }
                onOpenNoteById={onOpenNoteById}
                onCreateSubpage={pageNavValue.onCreateSubpage}
                onDeleteSubpage={onDeleteOwnedSubpage}
              />
            </div>
          )}

          <PageIconAndControls
            noteId={note.id}
            icon={note.icon}
            cover={note.cover}
            readOnly={!canEditDoc}
            onChangeIcon={(nextIcon) => {
              if (!canEditDoc) return;
              void onNoteChange(note.id, { icon: nextIcon });
              if (collabClient) {
                patchDocMetaInYDoc(collabClient.ydoc, { icon: nextIcon }, "local");
                collabClient.setProjectedFields({ icon: nextIcon });
              }
            }}
            onChangeCover={(nextCover) => {
              if (!canEditDoc) return;
              void onNoteChange(note.id, { cover: nextCover });
              if (collabClient) {
                patchDocMetaInYDoc(collabClient.ydoc, { cover: nextCover }, "local");
                collabClient.setProjectedFields({ cover: nextCover });
              }
            }}
          />

          <textarea
            ref={titleTextareaRef}
            rows={1}
            value={title}
            disabled={!canEditDoc}
            onChange={(event) =>
              handleTitleChange(event.target.value.replace(/\r?\n/g, " "))
            }
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                editor?.commands.focus("start");
              }
            }}
            onFocus={() => {
              titleInputFocusedRef.current = true;
            }}
            onBlur={() => {
              titleInputFocusedRef.current = false;
            }}
            placeholder="Name this page..."
            dir="ltr"
            className={`ds-display mb-4 w-full resize-none overflow-hidden break-words border-0 bg-transparent text-left leading-[1.15] text-[var(--foreground)] outline-none placeholder:text-[var(--muted)] sm:mb-6 ${
              smallText ? "text-xl sm:text-3xl" : "text-2xl sm:text-4xl"
            }`}
          />

          {editor && (
            <>
              {canEditDoc && (
                <>
                  <TableFloatingBar editor={editor} />
                  <BlockDragHandle
                    editor={editor}
                    scrollContainerRef={scrollContainerRef}
                    noteId={note.id}
                    noteUpdatedAt={note.updatedAt}
                  />
                </>
              )}
              <div
                onClick={(event) => {
                  const target = event.target as HTMLElement | null;
                  const commentSpan = target?.closest(
                    "[data-comment-thread-id]",
                  );
                  if (commentSpan && collab) {
                    collab.setChatTab("threads");
                    collab.setChatOpen(true);
                  }
                }}
              >
                <EditorContent
                  editor={editor}
                  className={`min-h-[300px] text-[var(--foreground)] sm:min-h-[500px] ${
                    smallText
                      ? "text-[14px] leading-[1.45]"
                      : "text-[16px] leading-[1.45]"
                  }`}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {editor && (
        <NoteOutlineMinimap
          editor={editor}
          scrollContainerRef={scrollContainerRef}
        />
      )}

      {!isOnline && showOfflineIndicator && (
        <div className="pointer-events-none absolute bottom-16 right-3 z-40 sm:bottom-16 lg:bottom-5 lg:right-5">
          <div
            className="flex items-center justify-center p-1.5 text-muted-foreground"
            role="status"
            aria-label="Offline"
            title="Offline — changes stay on this device until sync is available"
          >
            <CloudOff className="h-5 w-5" strokeWidth={2.1} />
          </div>
        </div>
      )}

      {/* Apple Notes-inspired Docked Nested Bottom Toolbar for Mobile & Tablet (< 1024px) */}
      <CompactNoteBottomBar
        note={note}
        editor={editor}
        liveTitle={title}
        canEdit={canEditDoc}
        onCreateSubpage={pageNavValue.onCreateSubpage}
        onTrashNote={onTrashNote}
      />

      {!isCompactViewport && editor && selectionMenu && (
        <SelectionContextMenu
          editor={editor}
          anchor={selectionMenu}
          onClose={() => setSelectionMenu(null)}
          onOpenFullContextMenu={(pos) => setContextMenu(pos)}
          onOpenPagePicker={handleOpenPagePickerFromToolbar}
        />
      )}

      {!isCompactViewport && editor && contextMenu && (
        <PageContextMenu
          editor={editor}
          x={contextMenu.x}
          y={contextMenu.y}
          isPinned={Boolean(note.isPinned)}
          onClose={() => setContextMenu(null)}
          onCopyPageContents={() => void handleCopyPageContents()}
          onCreateSubpage={
            onCreateSubpage
              ? (kind) => void handleCreateSubpageFromSlash(kind)
              : undefined
          }
          onTogglePin={onTogglePin}
          onTrashNote={onTrashNote}
        />
      )}

      {editor && slashState && (
        <SlashCommandMenu
          items={slashItems}
          position={slashState.position}
          selectedIndex={slashIndex}
          onSelectIndex={setSlashIndex}
          onExecute={executeSlashItem}
          onClose={() => setSlashState(null)}
        />
      )}

      {editor && inlinePopupState && inlineSuggestions.length > 0 && (
        <div
          data-testid="inline-suggestion-popover"
          className="fixed z-50 w-72 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-1.5 shadow-2xl backdrop-blur-md"
          style={{
            left: Math.min(
              inlinePopupState.position?.x ?? 120,
              (typeof window !== "undefined" ? window.innerWidth : 1024) - 300,
            ),
            top: inlinePopupState.position?.y ?? 200,
          }}
        >
          <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-[var(--muted)] uppercase">
            {inlinePopupState.kind === "emoji"
              ? "Emoji Shortcode"
              : "Mention Person or Page"}
          </div>
          <div className="max-h-56 overflow-y-auto">
            {inlineSuggestions.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                data-testid="inline-suggestion-item"
                onMouseDown={(e) => {
                  e.preventDefault();
                  executeInlineSuggestion(item);
                }}
                onMouseEnter={() => setInlinePopupIndex(idx)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                  idx === inlinePopupIndex
                    ? "bg-[var(--surface-hover)] text-[var(--foreground)]"
                    : "text-[var(--foreground)]/85 hover:bg-[var(--surface-hover)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-sm leading-none">
                    {item.kind === "emoji"
                      ? item.unicode
                      : item.mentionKind === "user"
                        ? "@"
                        : "#"}
                  </span>
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span className="shrink-0 text-[10px] text-[var(--muted)]">
                  {item.hint}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Floating Link / Media Paste popover */}
      {linkPasteState && (
        <LinkPastePopover
          url={linkPasteState.url}
          category={linkPasteState.category}
          videoInfo={linkPasteState.videoInfo}
          position={linkPasteState.position}
          onSelect={handleSelectPasteMode}
          onClose={() => setLinkPasteState(null)}
        />
      )}

      {/* Floating Page Reference Picker ([[ or menu) */}
      <PageLinkPicker
        open={Boolean(pagePickerState)}
        notes={notes}
        currentNoteId={note.id}
        position={pagePickerState?.position ?? null}
        onSelectPage={handleInsertPageLink}
        onCreateSubpage={
          onCreateSubpage
            ? (subTitle) => void handleCreateAndLinkSubpage(subTitle, "note")
            : undefined
        }
        onCreateSketchbookSubpage={
          onCreateSubpage
            ? (subTitle) =>
                void handleCreateAndLinkSubpage(subTitle, "sketchbook")
            : undefined
        }
        onClose={() => setPagePickerState(null)}
      />
    </section>
    </PageNavigationProvider>
  );
}

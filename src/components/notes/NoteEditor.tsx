"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { ChevronRight, CloudOff, FileText, Folder, LayoutGrid, PenTool } from "lucide-react";

import type { LocalFolder, LocalNote, NoteKind } from "@/database/dexie";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { saveLocalAsset } from "@/database/assets";
import { SubpagesMenuButton } from "@/components/notes/SubpagesMenuButton";

import EditorContextMenu from "@/components/editor/EditorContextMenu";
import EditorToolbar from "@/components/editor/EditorToolbar";
import TableContextMenu from "@/components/editor/TableContextMenu";
import BlockDragHandle from "@/components/editor/BlockDragHandle";
import NoteOutlineMinimap from "@/components/editor/NoteOutlineMinimap";
import { PageNavigationProvider } from "@/components/editor/PageNavigationContext";
import PageLinkPicker from "@/components/editor/PageLinkPicker";
import { editorExtensions } from "@/components/editor/EditorExtensions";
import type { ImageLayout } from "@/components/editor/ResizableImageWrapper";
import {
  classifyUrl,
  type UrlCategory,
  type ParsedVideoInfo,
} from "@/lib/media/urlParser";
import LinkPastePopover, {
  type PasteMode,
} from "@/components/editor/LinkPastePopover";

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
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
};

type PendingChanges = {
  title?: string;
  content?: string;
};

type ContextMenuState = {
  x: number;
  y: number;
};

export default function NoteEditor({
  note,
  notes = [],
  folders = [],
  onNoteChange,
  onOpenNoteById,
  onCreateSubpage,
}: NoteEditorProps) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [isOnline, setIsOnline] = useState(true);

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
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
  const onNoteChangeRef = useRef(onNoteChange);

  const pendingChangesRef = useRef<Map<string, PendingChanges>>(new Map());

  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const editorRef = useRef<Editor | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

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
  }, [onNoteChange]);

  useEffect(() => {
    activeNoteIdRef.current = note?.id ?? null;
  }, [note?.id]);

  const [prevNoteId, setPrevNoteId] = useState(note?.id);
  const [prevNoteTitle, setPrevNoteTitle] = useState(note?.title);
  if (note?.id !== prevNoteId || note?.title !== prevNoteTitle) {
    setPrevNoteId(note?.id);
    setPrevNoteTitle(note?.title);
    setTitle(note?.title ?? "");
    setContextMenu(null);
    setPagePickerState(null);
    setLinkPasteState(null);
  }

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

  const editor = useEditor(
    {
      extensions: editorExtensions,
      content: "",
      immediatelyRender: false,

      editorProps: {
        attributes: {
          class:
            "smriti-editor-content min-h-full max-w-none outline-none focus:outline-none",
          spellcheck: "true",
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

          return false;
        },
      },

      onUpdate({ editor: currentEditor }) {
        const id = activeNoteIdRef.current;
        if (!id) return;

        // Detect `[[` typed in editor to trigger page reference picker
        const { from, empty } = currentEditor.state.selection;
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

        const content = currentEditor.getHTML();
        const current = pendingChangesRef.current.get(id) ?? {};

        pendingChangesRef.current.set(id, {
          ...current,
          content,
        });

        scheduleSave(id);
      },
    },
    [note?.id, scheduleSave],
  );

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    if (!editor || !note) return;

    const savedContent = note.content ?? "";

    if (editor.getHTML() === savedContent) return;

    let cancelled = false;

    // Code blocks render through a React node view, which uses flushSync.
    // React forbids that inside an effect, so run it right after the effect.
    queueMicrotask(() => {
      if (cancelled || editor.isDestroyed) return;

      editor.commands.setContent(savedContent, {
        emitUpdate: false,
      });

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
  }, [editor, note]);

  useEffect(() => {
    const timers = saveTimersRef.current;
    const pending = pendingChangesRef.current;

    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }

      timers.clear();

      const pendingToFlush = new Map(pending);
      pending.clear();

      for (const [noteId, changes] of pendingToFlush) {
        void onNoteChangeRef.current(noteId, changes);
      }
    };
  }, []);

  function handleTitleChange(value: string) {
    setTitle(value);

    const id = activeNoteIdRef.current;
    if (!id) return;

    const current = pendingChangesRef.current.get(id) ?? {};

    pendingChangesRef.current.set(id, {
      ...current,
      title: value,
    });

    scheduleSave(id);
  }

  function handleContextMenu(event: React.MouseEvent<HTMLDivElement>) {
    // Table cells have their own right-click menu (TableContextMenu)
    if ((event.target as HTMLElement).closest("td, th")) return;

    event.preventDefault();

    if (!editor) return;

    setContextMenu({
      x: event.clientX,
      y: event.clientY,
    });
  }

  const breadcrumbs = useMemo(() => {
    if (!note) return [];
    const noteMap = new Map(notes.map((n) => [n.id, n]));
    const chain: LocalNote[] = [];
    const visited = new Set<string>([note.id]);

    let parentId = note.parentId ?? null;
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = noteMap.get(parentId);
      if (!parent || parent.isTrashed) break;
      chain.unshift(parent);
      parentId = parent.parentId ?? null;
    }

    return chain;
  }, [note, notes]);

  const currentFolder = useMemo(() => {
    if (!note?.folderId) return null;
    return folders.find((f) => f.id === note.folderId && !f.isTrashed) ?? null;
  }, [note, folders]);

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
              (isSketchbookNote(created)
                ? "Untitled Sketchbook"
                : "Untitled Subpage"),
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

  const pageNavValue = useMemo(
    () => ({
      notes,
      currentNoteId: note?.id ?? null,
      onOpenNoteById: (id: string) => onOpenNoteById?.(id),
      onCreateSubpage: async (
        parentId: string,
        subTitle?: string,
        options?: { openAfterCreate?: boolean; kind?: NoteKind },
      ) => {
        if (!onCreateSubpage) return null;
        const created = await onCreateSubpage(parentId, subTitle, {
          openAfterCreate: false,
          kind: options?.kind,
        });
        if (created) {
          await insertSubpageBlockAndSave(created);
          if (options?.openAfterCreate !== false) {
            onOpenNoteById?.(created.id);
          }
        }
        return created;
      },
      onOpenPagePicker: handleOpenPagePickerFromToolbar,
    }),
    [
      notes,
      note?.id,
      onOpenNoteById,
      onCreateSubpage,
      insertSubpageBlockAndSave,
      handleOpenPagePickerFromToolbar,
    ],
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
                No note selected
              </h2>

              <p className="mt-1 text-xs text-[var(--muted)]">
                Select a note to start writing.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <PageNavigationProvider value={pageNavValue}>
    <section className="relative flex h-full min-w-0 flex-col bg-[var(--background)] text-[var(--foreground)]">
      {editor && <EditorToolbar editor={editor} noteId={note.id} />}

      <div
        ref={scrollContainerRef}
        data-editor-scroll
        className="relative flex-1 overflow-y-auto bg-[var(--background)]"
        onContextMenu={handleContextMenu}
      >
        <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-8 sm:py-10 md:px-12 lg:px-16">
          {/* Page Breadcrumbs & Subpages */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {(currentFolder || breadcrumbs.length > 0) ? (
              <nav
                aria-label="Page hierarchy"
                className="flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]"
              >
                {currentFolder && (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5">
                      <Folder className="h-3 w-3 shrink-0" />
                      <span className="max-w-[140px] truncate">
                        {currentFolder.name}
                      </span>
                    </span>
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />
                  </>
                )}

                {breadcrumbs.map((ancestor) => (
                  <span key={ancestor.id} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenNoteById?.(ancestor.id)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                    >
                      {isWorkbenchSketchbook(ancestor) ? (
                        <LayoutGrid className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                      ) : isSketchbookNote(ancestor) ? (
                        <PenTool className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                      ) : (
                        <FileText className="h-3 w-3 shrink-0" />
                      )}
                      <span className="max-w-[160px] truncate">
                        {ancestor.title?.trim() ||
                          (isWorkbenchSketchbook(ancestor)
                            ? "Untitled Workbench"
                            : isSketchbookNote(ancestor)
                              ? "Untitled Sketchbook"
                              : "Untitled Page")}
                      </span>
                    </button>
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />
                  </span>
                ))}

                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-medium text-[var(--foreground)]">
                  <FileText className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                  <span className="max-w-[180px] truncate">
                    {title.trim() || "Untitled Page"}
                  </span>
                </span>
              </nav>
            ) : (
              <div />
            )}

            <SubpagesMenuButton
              parentId={note.id}
              notes={notes}
              onOpenNoteById={onOpenNoteById}
              onCreateSubpage={pageNavValue.onCreateSubpage}
            />
          </div>

          <input
            value={title}
            onChange={(event) => handleTitleChange(event.target.value)}
            placeholder="Untitled Page"
            dir="ltr"
            className="mb-4 w-full border-0 bg-transparent text-left text-2xl font-semibold tracking-tight text-[var(--foreground)] outline-none placeholder:text-[var(--muted)] sm:mb-6 sm:text-4xl"
          />

          {editor && (
            <>
              <BlockDragHandle editor={editor} />
              <EditorContent
                editor={editor}
                className="min-h-[300px] text-[16px] leading-7 text-[var(--foreground)] sm:min-h-[500px]"
              />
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

      {!isOnline && (
        <div className="pointer-events-none absolute bottom-3 right-3 z-40 sm:bottom-5 sm:right-5">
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

      {editor && contextMenu && (
        <EditorContextMenu
          editor={editor}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Right-click menu for table cells */}
      {editor && <TableContextMenu editor={editor} />}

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

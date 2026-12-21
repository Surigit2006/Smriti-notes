import type { Editor } from "@tiptap/react";
import { saveLocalAsset } from "@/database/assets";

export type EditorMediaAction =
  | "insert-image"
  | "insert-video"
  | "insert-bookmark"
  | "insert-file"
  | "insert-emoji"
  | "import-markdown";

const MEDIA_ACTION_EVENT = "smriti:editor-media-action";

export function dispatchEditorMediaAction(action: EditorMediaAction): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ action: EditorMediaAction }>(MEDIA_ACTION_EVENT, {
      detail: { action },
    }),
  );
}

export function subscribeEditorMediaAction(
  handler: (action: EditorMediaAction) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const custom = event as CustomEvent<{ action?: EditorMediaAction }>;
    if (custom.detail?.action) {
      handler(custom.detail.action);
    }
  };
  window.addEventListener(MEDIA_ACTION_EVENT, listener);
  return () => window.removeEventListener(MEDIA_ACTION_EVENT, listener);
}

export async function insertImageFileToEditor(
  editor: Editor,
  file: File,
  noteId?: string,
): Promise<void> {
  if (noteId) {
    const asset = await saveLocalAsset(noteId, file, file.type, file.name);
    editor
      .chain()
      .focus()
      .setResizableImage({
        assetId: asset.id,
        layout: "center",
      })
      .run();
    return;
  }

  const objectUrl = URL.createObjectURL(file);
  editor
    .chain()
    .focus()
    .setResizableImage({
      src: objectUrl,
      layout: "center",
    })
    .run();
}

export async function insertVideoFileToEditor(
  editor: Editor,
  file: File,
  noteId?: string,
): Promise<void> {
  if (noteId) {
    const asset = await saveLocalAsset(noteId, file, file.type, file.name);
    editor
      .chain()
      .focus()
      .setMediaEmbed({
        assetId: asset.id,
        provider: "video",
        align: "center",
      })
      .run();
    return;
  }

  const objectUrl = URL.createObjectURL(file);
  editor
    .chain()
    .focus()
    .setMediaEmbed({
      url: objectUrl,
      embedUrl: objectUrl,
      provider: "video",
      align: "center",
    })
    .run();
}

export function insertVideoUrlToEditor(
  editor: Editor,
  {
    url,
    embedUrl,
    provider,
  }: { url: string; embedUrl: string; provider: string },
): void {
  editor
    .chain()
    .focus()
    .setMediaEmbed({
      url,
      embedUrl,
      provider,
      align: "center",
    })
    .run();
}

export function insertBookmarkToEditor(
  editor: Editor,
  data: { url: string; title?: string; siteName?: string },
): void {
  editor.chain().focus().setBookmarkCard(data).run();
}

export async function insertFileAttachmentToEditor(
  editor: Editor,
  file: File,
  noteId?: string,
): Promise<void> {
  if (!noteId) return;
  const asset = await saveLocalAsset(noteId, file, file.type, file.name);
  editor
    .chain()
    .focus()
    .setFileAttachment({
      assetId: asset.id,
      name: file.name || "Attachment",
      mime: file.type || "application/octet-stream",
      size: file.size || 0,
    })
    .run();
}

export type TableBgTarget = "cell" | "row" | "table";

export const TABLE_CELL_COLORS = [
  { name: "None", value: "", swatch: "" },
  { name: "Gray", value: "rgba(148, 163, 184, 0.28)", swatch: "#94a3b8" },
  { name: "Yellow", value: "rgba(250, 204, 21, 0.35)", swatch: "#facc15" },
  { name: "Green", value: "rgba(74, 222, 128, 0.32)", swatch: "#4ade80" },
  { name: "Blue", value: "rgba(96, 165, 250, 0.35)", swatch: "#60a5fa" },
  { name: "Purple", value: "rgba(167, 139, 250, 0.35)", swatch: "#a78bfa" },
  { name: "Pink", value: "rgba(244, 114, 182, 0.35)", swatch: "#f472b6" },
  { name: "Orange", value: "rgba(251, 146, 60, 0.35)", swatch: "#fb923c" },
  { name: "Red", value: "rgba(248, 113, 113, 0.35)", swatch: "#f87171" },
];

const CELL_TYPES = ["tableCell", "tableHeader"];

export function applyTableBackground(
  editor: Editor,
  target: TableBgTarget,
  color: string,
): void {
  if (target === "cell") {
    editor
      .chain()
      .focus()
      .setCellAttribute("backgroundColor", color || null)
      .run();
    return;
  }

  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const { $from } = state.selection;
      const targetType = target === "table" ? "table" : "tableRow";

      let depth = $from.depth;
      while (depth > 0 && $from.node(depth).type.name !== targetType) {
        depth -= 1;
      }
      if (depth === 0) return false;

      const container = $from.node(depth);
      const start = $from.start(depth);

      container.descendants((node, pos) => {
        if (CELL_TYPES.includes(node.type.name)) {
          tr.setNodeMarkup(start + pos, undefined, {
            ...node.attrs,
            backgroundColor: color || null,
          });
        }
      });

      return true;
    })
    .run();
}

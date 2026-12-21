import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import FileAttachmentNodeView from "../FileAttachmentNodeView";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fileAttachment: {
      setFileAttachment: (attrs: {
        assetId: string;
        name: string;
        mime: string;
        size: number;
      }) => ReturnType;
    };
  }
}

export const FileAttachmentBlock = Node.create({
  name: "fileAttachment",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      assetId: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-asset-id") || "",
        renderHTML: (attrs) => ({ "data-asset-id": String(attrs.assetId ?? "") }),
      },
      name: {
        default: "Attachment",
        parseHTML: (el) => el.getAttribute("data-file-name") || "Attachment",
        renderHTML: (attrs) => ({
          "data-file-name": String(attrs.name ?? "Attachment"),
        }),
      },
      mime: {
        default: "application/octet-stream",
        parseHTML: (el) =>
          el.getAttribute("data-file-mime") || "application/octet-stream",
        renderHTML: (attrs) => ({
          "data-file-mime": String(attrs.mime ?? "application/octet-stream"),
        }),
      },
      size: {
        default: 0,
        parseHTML: (el) => Number(el.getAttribute("data-file-size") || "0") || 0,
        renderHTML: (attrs) => ({
          "data-file-size": String(Number(attrs.size ?? 0)),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-file-attachment]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-file-attachment": "" }),
      String(HTMLAttributes["data-file-name"] ?? "Attachment"),
    ];
  },

  addCommands() {
    return {
      setFileAttachment:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs,
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(FileAttachmentNodeView);
  },
});

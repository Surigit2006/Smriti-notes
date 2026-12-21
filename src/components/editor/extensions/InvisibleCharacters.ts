import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    invisibleCharacters: {
      toggleInvisibles: () => ReturnType;
    };
  }
  interface Storage {
    invisibleCharacters: {
      enabled: boolean;
    };
  }
}

const INVISIBLES_KEY = new PluginKey("smriti-invisibles");

export const InvisibleCharacters = Extension.create({
  name: "invisibleCharacters",

  addStorage() {
    return {
      enabled: false,
    };
  },

  addCommands() {
    return {
      toggleInvisibles:
        () =>
        ({ editor, tr, dispatch }) => {
          this.storage.enabled = !this.storage.enabled;
          if (dispatch) {
            tr.setMeta(INVISIBLES_KEY, { enabled: this.storage.enabled });
            dispatch(tr);
          }
          void editor;
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const storage = this.storage;

    return [
      new Plugin({
        key: INVISIBLES_KEY,
        props: {
          decorations(state) {
            if (!storage.enabled) return DecorationSet.empty;

            const decos: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (node.isText && node.text) {
                for (let i = 0; i < node.text.length; i += 1) {
                  const ch = node.text[i];
                  if (ch === " " || ch === "\u00a0") {
                    decos.push(
                      Decoration.widget(
                        pos + i,
                        () => {
                          const span = document.createElement("span");
                          span.className = "smriti-invis-space";
                          span.textContent = "·";
                          span.setAttribute("aria-hidden", "true");
                          return span;
                        },
                        { side: 0 },
                      ),
                    );
                  } else if (ch === "\t") {
                    decos.push(
                      Decoration.widget(
                        pos + i,
                        () => {
                          const span = document.createElement("span");
                          span.className = "smriti-invis-tab";
                          span.textContent = "→";
                          span.setAttribute("aria-hidden", "true");
                          return span;
                        },
                        { side: 0 },
                      ),
                    );
                  }
                }
              } else if (node.type.name === "hardBreak") {
                decos.push(
                  Decoration.widget(
                    pos,
                    () => {
                      const span = document.createElement("span");
                      span.className = "smriti-invis-break";
                      span.textContent = "↵";
                      span.setAttribute("aria-hidden", "true");
                      return span;
                    },
                    { side: -1 },
                  ),
                );
              } else if (
                (node.type.name === "paragraph" ||
                  node.type.name === "heading") &&
                node.content.size > 0
              ) {
                const endPos = pos + node.nodeSize - 1;
                decos.push(
                  Decoration.widget(
                    endPos,
                    () => {
                      const span = document.createElement("span");
                      span.className = "smriti-invis-para";
                      span.textContent = "¶";
                      span.setAttribute("aria-hidden", "true");
                      return span;
                    },
                    { side: 1 },
                  ),
                );
              }
            });

            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});

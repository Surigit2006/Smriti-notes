import TurndownService from "turndown";
import { marked } from "marked";

function createTurndownService(): TurndownService {
  const td = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
    emDelimiter: "*",
  });

  td.addRule("taskItem", {
    filter: (node) =>
      node.nodeName === "LI" &&
      node.getAttribute("data-type") === "taskItem",
    replacement: (content, node) => {
      const el = node as HTMLElement;
      const checked = el.getAttribute("data-checked") === "true";
      const clean = content.replace(/^\n+|\n+$/g, "").replace(/\n+/g, "\n  ");
      return `- [${checked ? "x" : " "}] ${clean}\n`;
    },
  });

  td.addRule("mathInline", {
    filter: (node) =>
      node.nodeName === "SPAN" && node.hasAttribute("data-math-inline"),
    replacement: (_content, node) => {
      const el = node as HTMLElement;
      const latex = el.getAttribute("data-latex") || el.textContent || "";
      return `$${latex.trim()}$`;
    },
  });

  td.addRule("mathBlock", {
    filter: (node) =>
      node.nodeName === "DIV" && node.hasAttribute("data-math-block"),
    replacement: (_content, node) => {
      const el = node as HTMLElement;
      const latex = el.getAttribute("data-latex") || el.textContent || "";
      return `\n$$\n${latex.trim()}\n$$\n`;
    },
  });

  td.addRule("calloutBlock", {
    filter: (node) =>
      node.nodeName === "DIV" && node.hasAttribute("data-callout-block"),
    replacement: (content, node) => {
      const el = node as HTMLElement;
      const tone = (el.getAttribute("data-tone") || "note").toUpperCase();
      const lines = content
        .trim()
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
      return `\n> [!${tone}]\n${lines}\n\n`;
    },
  });

  td.addRule("kbdMark", {
    filter: "kbd",
    replacement: (content) => `\`${content}\``,
  });

  td.addRule("mention", {
    filter: (node) =>
      node.nodeName === "SPAN" && node.hasAttribute("data-mention-id"),
    replacement: (content, node) => {
      const el = node as HTMLElement;
      const label = el.getAttribute("data-mention-label") || content;
      return `@${label.replace(/^@/, "")}`;
    },
  });

  td.addRule("tagPill", {
    filter: (node) =>
      node.nodeName === "SPAN" && node.hasAttribute("data-tag"),
    replacement: (content, node) => {
      const el = node as HTMLElement;
      const tag = el.getAttribute("data-tag") || content;
      return `#${tag.replace(/^#/, "")}`;
    },
  });

  return td;
}

export function htmlToMarkdown(html: string, title?: string): string {
  const td = createTurndownService();
  const bodyMd = td.turndown(html || "").trim();
  const cleanTitle = title?.trim();
  if (cleanTitle) {
    return `# ${cleanTitle}\n\n${bodyMd}`.trim() + "\n";
  }
  return bodyMd ? `${bodyMd}\n` : "";
}

function escapeAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function markdownToHtml(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed) return "";

  const rendered = marked.parse(trimmed, {
    async: false,
    gfm: true,
    breaks: false,
  });
  let html = typeof rendered === "string" ? rendered : "";

  // Preserve <pre><code> blocks untouched while converting math & task items
  const codePlaceholders: string[] = [];
  html = html.replace(/<(pre|code)\b[^>]*>[\s\S]*?<\/\1>/gi, (match) => {
    const token = `@@SMRITI_CODE_${codePlaceholders.length}@@`;
    codePlaceholders.push(match);
    return token;
  });

  // Block math $$...$$ inside a standalone paragraph or block
  html = html.replace(
    /(?:<p>\s*)?\$\$([\s\S]+?)\$\$(?:\s*<\/p>)?/g,
    (_m, latex: string) =>
      `<div data-math-block="" data-latex="${escapeAttr(latex.trim())}"></div>`,
  );

  // Inline math $...$
  html = html.replace(
    /\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$(?!\d)/g,
    (_m, latex: string) =>
      `<span data-math-inline="" data-latex="${escapeAttr(latex.trim())}"></span>`,
  );

  // Convert GFM checkbox <li> into Tiptap taskItem + mark parent <ul> as taskList
  html = html.replace(
    /<ul>([\s\S]*?)<\/ul>/gi,
    (full, inner: string) => {
      if (!/<input\b[^>]*type="checkbox"/i.test(inner)) return full;
      const converted = inner.replace(
        /<li>\s*<input([^>]*)type="checkbox"([^>]*)>\s*([\s\S]*?)<\/li>/gi,
        (_liMatch, before: string, after: string, body: string) => {
          const checked = /\bchecked\b/i.test(`${before} ${after}`);
          return `<li data-type="taskItem" data-checked="${checked ? "true" : "false"}"><p>${body.trim()}</p></li>`;
        },
      );
      return `<ul data-type="taskList">${converted}</ul>`;
    },
  );

  html = html.replace(
    /@@SMRITI_CODE_(\d+)@@/g,
    (_m, index: string) => codePlaceholders[Number(index)] ?? "",
  );

  return html;
}

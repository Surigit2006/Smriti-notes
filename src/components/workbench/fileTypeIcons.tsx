"use client";

import React from "react";
import {
  Database,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  FileType,
  FileVideo,
  Presentation,
  type LucideIcon,
} from "lucide-react";

import type { WorkbenchCard } from "@/database/dexie";
import { useLocalAssetUrl } from "@/database/assets";

export interface FileTypeMeta {
  icon: LucideIcon;
  colorClass: string;
  bgClass: string;
  badge: string;
}

const CODE_EXTENSIONS = new Set([
  "js",
  "jsx",
  "ts",
  "tsx",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "c",
  "cpp",
  "h",
  "hpp",
  "cs",
  "php",
  "swift",
  "kt",
  "html",
  "css",
  "scss",
  "sh",
  "bash",
  "zsh",
]);

const ARCHIVE_EXTENSIONS = new Set(["zip", "tar", "gz", "tgz", "rar", "7z", "bz2"]);
const SPREADSHEET_EXTENSIONS = new Set(["xls", "xlsx", "csv", "tsv", "ods", "numbers"]);
const PRESENTATION_EXTENSIONS = new Set(["ppt", "pptx", "odp", "key"]);
const DOC_EXTENSIONS = new Set(["doc", "docx", "odt", "rtf", "pages"]);
const DATA_EXTENSIONS = new Set(["json", "yaml", "yml", "xml", "toml", "ini", "env"]);
const DB_EXTENSIONS = new Set(["sql", "sqlite", "db"]);

export function getFileExtension(fileName?: string): string {
  if (!fileName) return "";
  const idx = fileName.lastIndexOf(".");
  if (idx <= 0 || idx === fileName.length - 1) return "";
  return fileName.slice(idx + 1).toLowerCase();
}

export function getFileTypeMeta(
  mime?: string,
  fileName?: string,
): FileTypeMeta {
  const ext = getFileExtension(fileName);
  const lowerMime = (mime || "").toLowerCase();

  if (ext === "pdf" || lowerMime === "application/pdf") {
    return {
      icon: FileText,
      colorClass: "text-rose-500",
      bgClass: "bg-rose-500/12 border-rose-500/25",
      badge: "PDF",
    };
  }

  if (DOC_EXTENSIONS.has(ext) || lowerMime.includes("wordprocessingml") || lowerMime.includes("msword")) {
    return {
      icon: FileText,
      colorClass: "text-blue-500",
      bgClass: "bg-blue-500/12 border-blue-500/25",
      badge: ext ? ext.toUpperCase() : "DOC",
    };
  }

  if (SPREADSHEET_EXTENSIONS.has(ext) || lowerMime.includes("spreadsheet") || lowerMime.includes("excel") || lowerMime === "text/csv") {
    return {
      icon: FileSpreadsheet,
      colorClass: "text-emerald-500",
      bgClass: "bg-emerald-500/12 border-emerald-500/25",
      badge: ext ? ext.toUpperCase() : "XLS",
    };
  }

  if (PRESENTATION_EXTENSIONS.has(ext) || lowerMime.includes("presentation") || lowerMime.includes("powerpoint")) {
    return {
      icon: Presentation,
      colorClass: "text-orange-500",
      bgClass: "bg-orange-500/12 border-orange-500/25",
      badge: ext ? ext.toUpperCase() : "PPT",
    };
  }

  if (DATA_EXTENSIONS.has(ext) || lowerMime === "application/json") {
    return {
      icon: FileJson,
      colorClass: "text-cyan-500",
      bgClass: "bg-cyan-500/12 border-cyan-500/25",
      badge: ext ? ext.toUpperCase() : "JSON",
    };
  }

  if (DB_EXTENSIONS.has(ext)) {
    return {
      icon: Database,
      colorClass: "text-indigo-500",
      bgClass: "bg-indigo-500/12 border-indigo-500/25",
      badge: ext.toUpperCase(),
    };
  }

  if (CODE_EXTENSIONS.has(ext) || lowerMime.includes("javascript") || lowerMime.includes("typescript")) {
    return {
      icon: FileCode2,
      colorClass: "text-violet-500",
      bgClass: "bg-violet-500/12 border-violet-500/25",
      badge: ext ? ext.toUpperCase() : "CODE",
    };
  }

  if (ARCHIVE_EXTENSIONS.has(ext) || lowerMime.includes("zip") || lowerMime.includes("compressed")) {
    return {
      icon: FileArchive,
      colorClass: "text-amber-500",
      bgClass: "bg-amber-500/12 border-amber-500/25",
      badge: ext ? ext.toUpperCase() : "ZIP",
    };
  }

  if (ext === "md" || ext === "txt" || ext === "log" || lowerMime.startsWith("text/")) {
    return {
      icon: FileType,
      colorClass: "text-slate-400",
      bgClass: "bg-slate-500/12 border-slate-500/25",
      badge: ext ? ext.toUpperCase() : "TXT",
    };
  }

  if (lowerMime.startsWith("audio/")) {
    return {
      icon: FileAudio,
      colorClass: "text-pink-500",
      bgClass: "bg-pink-500/12 border-pink-500/25",
      badge: ext ? ext.toUpperCase() : "AUDIO",
    };
  }

  if (lowerMime.startsWith("video/")) {
    return {
      icon: FileVideo,
      colorClass: "text-purple-500",
      bgClass: "bg-purple-500/12 border-purple-500/25",
      badge: ext ? ext.toUpperCase() : "VIDEO",
    };
  }

  if (lowerMime.startsWith("image/")) {
    return {
      icon: FileImage,
      colorClass: "text-teal-500",
      bgClass: "bg-teal-500/12 border-teal-500/25",
      badge: ext ? ext.toUpperCase() : "IMG",
    };
  }

  return {
    icon: FileIcon,
    colorClass: "text-[var(--accent)]",
    bgClass: "bg-[var(--surface)] border-[var(--border)]",
    badge: ext ? ext.toUpperCase().slice(0, 5) : "FILE",
  };
}

interface FileManagerTileProps {
  card: WorkbenchCard;
  isSelected: boolean;
  isConnectSource: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => void;
  onPreviewPdf: (title: string, url: string) => void;
}

export function FileManagerTile({
  card,
  isSelected,
  isConnectSource,
  onPointerDown,
  onClick,
  onContextMenu,
  onPreviewPdf,
}: FileManagerTileProps) {
  const { url: localUrl } = useLocalAssetUrl(card.assetId || null);
  const resolvedUrl = localUrl || card.url || "";
  const fileName = card.fileName || card.title || "Untitled File";
  const meta = getFileTypeMeta(card.mime, fileName);
  const Icon = meta.icon;
  const isPdf =
    card.type === "pdf" ||
    card.mime === "application/pdf" ||
    fileName.toLowerCase().endsWith(".pdf");

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!resolvedUrl) return;
    if (isPdf) {
      onPreviewPdf(card.title || fileName, resolvedUrl);
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = resolvedUrl;
    anchor.download = fileName;
    anchor.click();
  };

  return (
    <div
      style={{
        left: card.x,
        top: card.y,
        width: card.width,
        minHeight: card.height,
        zIndex: card.zIndex ?? 1,
      }}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onDoubleClick={handleDoubleClick}
      onContextMenu={onContextMenu}
      title={`${fileName} (double-click to ${isPdf ? "preview" : "download"})`}
      className={`group absolute flex cursor-grab flex-col items-center justify-center gap-1.5 rounded-xl p-2 text-center select-none transition-colors active:cursor-grabbing ${
        isConnectSource
          ? "bg-[var(--accent)]/15 ring-2 ring-[var(--accent)]"
          : isSelected
            ? "bg-[var(--accent)]/12 ring-1 ring-[var(--accent)]"
            : "hover:bg-[var(--surface)]/80"
      }`}
    >
      <div
        className={`relative flex h-14 w-14 items-center justify-center rounded-2xl border shadow-xs transition-transform group-hover:scale-105 ${meta.bgClass}`}
      >
        <Icon className={`h-7 w-7 ${meta.colorClass}`} strokeWidth={1.75} />
        <span className="absolute -bottom-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.2 text-[9px] font-bold tracking-wider text-[var(--foreground)] shadow-2xs">
          {meta.badge}
        </span>
      </div>

      <span className="mt-1 line-clamp-2 w-full break-words px-0.5 text-[11px] font-medium leading-tight text-[var(--foreground)]">
        {card.title || fileName}
      </span>
    </div>
  );
}

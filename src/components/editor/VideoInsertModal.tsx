"use client";

import React, { useState, useRef, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Film,
  Upload,
  Link as LinkIcon,
  X,
  CheckCircle2,
  AlertCircle,
  FileVideo,
  Loader2,
} from "lucide-react";
import { classifyUrl } from "@/lib/media/urlParser";

interface VideoInsertModalProps {
  open: boolean;
  onClose: () => void;
  onInsertUrl: (data: {
    url: string;
    embedUrl: string;
    provider: string;
  }) => void;
  onUploadFile: (file: File) => Promise<void> | void;
}

const emptySubscribe = () => () => {};

export default function VideoInsertModal({
  open,
  onClose,
  onInsertUrl,
  onUploadFile,
}: VideoInsertModalProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [activeTab, setActiveTab] = useState<"url" | "upload">("url");
  const [urlInput, setUrlInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setUrlInput("");
    setSelectedFile(null);
    setIsUploading(false);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!isMounted || !open) return null;

  const classified = urlInput.trim() ? classifyUrl(urlInput.trim()) : null;
  const isVideoOrAudio =
    classified?.category === "video" && classified.videoInfo;

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVideoOrAudio || !classified || !classified.videoInfo) return;

    onInsertUrl({
      url: classified.url,
      embedUrl: classified.videoInfo.embedUrl,
      provider: classified.videoInfo.provider,
    });
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith("video/")) {
      setSelectedFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("video/")) {
      setSelectedFile(file);
    }
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) return;
    try {
      setIsUploading(true);
      await onUploadFile(selectedFile);
      onClose();
    } catch (err) {
      console.error("Failed to upload video:", err);
    } finally {
      setIsUploading(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px] animate-in fade-in-50 duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isUploading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-modal-title"
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-2xl transition-all"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)]">
              <Film className="h-4 w-4" />
            </div>
            <h2 id="video-modal-title" className="text-sm font-semibold">
              Insert Video
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)] transition-colors disabled:opacity-50"
            title="Close (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex rounded-xl bg-[var(--background)] p-1 my-4 border border-[var(--border)]">
          <button
            type="button"
            onClick={() => setActiveTab("url")}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              activeTab === "url"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <LinkIcon className="h-3.5 w-3.5" />
            Embed URL
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("upload")}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              activeTab === "upload"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Video
          </button>
        </div>

        {/* Tab 1: Embed from URL */}
        {activeTab === "url" && (
          <form onSubmit={handleUrlSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="video-url-input"
                className="block text-xs font-medium text-[var(--muted)] mb-1.5"
              >
                Video Link (YouTube, Vimeo, MP4, WebM)
              </label>
              <input
                id="video-url-input"
                ref={inputRef}
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none transition-colors"
              />
            </div>

            {/* Validation Feedback */}
            {urlInput.trim() && (
              <div className="text-xs">
                {isVideoOrAudio && classified?.videoInfo ? (
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Recognized as {classified.videoInfo.provider.toUpperCase()}{" "}
                      embed
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-[var(--muted)]">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>Enter a valid YouTube, Vimeo, or video file URL</span>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-medium hover:bg-[var(--hover)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!isVideoOrAudio}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Embed Video
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Upload Video File */}
        {activeTab === "upload" && (
          <div className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                dragOver
                  ? "border-[var(--accent)] bg-[var(--accent)]/5"
                  : selectedFile
                  ? "border-emerald-500/50 bg-emerald-500/5"
                  : "border-[var(--border)] hover:border-[var(--muted)] bg-[var(--background)]/50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {selectedFile ? (
                <div className="flex flex-col items-center gap-1.5">
                  <FileVideo className="h-8 w-8 text-emerald-500" />
                  <span className="text-xs font-medium text-[var(--foreground)] truncate max-w-[240px]">
                    {selectedFile.name}
                  </span>
                  <span className="text-[11px] text-[var(--muted)]">
                    {formatFileSize(selectedFile.size)}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <Upload className="h-7 w-7 text-[var(--muted)] mb-1" />
                  <span className="text-xs font-medium text-[var(--foreground)]">
                    Choose a video file or drag it here
                  </span>
                  <span className="text-[11px] text-[var(--muted)]">
                    MP4, WebM, MOV (Stored offline in browser)
                  </span>
                </div>
              )}
            </div>

            {selectedFile && selectedFile.size > 50 * 1024 * 1024 && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-500 bg-amber-500/10 p-2.5 rounded-lg border border-amber-500/20">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  Video is large ({formatFileSize(selectedFile.size)}). Large
                  files may take time to process and use browser storage.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isUploading}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-medium hover:bg-[var(--hover)] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUploadSubmit}
                disabled={!selectedFile || isUploading}
                className="flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isUploading && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>{isUploading ? "Storing Video..." : "Insert Video"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

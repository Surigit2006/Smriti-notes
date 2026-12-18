"use client";

import { useEffect, useState } from "react";
import { Settings } from "lucide-react";

import WorkspaceSettingsModal from "@/components/settings/WorkspaceSettingsModal";

export default function ThemePicker() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    window.addEventListener("smriti:open-settings", handleOpen);
    return () => window.removeEventListener("smriti:open-settings", handleOpen);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open workspace settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Settings & Themes"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] md:h-9 md:w-9"
      >
        <Settings size={17} />
      </button>

      <WorkspaceSettingsModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

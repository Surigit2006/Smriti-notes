"use client";

import { useEffect, useState } from "react";

import WorkspaceSettingsModal, {
  type SettingsTab,
} from "@/components/settings/WorkspaceSettingsModal";
import { useIsMobile } from "@/hooks/useIsMobile";

export default function ThemePicker() {
  const [open, setOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<SettingsTab>("editor");
  const isCompact = useIsMobile(1024);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        return;
      }
      const custom = event as CustomEvent<{ tab?: SettingsTab }>;
      if (custom.detail?.tab) {
        setInitialTab(custom.detail.tab);
      }
      setOpen(true);
    };
    window.addEventListener("smriti:open-settings", handleOpen);
    return () => window.removeEventListener("smriti:open-settings", handleOpen);
  }, []);

  if (!open || isCompact) return null;

  return (
    <WorkspaceSettingsModal
      open={open}
      initialTab={initialTab}
      onClose={() => setOpen(false)}
    />
  );
}

import { ZoomIn } from "lucide-react";
import { useTranslation } from "@/i18n";
import { CommandGroup, CommandItem, CommandSeparator, CommandShortcut } from "@/shared/ui/command";
import {
  CURSOR_ZOOM_EXIT_LABEL,
  CURSOR_ZOOM_FREEZE_LABEL,
  CURSOR_ZOOM_OUT_LABEL,
  CURSOR_ZOOM_STEP_LABEL,
  CURSOR_ZOOM_TOGGLE_LABEL,
  CURSOR_ZOOM_WHEEL_LABEL,
} from "@/cursor_zoom/cursorZoomKeys";
import { toggleCursorZoom } from "@/cursor_zoom/cursorZoomStore";

/** The magnifier's rows for the keybindings help dialog. */
export function CursorZoomShortcutsSection() {
  const { t } = useTranslation();
  const rows = [
    { label: t("cursor-zoom-magnify"), keys: CURSOR_ZOOM_TOGGLE_LABEL },
    { label: t("cursor-zoom-step-out"), keys: CURSOR_ZOOM_OUT_LABEL },
    { label: t("cursor-zoom-exit"), keys: CURSOR_ZOOM_EXIT_LABEL },
    { label: t("cursor-zoom-adjust"), keys: `${CURSOR_ZOOM_STEP_LABEL} / ${CURSOR_ZOOM_WHEEL_LABEL}` },
    { label: t("cursor-zoom-freeze"), keys: CURSOR_ZOOM_FREEZE_LABEL },
  ];
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t("cursor-zoom-section")}</h3>
      {rows.map((row) => (
        <div key={row.label} className="flex justify-between gap-4 text-sm">
          <span>{row.label}</span>
          <kbd>{row.keys}</kbd>
        </div>
      ))}
    </section>
  );
}

/** Command palette group that toggles the magnifier; `onSelect` closes the palette first. */
export function CursorZoomCommandGroup({ onSelect }: { onSelect: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <CommandSeparator />
      <CommandGroup heading={t("cursor-zoom-section")}>
        <CommandItem
          value={`cursor magnifier zoom ${t("cursor-zoom-section")} ${t("cursor-zoom-toggle")}`}
          onSelect={() => {
            onSelect();
            toggleCursorZoom();
          }}
        >
          <ZoomIn />
          <span className="flex-1">{t("cursor-zoom-toggle")}</span>
          <CommandShortcut>{CURSOR_ZOOM_TOGGLE_LABEL}</CommandShortcut>
        </CommandItem>
      </CommandGroup>
    </>
  );
}

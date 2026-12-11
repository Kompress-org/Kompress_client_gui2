import { ZoomIn } from "lucide-react";
import { useTranslation } from "@/i18n";
import { CommandGroup, CommandItem, CommandSeparator, CommandShortcut } from "@/shared/ui/command";
import { keysForIn } from "@/shared/keybindings/keybindings";
import { useKeybindingSettings } from "@/shared/keybindings/keybindingSettings";
import { toggleCursorZoom } from "@/cursor_zoom/cursorZoomStore";

/** Command palette group that toggles the magnifier; `onSelect` closes the palette first. */
export function CursorZoomCommandGroup({ onSelect }: { onSelect: () => void }) {
  const { t } = useTranslation();
  // Subscribed so the shortcut follows config.toml when keybindings reload.
  useKeybindingSettings((state) => state.value);
  const shortcut = keysForIn("tauri", "magnify");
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
          {shortcut && <CommandShortcut>{shortcut}</CommandShortcut>}
        </CommandItem>
      </CommandGroup>
    </>
  );
}

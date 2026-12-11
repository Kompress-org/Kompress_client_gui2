import { useId } from "react";
import { ZoomIn } from "lucide-react";
import { useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { uiText } from "@/shared/utils/uiText";
import { ZOOM_LEVELS } from "@/cursor_zoom/cursorZoomMath";
import { CURSOR_ZOOM_EXIT_LABEL, CURSOR_ZOOM_FREEZE_LABEL, CURSOR_ZOOM_OUT_LABEL, CURSOR_ZOOM_TOGGLE_LABEL } from "@/cursor_zoom/cursorZoomKeys";
import { useCursorZoom } from "@/cursor_zoom/cursorZoomStore";

/**
 * Settings → Appearance card for the cursor magnifier. Preferences are per device and apply
 * immediately, independently of the page's Save button.
 */
export function CursorZoomSettingsCard() {
  const { t } = useTranslation();
  const id = useId();
  const defaultScale = useCursorZoom((state) => state.defaultScale);
  const followCursor = useCursorZoom((state) => state.followCursor);
  const { setDefaultScale, setFollowCursor, activate } = useCursorZoom.getState();
  const shortcuts = { toggle: CURSOR_ZOOM_TOGGLE_LABEL, out: CURSOR_ZOOM_OUT_LABEL, exit: CURSOR_ZOOM_EXIT_LABEL };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cursor-zoom-settings-title")}</CardTitle>
        <CardDescription>{t("cursor-zoom-settings-description")}</CardDescription>
      </CardHeader>
      <CardContent className="max-w-md space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`${id}-scale`}>{t("cursor-zoom-settings-default-scale")}</Label>
          <Select value={String(defaultScale)} onValueChange={(value) => setDefaultScale(Number(value))}>
            <SelectTrigger id={`${id}-scale`} className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ZOOM_LEVELS.map((level) => (
                <SelectItem key={level} value={String(level)}>{t("cursor-zoom-level", { level })}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-pan`}>{t("cursor-zoom-settings-pan")}</Label>
          <Select value={followCursor ? "follow" : "anchored"} onValueChange={(value) => setFollowCursor(value === "follow")}>
            <SelectTrigger id={`${id}-pan`} className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="follow">{t("cursor-zoom-pan-follow")}</SelectItem>
              <SelectItem value="anchored">{t("cursor-zoom-pan-anchored")}</SelectItem>
            </SelectContent>
          </Select>
          <p className={uiText.hint}>{followCursor ? t("cursor-zoom-pan-follow-help", { freeze: CURSOR_ZOOM_FREEZE_LABEL }) : t("cursor-zoom-pan-anchored-help")}</p>
        </div>
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm">{t("cursor-zoom-settings-shortcut", shortcuts)}</p>
          <p className={uiText.hint}>{t("cursor-zoom-settings-device")}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(event) => {
              if (useCursorZoom.getState().active) return;
              const rect = event.currentTarget.getBoundingClientRect();
              activate({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
            }}
          >
            <ZoomIn />
            {t("cursor-zoom-settings-try")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

import { useId } from "react";
import { ZoomIn } from "lucide-react";
import { useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { uiText } from "@/shared/utils/uiText";
import { nearestZoomLevel, ZOOM_LEVELS, type CursorZoomPreferences, type Point } from "@/cursor_zoom/cursorZoomMath";
import { CURSOR_ZOOM_FREEZE_LABEL } from "@/cursor_zoom/cursorZoomKeys";
import { useCursorZoom } from "@/cursor_zoom/cursorZoomStore";
import { useMagnifierKeys } from "@/cursor_zoom/useMagnifierKeys";

type CursorZoomSettingsCardProps = {
  /** Draft `gui.magnifier_zoom`, in percent. */
  magnifierZoom: number;
  /** Draft `gui.magnifier_follow_cursor`. */
  magnifierFollowCursor: boolean;
  onMagnifierZoomChange: (magnifierZoom: number) => void;
  onMagnifierFollowCursorChange: (magnifierFollowCursor: boolean) => void;
};

/**
 * Magnifies with the draft preferences so they can be tried before saving, then puts back what
 * config.toml holds once the magnifier closes, unless a save replaced it meanwhile.
 */
function tryDraft(anchor: Point, defaultScale: number, followCursor: boolean) {
  const zoom = useCursorZoom.getState();
  if (zoom.active) return;
  const saved = { defaultScale: zoom.defaultScale, followCursor: zoom.followCursor };
  zoom.hydratePreferences({ defaultScale, followCursor });
  const tried = useCursorZoom.getState();
  const trial = { defaultScale: tried.defaultScale, followCursor: tried.followCursor };
  tried.activate(anchor);
  const unsubscribe = useCursorZoom.subscribe((state) => {
    if (state.active) return;
    unsubscribe();
    const restore: Partial<CursorZoomPreferences> = {};
    if (state.defaultScale === trial.defaultScale) restore.defaultScale = saved.defaultScale;
    if (state.followCursor === trial.followCursor) restore.followCursor = saved.followCursor;
    if (Object.keys(restore).length > 0) state.hydratePreferences(restore);
  });
}

/** Settings → Appearance card for the cursor magnifier. Saved to config.toml with the page's Save button. */
export function CursorZoomSettingsCard({ magnifierZoom, magnifierFollowCursor, onMagnifierZoomChange, onMagnifierFollowCursorChange }: CursorZoomSettingsCardProps) {
  const { t } = useTranslation();
  const id = useId();
  const keys = useMagnifierKeys();
  const defaultScale = nearestZoomLevel(magnifierZoom / 100);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cursor-zoom-settings-title")}</CardTitle>
        <CardDescription>{t("cursor-zoom-settings-description")}</CardDescription>
      </CardHeader>
      <CardContent className="max-w-md space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`${id}-scale`}>{t("cursor-zoom-settings-default-scale")}</Label>
          <Select value={String(defaultScale)} onValueChange={(value) => onMagnifierZoomChange(Math.round(Number(value) * 100))}>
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
          <Select value={magnifierFollowCursor ? "follow" : "anchored"} onValueChange={(value) => onMagnifierFollowCursorChange(value === "follow")}>
            <SelectTrigger id={`${id}-pan`} className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="follow">{t("cursor-zoom-pan-follow")}</SelectItem>
              <SelectItem value="anchored">{t("cursor-zoom-pan-anchored")}</SelectItem>
            </SelectContent>
          </Select>
          <p className={uiText.hint}>{magnifierFollowCursor ? t("cursor-zoom-pan-follow-help", { freeze: CURSOR_ZOOM_FREEZE_LABEL }) : t("cursor-zoom-pan-anchored-help")}</p>
        </div>
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm">{t("cursor-zoom-settings-shortcut", { toggle: keys.toggle, in: keys.in, out: keys.out, exit: keys.exit ?? keys.unbound })}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              tryDraft({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, defaultScale, magnifierFollowCursor);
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

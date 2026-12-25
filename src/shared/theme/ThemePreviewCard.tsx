import { translate as tr } from "@/i18n";
import { useEffect, useState } from "react";
import { diagnosticsApi } from "@/diagnostics/api";
import { themePalette } from "./themeContrast";
import { themeProperties } from "./theme";
import { ThemeSample } from "./ThemeSample";
import { Check } from "lucide-react";
import { cn } from "@/shared/utils/utils";
import { Button } from "@/shared/ui/button";

export function ThemePreviewCard({
  id,
  label,
  blurb,
  selected,
  active,
  onSelect,
}: {
  id: string;
  label: string;
  blurb: string;
  selected: boolean;
  active: boolean;
  onSelect: () => void;
}) {
  const [preview, setPreview] = useState<
    { id: string; status: "loading" | "error" } | { id: string; status: "ready"; colors: Record<string, string> }
  >({ id, status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setPreview({ id, status: "loading" });
    diagnosticsApi.resolveTheme(id).then((theme) => {
      if (!cancelled) setPreview({ id, status: "ready", colors: themeProperties(themePalette(theme.variables)) });
    }).catch(() => {
      if (!cancelled) setPreview({ id, status: "error" });
    });
    return () => { cancelled = true; };
  }, [id]);
  const colors = preview.id === id && preview.status === "ready" ? preview.colors : null;
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        "h-auto items-stretch whitespace-normal rounded-lg p-3 text-left flex flex-col gap-2 hover:border-ring bg-card text-card-foreground",
        selected && "border-ring ring-1 ring-ring",
        active && "bg-accent text-accent-foreground"
      )}
      title={tr("theme-preview", { theme: label })}
    >
      <div className="flex items-center gap-2 max-sm:min-w-0">
        <span className="flex-1 whitespace-nowrap text-sm font-semibold max-sm:min-w-0 max-sm:truncate">{label}</span>
        {selected && (
          <span className="shrink-0 whitespace-nowrap text-xs font-medium px-1.5 py-0.5 rounded bg-primary text-primary-foreground">
            {tr("gui-saved")}
          </span>
        )}
        {active && !selected && (
          <span className="shrink-0 whitespace-nowrap text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
            {tr("gui-preview")}
          </span>
        )}
        {active && <Check className="text-primary-text shrink-0" />}
      </div>
      {colors ? <ThemeSample colors={colors} /> : <span className="flex min-h-16 items-center text-xs text-muted-foreground" role="status">
        {tr(preview.id === id && preview.status === "error" ? "theme-preview-unavailable" : "common-loading")}
      </span>}
      <span className="min-w-0 whitespace-normal break-words text-xs text-muted-foreground">{blurb}</span>
      <span className="whitespace-nowrap text-xs font-mono text-muted-foreground max-sm:min-w-0 max-sm:truncate">
        {id}
      </span>
    </Button>
  );
}

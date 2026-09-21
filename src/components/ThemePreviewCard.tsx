import { translate as tr } from "@/i18n";
import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { themeSwatches, type ThemeSwatches } from "@/lib/theme";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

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
    { id: string; status: "loading" | "error" } | { id: string; status: "ready"; swatches: ThemeSwatches }
  >({ id, status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setPreview({ id, status: "loading" });
    api.resolveTheme(id).then((theme) => {
      if (!cancelled) setPreview({ id, status: "ready", swatches: themeSwatches(theme.variables) });
    }).catch(() => {
      if (!cancelled) setPreview({ id, status: "error" });
    });
    return () => { cancelled = true; };
  }, [id]);
  const swatches = preview.id === id && preview.status === "ready" ? preview.swatches : null;
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onSelect}
      className={cn(
        "h-auto min-w-0 items-stretch whitespace-normal rounded-lg p-3 text-left flex flex-col gap-2 hover:border-primary/50 bg-card",
        selected && "border-primary ring-1 ring-primary",
        active && "bg-accent"
      )}
      title={tr("theme-preview", { theme: label })}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 whitespace-normal break-words text-sm font-semibold">{label}</span>
        {selected && (
          <span className="text-[0.625rem] font-medium px-1.5 py-0.5 rounded bg-primary text-primary-foreground">
            {tr("gui-saved")}
          </span>
        )}
        {active && !selected && (
          <span className="text-[0.625rem] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
            {tr("gui-preview")}
          </span>
        )}
        {active && <Check className="text-primary-text shrink-0" />}
      </div>
      {swatches ? <div className="flex gap-1">
        <span
          className="h-6 flex-1 rounded"
          style={{ background: `hsl(${swatches.bg})`, border: "1px solid var(--border)" }}
        />
        <span className="h-6 flex-1 rounded" style={{ background: `hsl(${swatches.primary})` }} />
        <span className="h-6 flex-1 rounded" style={{ background: `hsl(${swatches.muted})` }} />
        <span
          className="h-6 flex-1 rounded border"
          style={{ background: `hsl(${swatches.fg})` }}
          title={tr("gui-foreground")}
        />
      </div> : <span className="flex h-6 items-center text-xs text-muted-foreground" role="status">
        {tr(preview.id === id && preview.status === "error" ? "theme-preview-unavailable" : "common-loading")}
      </span>}
      <span className="min-w-0 whitespace-normal break-words text-xs text-muted-foreground">{blurb}</span>
      <span className="min-w-0 whitespace-normal break-all text-[0.625rem] font-mono text-muted-foreground">
        {id}
      </span>
    </Button>
  );
}

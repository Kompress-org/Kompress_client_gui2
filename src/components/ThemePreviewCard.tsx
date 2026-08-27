import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function ThemePreviewCard({
  id,
  label,
  blurb,
  selected,
  active,
  onSelect,
  swatches,
}: {
  id: string;
  label: string;
  blurb: string;
  selected: boolean;
  active: boolean;
  onSelect: () => void;
  swatches: { bg: string; fg: string; primary: string; muted: string };
}) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "text-left rounded-lg border p-3 flex flex-col gap-2 hover:border-primary/50 transition-colors bg-card",
        selected && "border-primary ring-1 ring-primary",
        active && "bg-accent",
      )}
      title={`Preview ${label}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold truncate flex-1">{label}</span>
        {selected && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary text-primary-foreground">Saved</span>}
        {active && !selected && <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Preview</span>}
        {active && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
      </div>
      <div className="flex gap-1">
        <span className="h-6 flex-1 rounded" style={{ background: `hsl(${swatches.bg})`, border: "1px solid hsl(var(--border))" }} />
        <span className="h-6 flex-1 rounded" style={{ background: `hsl(${swatches.primary})` }} />
        <span className="h-6 flex-1 rounded" style={{ background: `hsl(${swatches.muted})` }} />
        <span className="h-6 flex-1 rounded border" style={{ background: `hsl(${swatches.fg})` }} title="foreground" />
      </div>
      <span className="text-xs text-muted-foreground truncate">{blurb}</span>
      <span className="text-[10px] font-mono text-muted-foreground truncate">{id}</span>
    </button>
  );
}

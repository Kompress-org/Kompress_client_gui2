import { Badge } from "@/components/ui/badge";
import { translate as tr } from "@/i18n";
import { uiText } from "@/lib/uiText";

const MAX_VISIBLE_ITEMS = 50;

function fieldLabel(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

function primitive(value: unknown): string {
  if (value === null || value === undefined) return tr("invoice-review-empty");
  if (typeof value === "boolean") return value ? tr("common-yes") : tr("common-no");
  return String(value);
}

function ReviewValue({ value, depth }: { value: unknown; depth: number }) {
  if (depth >= 6) return <pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(value, null, 2)}</pre>;
  if (Array.isArray(value)) {
    return (
      <div className="space-y-2">
        <Badge variant="secondary">{tr("invoice-review-items", { count: String(value.length) })}</Badge>
        {value.slice(0, MAX_VISIBLE_ITEMS).map((item, index) => (
          <div key={index} className="rounded-md border bg-background p-2">
            <div className="mb-1 text-[11px] font-semibold text-muted-foreground">#{index + 1}</div>
            <ReviewValue value={item} depth={depth + 1} />
          </div>
        ))}
        {value.length > MAX_VISIBLE_ITEMS && (
          <p className={uiText.hint}>
            {tr("invoice-review-more-items", { count: String(value.length - MAX_VISIBLE_ITEMS) })}
          </p>
        )}
      </div>
    );
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return <span className={uiText.help}>{tr("invoice-review-empty")}</span>;
    return (
      <dl className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-[minmax(8rem,0.35fr)_minmax(0,1fr)]">
        {entries.map(([name, item]) => (
          <div key={name} className="contents">
            <dt className="break-words text-xs font-medium text-muted-foreground">{fieldLabel(name)}</dt>
            <dd className="min-w-0 break-words text-sm">
              <ReviewValue value={item} depth={depth + 1} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return <span className="whitespace-pre-wrap break-words text-sm">{primitive(value)}</span>;
}

export function InvoiceDataReview({ data }: { data: Record<string, unknown> }) {
  return <div className="min-w-0 rounded-lg border bg-muted/20 p-3"><ReviewValue value={data} depth={0} /></div>;
}

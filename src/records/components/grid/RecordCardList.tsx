import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronRight } from "lucide-react";

import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/shared/ui/sheet";

/** One row as a card: every text in it is already formatted for display. */
export type RecordCardItem = {
  key: string;
  /** Empty for a new row that was never saved. */
  id: string;
  title: string;
  fields: { key: string; label: string; value: string }[];
  unsaved: boolean;
  error?: string;
};

export type RecordCardSort = { key: string; direction: "asc" | "desc" };

type ListProps = {
  items: readonly RecordCardItem[];
  openedId: string;
  loading: boolean;
  emptyLabel: string;
  countLabel: string;
  hasMore: boolean;
  onLoadMore: () => void;
  onOpen: (item: RecordCardItem) => void;
};

/** Rows as tappable cards, one scroll container, rendered in batches. */
export function RecordCardList({ items, openedId, loading, emptyLabel, countLabel, hasMore, onLoadMore, onOpen }: ListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const shownOpenedRef = useRef("");
  // Coming back from the form, the list starts at the record that was open there.
  useEffect(() => {
    if (!openedId || shownOpenedRef.current === openedId) return;
    const card = scrollRef.current?.querySelector('[data-opened="true"]');
    if (!card) return;
    shownOpenedRef.current = openedId;
    card.scrollIntoView({ block: "center" });
  }, [openedId, items]);

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-2 pb-4" aria-busy={loading || undefined}>
      {items.length === 0 ? (
        <p className="px-1 py-8 text-center text-sm text-muted-foreground">{loading ? tr("app-loading") : emptyLabel}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className="flex min-h-11 w-full min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-3 text-left text-card-foreground transition-colors active:bg-accent active:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring data-[opened=true]:border-ring data-[opened=true]:ring-1 data-[opened=true]:ring-ring"
                data-opened={item.id !== "" && item.id === openedId ? "true" : undefined}
                onClick={() => onOpen(item)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                  <span className="shrink-0 rounded-full border px-2 font-mono text-xs leading-5 text-muted-foreground tabular-nums">
                    {item.id ? `#${item.id}` : tr("record-state-new")}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </span>
                {(item.unsaved || item.error) && (
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                    {item.unsaved && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning-surface px-2 leading-5 text-warning-surface-foreground">
                        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                        {tr("record-buffer-unsaved")}
                      </span>
                    )}
                    {item.error && (
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-destructive-surface px-2 leading-5 text-destructive-surface-foreground">
                        <AlertCircle className="size-3 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 truncate">{item.error}</span>
                      </span>
                    )}
                  </span>
                )}
                {item.fields.length > 0 && (
                  <dl className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-0.5 text-sm">
                    {item.fields.map((field) => (
                      <div key={field.key} className="contents">
                        <dt className="min-w-0 truncate text-muted-foreground">{field.label}</dt>
                        <dd className="min-w-0 truncate">{field.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && <p className="px-1 pt-3 text-center text-xs text-muted-foreground">{countLabel}</p>}
      {hasMore && (
        <Button type="button" variant="outline" className="mt-2 min-h-11 w-full" onClick={onLoadMore}>
          {tr("gui-load-more")}
        </Button>
      )}
    </div>
  );
}

type SortProps = {
  options: readonly { key: string; label: string }[];
  sort: RecordCardSort | null;
  onSortChange: (sort: RecordCardSort | null) => void;
  className?: string;
};

/** Sort column and direction in a bottom sheet, with rows big enough to tap. */
export function RecordSortSheet({ options, sort, onSortChange, className }: SortProps) {
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<RecordCardSort["direction"]>(sort?.direction ?? "asc");
  const active = sort ? options.find((option) => option.key === sort.key) : undefined;
  const choose = (key: string | null) => {
    onSortChange(key === null ? null : { key, direction });
    setOpen(false);
  };
  const turn = (next: RecordCardSort["direction"]) => {
    setDirection(next);
    if (sort) onSortChange({ ...sort, direction: next });
  };
  const optionClass = "flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md px-3 text-left text-sm active:bg-accent focus-visible:outline-2 focus-visible:outline-ring data-[selected=true]:font-medium";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant={sort ? "secondary" : "outline"} size="sm" className={className} title={active?.label}>
          {sort ? sort.direction === "asc" ? <ArrowUp /> : <ArrowDown /> : <ArrowUpDown />}
          <span className="max-w-[6rem] truncate">{active?.label ?? tr("record-grid-sort")}</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" aria-describedby={undefined} className="max-h-[min(40rem,85dvh)] gap-2 px-3">
        <SheetHeader className="p-0 pt-2 pr-12">
          <SheetTitle>{tr("record-grid-sort")}</SheetTitle>
        </SheetHeader>
        <div className="grid shrink-0 grid-cols-2 gap-2">
          {(["asc", "desc"] as const).map((value) => (
            <Button key={value} type="button" variant={direction === value ? "secondary" : "outline"} className="min-h-11"
              aria-pressed={direction === value} onClick={() => turn(value)}>
              {value === "asc" ? <ArrowUp /> : <ArrowDown />}
              {value === "asc" ? tr("reports-sort-ascending") : tr("reports-sort-descending")}
            </Button>
          ))}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <li>
            <button type="button" className={optionClass} data-selected={!sort ? "true" : undefined} onClick={() => choose(null)}>
              <span className="min-w-0 flex-1 truncate">{tr("record-grid-sort-default")}</span>
              {!sort && <Check className="size-4 shrink-0" aria-hidden="true" />}
            </button>
          </li>
          {options.map((option) => {
            const selected = sort?.key === option.key;
            return (
              <li key={option.key}>
                <button type="button" className={optionClass} data-selected={selected ? "true" : undefined} aria-pressed={selected} onClick={() => choose(option.key)}>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {selected && <Check className="size-4 shrink-0" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

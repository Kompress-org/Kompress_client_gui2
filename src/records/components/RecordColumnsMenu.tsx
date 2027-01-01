import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Columns3, LocateFixed, Search, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/shared/ui/sheet";
import { Switch } from "@/shared/ui/switch";
import { FieldInspectorCard, type NewerLinkInfo } from "@/records/components/FieldInspectorCard";
import { FieldOriginIcon } from "@/records/components/FieldOriginIcon";
import { fieldFilterCategory, fieldSummaryInfo, fieldTagInfo, linkedFieldSource, type FieldFilterCategory } from "@/records/lib/fieldInfo";
import type { EffectiveCarryRules } from "@/tables/lib/carryMappings";
import { showsOverride, type ValueOverrideState } from "@/records/lib/computedScripts";
import type { ResolvedLink } from "@/records/lib/linkVersions";
import type { FieldDefinition } from "@/records/lib/state";

type ColumnFilter = "all" | "visible" | FieldFilterCategory;

const BASE_FILTERS: ColumnFilter[] = ["all", "editable", "links", "formulas", "system"];

const coarsePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

function filterLabel(filter: ColumnFilter): string {
  switch (filter) {
    case "all": return tr("record-columns-filter-all");
    case "visible": return tr("record-columns-filter-visible");
    case "editable": return tr("record-columns-filter-editable");
    case "links": return tr("record-columns-filter-links");
    case "formulas": return tr("record-columns-filter-formulas");
    case "system": return tr("record-columns-filter-system");
  }
}

function searchText(field: FieldDefinition): string {
  const info = field.columnInfo;
  return [
    field.originalDisplayName, field.dataKey, field.fieldType, field.dataType, info?.link_target,
    linkedFieldSource(field)?.source, info?.script?.readable_formula, info?.script?.script,
    ...(info?.ledger_sources ?? []).flatMap((source) => [`${source.table}.${source.column}`, source.link_column]),
    ...(info?.ledger_targets ?? []).flatMap((target) => [`${target.target_table}.${target.target_column}`, target.link_column]),
  ].filter(Boolean).join("\n").toLowerCase();
}

/** Phones get the menu as a bottom sheet with room for its list; wider screens keep the popover. */
function ColumnsMenuContent({ phone, title, children, onOpenAutoFocus, onCloseAutoFocus }: {
  phone: boolean;
  title: string;
  children: ReactNode;
  onOpenAutoFocus: (event: Event) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  if (!phone) return (
    <PopoverContent align="end" className="flex max-h-[min(36rem,80vh)] w-[min(28rem,calc(100vw-2rem))] flex-col gap-2 p-2 max-md:max-h-[min(36rem,70dvh)]"
      aria-label={title} onOpenAutoFocus={onOpenAutoFocus} onCloseAutoFocus={onCloseAutoFocus}>
      {children}
    </PopoverContent>
  );
  // A fixed height keeps the search and filters in place while the list scrolls; the keyboard only shrinks it.
  return (
    <SheetContent side="bottom" aria-describedby={undefined} className="h-[min(40rem,85dvh)] gap-2 px-3"
      onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}
      onCloseAutoFocus={onCloseAutoFocus}>
      <SheetHeader className="p-0 pt-2 pr-12">
        <SheetTitle>{title}</SheetTitle>
      </SheetHeader>
      {children}
    </SheetContent>
  );
}

export type RecordColumnsSavedFilter = {
  /** Whether the saved grid column view is currently active. */
  enabled: boolean;
  /** Number of current table columns shown when this saved view is active. */
  visibleCount: number;
  onEnabledChange: (enabled: boolean) => void;
  onReset: () => void;
};

export type RecordColumnsMenuProps = {
  fields: FieldDefinition[];
  /** The grid's column visibility; without `onToggleColumn` the menu shows no checkboxes. */
  hiddenColumns?: ReadonlySet<string>;
  onToggleColumn?: (dataKey: string, visible: boolean) => void;
  /** Bulk-toggle a set of columns (e.g. matching search/filter or all columns). */
  onSetColumnsVisible?: (dataKeys: readonly string[], visible: boolean) => void;
  /** Show exclusively these columns and hide all others. */
  onShowOnlyColumns?: (dataKeys: readonly string[]) => void;
  /** Persisted grid column view controls, when present. */
  savedFilter?: RecordColumnsSavedFilter | null;
  /** The form's active column; selecting a column name moves the cursor there. */
  activeDataKey?: string;
  onSelectField?: (index: number) => void;
  valuesByKey?: Record<string, string>;
  linkDisplayByKey?: Record<string, string>;
  modifiedKeys?: ReadonlySet<string>;
  resolvedLinks?: Record<string, ResolvedLink>;
  newerLinksByColumn?: Record<string, NewerLinkInfo>;
  /** Copied fields that already hold the latest value of their source. */
  currentCopies?: ReadonlySet<string>;
  valueOverrides?: ValueOverrideState;
  carry?: EffectiveCarryRules | null;
  factsByKey?: Record<string, Array<[string, string]>>;
  onResetOverride?: (dataKey: string) => void;
  triggerClassName?: string;
  /** Phones get the menu as a bottom sheet instead of a popover. */
  isPhone?: boolean;
};

/** The table's columns at a glance: what each one is, where its value comes from, and (on the grid) which are shown. */
export function RecordColumnsMenu({
  fields, hiddenColumns, onToggleColumn, onSetColumnsVisible, onShowOnlyColumns, savedFilter, activeDataKey, onSelectField,
  valuesByKey, linkDisplayByKey, modifiedKeys, resolvedLinks, newerLinksByColumn, currentCopies, valueOverrides, carry, factsByKey, onResetOverride, triggerClassName, isPhone = false,
}: RecordColumnsMenuProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ColumnFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [showHighlight, setShowHighlight] = useState(false);
  // Moving to a column hands focus to the form, so closing must not return it to the trigger.
  const keepFocusRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);

  const categories = useMemo(() => fields.map(fieldFilterCategory), [fields]);
  const hiddenCount = useMemo(
    () => (hiddenColumns ? fields.reduce((count, field) => count + (hiddenColumns.has(field.dataKey) ? 1 : 0), 0) : 0),
    [fields, hiddenColumns],
  );
  const visibleCount = fields.length - hiddenCount;
  const counts = useMemo(() => {
    const result: Record<ColumnFilter, number> = { all: fields.length, visible: visibleCount, editable: 0, links: 0, formulas: 0, system: 0 };
    for (const category of categories) result[category] += 1;
    return result;
  }, [fields.length, visibleCount, categories]);
  const searchIndex = useMemo(() => fields.map(searchText), [fields]);
  const needle = query.trim().toLowerCase();
  const isNarrowed = needle.length > 0 || filter !== "all";
  const shown = fields
    .map((field, index) => ({ field, index }))
    .filter(({ field, index }) => {
      const matchesFilter = filter === "all"
        ? true
        : filter === "visible"
          ? !hiddenColumns?.has(field.dataKey)
          : categories[index] === filter;
      return matchesFilter && (!needle || searchIndex[index]!.includes(needle));
    });
  const clampedHighlight = shown.length === 0 ? -1 : Math.min(highlightedIndex, shown.length - 1);

  useEffect(() => {
    setHighlightedIndex(0);
    setShowHighlight(needle.length > 0);
  }, [needle, filter]);

  useEffect(() => {
    if (filter === "visible" && hiddenCount === 0) setFilter("all");
  }, [filter, hiddenCount]);

  const filters = useMemo<ColumnFilter[]>(
    () => onToggleColumn && (hiddenCount > 0 || filter === "visible")
      ? ["all", "visible", "editable", "links", "formulas", "system"]
      : BASE_FILTERS,
    [onToggleColumn, hiddenCount, filter],
  );

  const shownKeys = shown.map(({ field }) => field.dataKey);
  const shownVisibleCount = shown.reduce((count, { field }) => count + (hiddenColumns?.has(field.dataKey) ? 0 : 1), 0);
  const alreadyOnlyMatching = shown.length > 0 && shownVisibleCount === shown.length && visibleCount === shown.length;
  const hasActiveFilter = Boolean(onToggleColumn && hiddenCount > 0);

  const selectField = onSelectField && ((index: number) => {
    keepFocusRef.current = true;
    setOpen(false);
    onSelectField(index);
  });
  const jumpToField = selectField && ((dataKey: string) => {
    const index = fields.findIndex((field) => field.dataKey === dataKey);
    if (index >= 0) selectField(index);
  });

  const scrollHighlightIntoView = (index: number) => {
    requestAnimationFrame(() => itemRefs.current[index]?.scrollIntoView({ block: "nearest" }));
  };

  const triggerButton = (
    <Button type="button" reserveBorder variant={hasActiveFilter ? "secondary" : "outline"} size="sm" className={triggerClassName ?? "h-7 max-md:h-9"}>
      <Columns3 />
      <span className="max-md:sr-only">{tr("record-grid-columns")}</span>
      {hasActiveFilter && (
        <span className="tabular-nums text-xs opacity-75">
          <span className="inline-block text-right" style={{ width: `${String(fields.length).length}ch` }}>{visibleCount}</span>/{fields.length}
        </span>
      )}
    </Button>
  );

  const MenuRoot = isPhone ? Sheet : Popover;
  const MenuTrigger = isPhone ? SheetTrigger : PopoverTrigger;

  return (
    <div className="inline-flex shrink-0 items-center gap-1">
      <MenuRoot open={open} onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          keepFocusRef.current = false;
          setHighlightedIndex(0);
          setShowHighlight(needle.length > 0);
        }
      }}>
        <MenuTrigger asChild>{triggerButton}</MenuTrigger>
        <ColumnsMenuContent phone={isPhone} title={tr("record-columns-title")}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            // A touch screen would raise its keyboard over half the list before anything is chosen.
            if (!coarsePointer()) searchInputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => { if (keepFocusRef.current) event.preventDefault(); }}>
          {onToggleColumn && savedFilter && (
            <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/50 px-2 py-1.5 text-xs">
              <label className="flex min-w-0 cursor-pointer items-center gap-2">
                <Switch size="sm" checked={savedFilter.enabled} onCheckedChange={savedFilter.onEnabledChange}
                  aria-label={tr("record-columns-toggle-saved")} />
                <span className="truncate font-medium">
                  {savedFilter.enabled
                    ? tr("record-columns-saved-active", { visible: savedFilter.visibleCount, total: fields.length })
                    : tr("record-columns-saved-paused", { visible: savedFilter.visibleCount, total: fields.length })}
                </span>
              </label>
              <Button type="button" variant="ghost" size="xs" className="[@media(pointer:coarse)]:min-h-11" onClick={savedFilter.onReset}>
                {tr("record-columns-reset")}
              </Button>
            </div>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (shown.length === 0) return;
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  const next = showHighlight ? (clampedHighlight + 1) % shown.length : 0;
                  setHighlightedIndex(next);
                  setShowHighlight(true);
                  scrollHighlightIntoView(next);
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  const next = showHighlight ? (clampedHighlight - 1 + shown.length) % shown.length : shown.length - 1;
                  setHighlightedIndex(next);
                  setShowHighlight(true);
                  scrollHighlightIntoView(next);
                } else if (event.key === "Enter") {
                  if (event.shiftKey && onShowOnlyColumns && isNarrowed) {
                    event.preventDefault();
                    onShowOnlyColumns(shownKeys);
                    return;
                  }
                  const target = shown[Math.max(0, clampedHighlight)];
                  if (!target) return;
                  event.preventDefault();
                  if (onToggleColumn) {
                    const currentlyVisible = !hiddenColumns?.has(target.field.dataKey);
                    onToggleColumn(target.field.dataKey, !currentlyVisible);
                    if (shown.length === 1 && needle) event.currentTarget.select();
                  } else if (selectField) {
                    selectField(target.index);
                  }
                }
              }}
              className={query ? "h-8 pr-7 pl-8 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:pr-11 [@media(pointer:coarse)]:text-[max(1rem,16px)]" : "h-8 pl-8 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:text-[max(1rem,16px)]"}
              placeholder={tr("record-columns-search")}
              aria-label={tr("record-columns-search")}
            />
            {query && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:right-0 [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:size-11 [@media(pointer:coarse)]:items-center [@media(pointer:coarse)]:justify-center"
                aria-label={tr("record-columns-clear-search")}
                title={tr("record-columns-clear-search")}
                onClick={() => { setQuery(""); searchInputRef.current?.focus(); }}
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label={tr("record-columns-filter")}>
            {filters.map((value) => (
              <Button key={value} type="button" variant={filter === value ? "secondary" : "ghost"} size="xs" className="[@media(pointer:coarse)]:min-h-11"
                aria-pressed={filter === value} disabled={value !== "all" && value !== "visible" && counts[value] === 0} onClick={() => setFilter(value)}>
                {filterLabel(value)}
                <span className="tabular-nums text-muted-foreground">{counts[value]}</span>
              </Button>
            ))}
          </div>
          {onToggleColumn && fields.length > 0 && (onSetColumnsVisible || onShowOnlyColumns) && (
            <div className="flex flex-wrap items-center gap-1 border-b pb-1.5">
              {isNarrowed ? (
                <>
                  {onShowOnlyColumns && (
                    <Button type="button" variant={shown.length > 0 && !alreadyOnlyMatching ? "secondary" : "ghost"} size="xs" className="[@media(pointer:coarse)]:min-h-11"
                      disabled={shown.length === 0 || alreadyOnlyMatching}
                      onClick={() => onShowOnlyColumns(shownKeys)}>
                      {tr("record-columns-only-matching")}
                    </Button>
                  )}
                  {onSetColumnsVisible && (
                    <>
                      <Button type="button" variant="ghost" size="xs" className="[@media(pointer:coarse)]:min-h-11"
                        disabled={shown.length === 0 || shownVisibleCount === shown.length}
                        onClick={() => onSetColumnsVisible(shownKeys, true)}>
                        {tr("record-columns-show-matching")}
                      </Button>
                      <Button type="button" variant="ghost" size="xs" className="[@media(pointer:coarse)]:min-h-11"
                        disabled={shown.length === 0 || shownVisibleCount === 0}
                        onClick={() => onSetColumnsVisible(shownKeys, false)}>
                        {tr("record-columns-hide-matching")}
                      </Button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <Button type="button" variant="ghost" size="xs" className="[@media(pointer:coarse)]:min-h-11" disabled={hiddenCount === 0}
                    onClick={() => {
                      if (savedFilter?.enabled) savedFilter.onEnabledChange(false);
                      else onSetColumnsVisible?.(fields.map((field) => field.dataKey), true);
                    }}>
                    {tr("record-columns-show-all")}
                  </Button>
                  {onSetColumnsVisible && (
                    <Button type="button" variant="ghost" size="xs" className="[@media(pointer:coarse)]:min-h-11" disabled={visibleCount === 0}
                      onClick={() => onSetColumnsVisible(fields.map((field) => field.dataKey), false)}>
                      {tr("record-columns-hide-all")}
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
          <ul className="record-text min-h-0 flex-1 space-y-0.5 overflow-y-auto">
            {shown.length === 0 && <li className="px-2 py-3 text-center text-xs text-muted-foreground">{tr("record-columns-none")}</li>}
            {shown.map(({ field, index }, shownIndex) => {
              const key = field.dataKey;
              const isExpanded = expanded === key;
              const isHighlighted = showHighlight && shownIndex === clampedHighlight;
              const override = valueOverrides?.[key];
              const overridden = showsOverride(field, override);
              const linkColumn = field.isLink ? key : linkedFieldSource(field)?.linkColumn;
              const newerLink = linkColumn && !currentCopies?.has(key) ? newerLinksByColumn?.[linkColumn] ?? null : null;
              const tag = fieldTagInfo(field, { overridden, stale: !!newerLink });
              const summary = fieldSummaryInfo(field);
              const category = categories[index];
              const subtitle = summary.formulaPreview ?? summary.descriptionText ?? (category === "links" ? summary.kindText : field.fieldType || field.dataType);
              const visible = !hiddenColumns?.has(key);
              const name = field.originalDisplayName;
              return (
                <li
                  key={key}
                  ref={(node) => { itemRefs.current[shownIndex] = node; }}
                  className="rounded"
                  data-active={key === activeDataKey || undefined}
                >
                  <div className={`flex items-center gap-2 rounded px-1.5 py-1 hover:bg-muted ${key === activeDataKey || isHighlighted ? "bg-muted" : ""} ${isHighlighted ? "ring-1 ring-ring/50" : ""}`}>
                    {onToggleColumn && (
                      <Checkbox checked={visible} onCheckedChange={(checked) => onToggleColumn(key, checked === true)}
                        aria-label={tr("record-columns-show", { column: name })} />
                    )}
                    {onToggleColumn ? (
                      <button type="button" className="min-w-0 flex-1 text-left [@media(pointer:coarse)]:min-h-11" onClick={() => onToggleColumn(key, !visible)}>
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className={`min-w-0 truncate text-sm ${visible ? "" : "text-muted-foreground"}`} title={name}>{name}</span>
                          {tag && <FieldOriginIcon tag={tag} />}
                        </div>
                        <div className={`truncate text-xs text-muted-foreground ${summary.formulaPreview ? "font-mono" : ""}`} title={subtitle}>{subtitle}</div>
                      </button>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {selectField ? (
                            <button type="button" className="min-w-0 truncate text-left text-sm hover:underline focus-visible:underline [@media(pointer:coarse)]:min-h-11" title={tr("record-columns-go-to", { column: name })}
                              onClick={() => selectField(index)}>
                              {name}
                            </button>
                          ) : (
                            <span className="min-w-0 truncate text-sm" title={name}>{name}</span>
                          )}
                          {tag && <FieldOriginIcon tag={tag} />}
                        </div>
                        <div className={`truncate text-xs text-muted-foreground ${summary.formulaPreview ? "font-mono" : ""}`} title={subtitle}>{subtitle}</div>
                      </div>
                    )}
                    {onToggleColumn && selectField && (
                      <Button type="button" variant="ghost" size="icon-xs" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground max-md:size-8 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                        aria-label={tr("record-columns-go-to", { column: name })}
                        title={tr("record-columns-go-to", { column: name })}
                        onClick={() => selectField(index)}>
                        <LocateFixed />
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="icon-sm" className="h-6 w-6 shrink-0 max-md:size-8 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11" aria-expanded={isExpanded}
                      aria-label={isExpanded ? tr("record-columns-hide-details", { column: name }) : tr("record-columns-show-details", { column: name })}
                      title={isExpanded ? tr("record-columns-hide-details", { column: name }) : tr("record-columns-show-details", { column: name })}
                      onClick={() => setExpanded(isExpanded ? null : key)}>
                      {isExpanded ? <ChevronDown /> : <ChevronRight />}
                    </Button>
                  </div>
                  {isExpanded && (
                    <div className="mx-1.5 mb-1 rounded border bg-background p-2">
                      <FieldInspectorCard field={field} fields={fields}
                        valuesByKey={valuesByKey} linkDisplayByKey={linkDisplayByKey} modifiedKeys={modifiedKeys}
                        override={overridden ? override : null}
                        resolvedLink={field.isLink ? resolvedLinks?.[key] ?? null : null}
                        newerLink={newerLink}
                        carry={carry}
                        facts={factsByKey?.[key]}
                        onJumpToField={jumpToField}
                        onResetOverride={overridden && onResetOverride ? () => onResetOverride(key) : undefined} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </ColumnsMenuContent>
      </MenuRoot>
      {hasActiveFilter && savedFilter?.enabled && (
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className={triggerClassName ? `${triggerClassName} w-8 px-0 max-md:w-10` : "h-7 w-7 px-0 max-md:h-9 max-md:w-9"}
          aria-label={tr("record-columns-disable")}
          title={tr("record-columns-disable")}
          onClick={() => savedFilter.onEnabledChange(false)}
        >
          <X className="size-3.5" />
        </Button>
      )}
    </div>
  );
}

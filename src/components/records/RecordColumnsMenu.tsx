import { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Columns3, Search } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FieldInspectorCard, type NewerLinkInfo } from "@/components/records/FieldInspectorCard";
import { fieldFilterCategory, fieldSummaryInfo, fieldTagInfo, linkedFieldSource, type FieldFilterCategory } from "@/lib/forms/fieldInfo";
import type { EffectiveCarryRules } from "@/lib/forms/carryMappings";
import { hasVisibleScriptOverride, type ScriptOverrideState } from "@/lib/forms/computedScripts";
import type { ResolvedLink } from "@/lib/forms/linkVersions";
import type { FormTableScript } from "@/lib/forms/scripts";
import type { FieldDefinition } from "@/lib/forms/state";
import type { FieldValidation } from "@/lib/forms/validation";

type ColumnFilter = "all" | FieldFilterCategory;

const FILTERS: ColumnFilter[] = ["all", "editable", "links", "formulas", "system"];

function filterLabel(filter: ColumnFilter): string {
  switch (filter) {
    case "all": return tr("record-columns-filter-all");
    case "editable": return tr("record-columns-filter-editable");
    case "links": return tr("record-columns-filter-links");
    case "formulas": return tr("record-columns-filter-formulas");
    case "system": return tr("record-columns-filter-system");
  }
}

function searchText(field: FieldDefinition): string {
  return [
    field.originalDisplayName, field.dataKey, field.fieldType, field.dataType, field.linkTargetTable,
    linkedFieldSource(field)?.source, field.script?.script,
  ].filter(Boolean).join("\n").toLowerCase();
}

export type RecordColumnsMenuProps = {
  fields: FieldDefinition[];
  tableName: string;
  scripts: FormTableScript[];
  /** Parallel to `fields`. */
  validations?: Array<FieldValidation | null | undefined>;
  /** The grid's column visibility; without `onToggleColumn` the menu shows no checkboxes. */
  hiddenColumns?: ReadonlySet<string>;
  onToggleColumn?: (dataKey: string, visible: boolean) => void;
  /** The form's active column; selecting a column name moves the cursor there. */
  activeDataKey?: string;
  onSelectField?: (index: number) => void;
  valuesByKey?: Record<string, string>;
  linkDisplayByKey?: Record<string, string>;
  modifiedKeys?: ReadonlySet<string>;
  resolvedLinks?: Record<string, ResolvedLink>;
  newerLinksByColumn?: Record<string, NewerLinkInfo>;
  scriptOverrides?: ScriptOverrideState;
  carry?: EffectiveCarryRules | null;
  factsByKey?: Record<string, Array<[string, string]>>;
  onResetOverride?: (dataKey: string) => void;
  triggerClassName?: string;
};

/** The table's columns at a glance: what each one is, where its value comes from, and (on the grid) which are shown. */
export function RecordColumnsMenu({
  fields, tableName, scripts, validations, hiddenColumns, onToggleColumn, activeDataKey, onSelectField,
  valuesByKey, linkDisplayByKey, modifiedKeys, resolvedLinks, newerLinksByColumn, scriptOverrides, carry, factsByKey, onResetOverride, triggerClassName,
}: RecordColumnsMenuProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ColumnFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  // Moving to a column hands focus to the form, so closing must not return it to the trigger.
  const keepFocusRef = useRef(false);

  const categories = useMemo(() => fields.map(fieldFilterCategory), [fields]);
  const counts = useMemo(() => {
    const result: Record<ColumnFilter, number> = { all: fields.length, editable: 0, links: 0, formulas: 0, system: 0 };
    for (const category of categories) result[category] += 1;
    return result;
  }, [fields.length, categories]);
  const searchIndex = useMemo(() => fields.map(searchText), [fields]);
  const needle = query.trim().toLowerCase();
  const shown = fields
    .map((field, index) => ({ field, index }))
    .filter(({ index }) => (filter === "all" || categories[index] === filter) && (!needle || searchIndex[index]!.includes(needle)));

  const selectField = onSelectField && ((index: number) => {
    keepFocusRef.current = true;
    setOpen(false);
    onSelectField(index);
  });
  const jumpToField = selectField && ((dataKey: string) => {
    const index = fields.findIndex((field) => field.dataKey === dataKey);
    if (index >= 0) selectField(index);
  });

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) keepFocusRef.current = false; }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={triggerClassName ?? "h-7"}>
          <Columns3 />
          {tr("record-grid-columns")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[min(36rem,80vh)] w-[min(28rem,calc(100vw-2rem))] flex-col gap-2 p-2"
        aria-label={tr("record-columns-title")}
        onCloseAutoFocus={(event) => { if (keepFocusRef.current) event.preventDefault(); }}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} className="h-8 pl-8"
            placeholder={tr("record-columns-search")} aria-label={tr("record-columns-search")} />
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={tr("record-columns-filter")}>
          {FILTERS.map((value) => (
            <Button key={value} type="button" variant={filter === value ? "secondary" : "ghost"} size="xs"
              aria-pressed={filter === value} disabled={value !== "all" && counts[value] === 0} onClick={() => setFilter(value)}>
              {filterLabel(value)}
              <span className="tabular-nums text-muted-foreground">{counts[value]}</span>
            </Button>
          ))}
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
          {shown.length === 0 && <li className="px-2 py-3 text-center text-xs text-muted-foreground">{tr("record-columns-none")}</li>}
          {shown.map(({ field, index }) => {
            const key = field.dataKey;
            const isExpanded = expanded === key;
            const override = scriptOverrides?.[key];
            const overridden = hasVisibleScriptOverride(override);
            const linkColumn = field.isLink ? key : linkedFieldSource(field)?.linkColumn;
            const newerLink = linkColumn ? newerLinksByColumn?.[linkColumn] ?? null : null;
            const tag = fieldTagInfo(field, { overridden, stale: !!newerLink });
            const summary = fieldSummaryInfo(field);
            const category = categories[index];
            const subtitle = summary.descriptionText ?? summary.formulaPreview ?? (category === "links" ? summary.kindText : field.fieldType || field.dataType);
            const visible = !hiddenColumns?.has(key);
            const name = field.originalDisplayName;
            return (
              <li key={key} className="rounded" data-active={key === activeDataKey || undefined}>
                <div className={`flex items-center gap-2 rounded px-1.5 py-1 hover:bg-muted ${key === activeDataKey ? "bg-muted" : ""}`}>
                  {onToggleColumn && (
                    <Checkbox checked={visible} onCheckedChange={(checked) => onToggleColumn(key, checked === true)}
                      aria-label={tr("record-columns-show", { column: name })} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {selectField ? (
                        <button type="button" className="min-w-0 truncate text-left text-sm hover:underline focus-visible:underline" title={tr("record-columns-go-to", { column: name })}
                          onClick={() => selectField(index)}>
                          {name}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate text-sm" title={name}>{name}</span>
                      )}
                      {tag && <span className="record-field-tag" data-tone={tag.tone} title={tag.title}>{tag.label}</span>}
                    </div>
                    <div className={`truncate text-xs text-muted-foreground ${!summary.descriptionText && summary.formulaPreview ? "font-mono" : ""}`} title={subtitle}>{subtitle}</div>
                  </div>
                  <Button type="button" variant="ghost" size="icon-sm" className="h-6 w-6 shrink-0" aria-expanded={isExpanded}
                    aria-label={isExpanded ? tr("record-columns-hide-details", { column: name }) : tr("record-columns-show-details", { column: name })}
                    title={isExpanded ? tr("record-columns-hide-details", { column: name }) : tr("record-columns-show-details", { column: name })}
                    onClick={() => setExpanded(isExpanded ? null : key)}>
                    {isExpanded ? <ChevronDown /> : <ChevronRight />}
                  </Button>
                </div>
                {isExpanded && (
                  <div className="mx-1.5 mb-1 rounded border bg-background p-2">
                    <FieldInspectorCard field={field} fields={fields} tableName={tableName} scripts={scripts}
                      valuesByKey={valuesByKey} linkDisplayByKey={linkDisplayByKey} modifiedKeys={modifiedKeys}
                      override={overridden ? override : null}
                      resolvedLink={field.isLink ? resolvedLinks?.[key] ?? null : null}
                      newerLink={newerLink}
                      validation={validations?.[index]}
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
      </PopoverContent>
    </Popover>
  );
}

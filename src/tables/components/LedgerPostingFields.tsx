import { useEffect, useState } from "react";
import { translate as tr } from "@/i18n";
import type { ConversionDefinition, LedgerPostingDefinition } from "@/tables/api";
import type { Rate } from "@/tables/lib/rateGroups";
import type { LedgerTarget, LedgerTargetTable, ProjectionLink } from "@/tables/lib/linkProjections";
import { X } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/shared/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

/** Column types whose value can post into a ledger. */
export const POSTABLE_TYPES = new Set(["int", "bigint", "numeric", "money", "boolean", "text"]);

const INTEGER_TYPES = new Set(["int", "bigint"]);
const QUANTITY_TYPES = new Set(["int", "bigint", "numeric", "money"]);

/** Whether a column of `source` type can post into `target`. Only narrows the
 * choices offered; the server decides what it accepts. */
function fits(source: string, currency: string, target: LedgerTarget) {
  const targetType = target.fieldType.trim().toLowerCase();
  switch (target.ledger) {
    case "quantity":
      if (INTEGER_TYPES.has(targetType)) return INTEGER_TYPES.has(source);
      if (targetType === "numeric") return INTEGER_TYPES.has(source) || source === "numeric";
      if (targetType === "money") return source === "money" && (!currency || !target.currency || currency === target.currency);
      return false;
    case "boolean": return source === "boolean";
    case "enum": return source === "text";
  }
}

const keyOf = (link: string, target: string) => `${link}\u0000${target}`;
const postingKey = (posting: LedgerPostingDefinition) => keyOf(posting.link_column, posting.target_column);

/** Boolean ledger operator: 0 none, 1 any push true, 2 all pushes true. */
export type BooleanLedger = 0 | 1 | 2;

/** A ledger a column can push into. `link` is the table's link column that
 * reaches it, or null when the table has no link to that table yet. */
export type LedgerPushOption = { key: string; table: string; target: string; link: string | null; label: string };

/** Every ledger column of the linkable tables that a column of `sourceType`
 * can push into. Through each existing link to its table, or, with none yet,
 * once without a link: choosing it adds the link. */
export function ledgerPushOptions({ canPost, sourceType, currency, links, targetTables }: {
  canPost: boolean;
  sourceType: string;
  currency: string;
  links: ProjectionLink[];
  targetTables: LedgerTargetTable[];
}): LedgerPushOption[] {
  if (!canPost) return [];
  return targetTables.flatMap((table) => {
    const tableLinks = links.filter((link) => link.target === table.name);
    return table.columns.filter((column) => fits(sourceType, currency, column)).flatMap<LedgerPushOption>((column) => {
      const label = `${table.name} → ${column.name}`;
      if (tableLinks.length === 0) return [{ key: `\u0001${keyOf(table.name, column.name)}`, table: table.name, target: column.name, link: null, label }];
      return tableLinks.map((link) => ({ key: keyOf(link.name, column.name), table: table.name, target: column.name, link: link.name,
        label: tableLinks.length > 1 ? `${label} (${link.name})` : label }));
    });
  });
}

/** "Is a ledger": a checkbox for a column that linked tables push into. A
 * Boolean ledger also asks whether any or all pushes must be true; inside a
 * flex row of checkboxes that select takes a line of its own below it. */
export function LedgerRoleField({ keeps, onKeepsChange, allowNegative, onAllowNegativeChange, canKeep, booleanLedger, onBooleanLedgerChange, canKeepBoolean, disabled }: {
  keeps: boolean;
  onKeepsChange: (keeps: boolean) => void;
  allowNegative: boolean;
  onAllowNegativeChange: (allowed: boolean) => void;
  canKeep: boolean;
  booleanLedger: BooleanLedger;
  onBooleanLedgerChange: (value: BooleanLedger) => void;
  canKeepBoolean: boolean;
  disabled: boolean;
}) {
  useEffect(() => { if (keeps && !canKeep) onKeepsChange(false); }, [keeps, canKeep, onKeepsChange]);
  useEffect(() => { if (booleanLedger && !canKeepBoolean) onBooleanLedgerChange(0); }, [booleanLedger, canKeepBoolean, onBooleanLedgerChange]);
  if (!canKeep && !canKeepBoolean) return null;
  const toggle = (checked: boolean) => {
    if (canKeep) {
      onKeepsChange(checked);
      onAllowNegativeChange(false);
    } else {
      onBooleanLedgerChange(checked ? 1 : 0);
    }
  };
  return <>
    <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
      <Checkbox checked={keeps || booleanLedger !== 0} disabled={disabled} onCheckedChange={(checked) => toggle(!!checked)} />
      {tr("builder-ledger-is")}
    </Label>
    {canKeep && keeps && <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
      <Checkbox checked={allowNegative} disabled={disabled} onCheckedChange={(v) => onAllowNegativeChange(v === true)} />
      {tr("ledger-allow-negative")}
    </Label>}
    {booleanLedger !== 0 && <div className="order-last basis-full">
      <Select value={String(booleanLedger)} onValueChange={(value) => onBooleanLedgerChange(value === "2" ? 2 : 1)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="1">{tr("builder-ledger-keep-any")}</SelectItem>
          <SelectItem value="2">{tr("builder-ledger-keep-all")}</SelectItem>
        </SelectContent>
      </Select>
    </div>}
  </>;
}

/** Why a column of `sourceType` cannot push into a ledger yet, or "". */
function pushBlocked(sourceType: string, dates: string[]) {
  return sourceType === "text" && dates.length === 0 ? tr("builder-posting-no-dates") : "";
}

/** "Push to ledger": only the checkbox, in the form that stages a column. The
 * ledgers are chosen afterwards on the staged column, in `LedgerPushTargets`.
 * Inside a flex row of checkboxes a reason it is unavailable takes a line of
 * its own below it. Hidden while no ledger can take the column. */
export function LedgerPushToggle({ checked, onChange, options, sourceType, dates, disabled }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  options: LedgerPushOption[];
  sourceType: string;
  dates: string[];
  disabled: boolean;
}) {
  const reason = disabled ? "" : pushBlocked(sourceType, dates);
  const unavailable = options.length === 0;
  useEffect(() => { if (checked && (disabled || reason || unavailable)) onChange(false); }, [checked, disabled, reason, unavailable, onChange]);
  if (unavailable) return null;
  return <>
    <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
      <Checkbox checked={checked} disabled={disabled || !!reason} onCheckedChange={(next) => onChange(!!next)} />
      {tr("builder-push")}
    </Label>
    {reason && <p className="order-last basis-full text-sm text-muted-foreground">{reason}</p>}
  </>;
}

/** The ledgers a staged column pushes into: one select per ledger plus an
 * empty one for the next. Choosing a ledger whose table is not linked yet
 * adds that link. Takes a line of its own inside a wrapping flex row. */
export function LedgerPushTargets({ column, converted, onChange, links, targetTables, onAddLink, dates, disabled }: {
  converted?: string;
  column: { field_type?: string; currency?: string; ledger_postings?: LedgerPostingDefinition[] };
  onChange: (value: LedgerPostingDefinition[]) => void;
  links: ProjectionLink[];
  targetTables: LedgerTargetTable[];
  /** Adds a link column to `table` and returns its name. */
  onAddLink?: (table: string) => string;
  dates: string[];
  disabled: boolean;
}) {
  const sourceType = String(column.field_type ?? "").trim().toLowerCase();
  const options = ledgerPushOptions({ canPost: true, sourceType, currency: String(column.currency ?? "").trim().toUpperCase(), links, targetTables })
    .filter((option) => option.link !== null || !!onAddLink);
  const value = column.ledger_postings ?? [];
  const needsDate = sourceType === "text";
  const isQuantity = QUANTITY_TYPES.has(sourceType);
  const offered = (posting: LedgerPostingDefinition) => options.some((option) => option.key === postingKey(posting))
    && (needsDate ? dates.includes(posting.date_column) : !posting.date_column);
  // A blueprint can reach the form before its target tables. Keep its explicit
  // conversion postings visible until the user removes or replaces them.
  const postings = converted ? value : value.filter(offered);

  // Drop choices no longer offered (a link or date column was removed).
  useEffect(() => { if (postings.length !== value.length) onChange(postings); }, [postings, value, onChange]);

  const posting = (
    key: string,
    date_column = needsDate ? dates[0] ?? "" : "",
    direction = 0,
  ): LedgerPostingDefinition | null => {
    const option = options.find((candidate) => candidate.key === key);
    if (!option) return null;
    const linkColumn = option.link ?? onAddLink?.(option.table);
    return linkColumn === undefined
      ? null
      : { link_column: linkColumn, target_column: option.target, date_column, direction: isQuantity ? direction : 0 };
  };
  const unused = options.filter((option) => !postings.some((existing) => postingKey(existing) === option.key));
  const replace = (index: number, next: LedgerPostingDefinition | null) => {
    if (next) onChange(postings.map((existing, position) => position === index ? next : existing));
  };
  const add = (key: string) => { const next = posting(key); if (next) onChange([...postings, next]); };
  const reason = pushBlocked(sourceType, dates);
  if (converted && !options.length && !postings.length) return null;
  return <div className="order-last basis-full space-y-2 pl-2">
    <p className="text-sm text-muted-foreground">{converted && <strong>{converted} · </strong>}{tr("builder-push")}</p>
    {reason && <p className="text-sm text-destructive-text">{reason}</p>}
    {postings.map((current, index) => <div key={postingKey(current)} className="flex flex-wrap items-center gap-2">
      {converted && !offered(current) && <span className="text-destructive-text">
        {current.link_column} → {current.target_column}
      </span>}
      <LedgerPicker value={postingKey(current)} disabled={disabled}
        onPick={(key) => replace(index, posting(key, current.date_column, current.direction ?? 0))}
        options={options.filter((option) => option.key === postingKey(current) || unused.includes(option))} />
      {isQuantity && <Select value={String(current.direction ?? 0)} disabled={disabled}
        onValueChange={(next) => replace(index, { ...current, direction: next === "1" ? 1 : 0 })}>
        <SelectTrigger className="w-auto min-w-28"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="0">{tr("builder-posting-add")}</SelectItem>
          <SelectItem value="1">{tr("builder-posting-subtract")}</SelectItem>
        </SelectContent>
      </Select>}
      {needsDate && <>
        <span className="text-sm text-muted-foreground">{tr("builder-posting-date")}</span>
        <Select value={current.date_column} disabled={disabled} onValueChange={(date_column) => replace(index, { ...current, date_column })}>
          <SelectTrigger className="w-auto min-w-32"><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
        </Select>
      </>}
      <Button type="button" size="icon" variant="ghost" disabled={disabled} aria-label={tr("common-remove")} title={tr("common-remove")}
        onClick={() => onChange(postings.filter((_, position) => position !== index))}><X /></Button>
    </div>)}
    {unused.length > 0 && <LedgerPicker value="" options={unused} disabled={disabled} onPick={add} />}
  </div>;
}

export function ConvertedLedgerTargets({ conversion, rates, name, onChange, ...props }: {
  conversion: ConversionDefinition;
  rates: Rate[];
  name: string;
  links: ProjectionLink[];
  targetTables: LedgerTargetTable[];
  onAddLink: (table: string) => string;
  disabled: boolean;
  onChange: (value: ConversionDefinition) => void;
}) {
  const currency = rates.find(rate => rate.name === conversion.rate_column)?.definition.target_currency;
  if (!currency) return null;
  const converted = conversion.column || `${name} in ${currency}`;
  return <LedgerPushTargets {...props} converted={converted} dates={[]}
    column={{ field_type: "money", currency, ledger_postings: conversion.ledger_postings }}
    onChange={ledger_postings => onChange({ ...conversion, ledger_postings })} />;
}

/** Picks one ledger; the list filters as the user types. */
function LedgerPicker({ value, options, disabled, onPick }: {
  value: string;
  options: LedgerPushOption[];
  disabled: boolean;
  onPick: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.key === value);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button type="button" variant="outline" className="w-auto min-w-48 justify-start max-sm:h-auto max-sm:min-h-9 max-sm:max-w-full max-sm:min-w-0 max-sm:whitespace-normal max-sm:text-left" disabled={disabled}
      role="combobox" aria-expanded={open}>
      {selected?.label ?? tr("builder-posting-target")}
    </Button></PopoverTrigger>
    <PopoverContent className="w-[min(36rem,calc(100vw-2rem))] p-0" align="start">
      <Command defaultValue={selected ? value : undefined}>
        <CommandInput listMode="picker" placeholder={tr("builder-posting-target")} />
        <CommandList>
          <CommandEmpty>{tr("record-filter-no-matches")}</CommandEmpty>
          {options.map((option) => <CommandItem key={option.key} value={option.key} keywords={[option.label]}
            onSelect={() => { onPick(option.key); setOpen(false); }}>{option.label}</CommandItem>)}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}

/** Name of the first staged column that pushes to a ledger but has none chosen. */
export function pushWithoutLedger(columns: Array<{ name: string; pushes?: boolean; ledger_postings?: LedgerPostingDefinition[] }>) {
  return columns.find((column) => column.pushes && !column.ledger_postings?.length)?.name ?? "";
}

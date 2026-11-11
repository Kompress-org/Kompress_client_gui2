import { useEffect } from "react";
import { translate as tr } from "@/i18n";
import type { LedgerPostingDefinition } from "@/api/tauri";
import type { LedgerTarget, LedgerTargetTable, ProjectionLink } from "@/lib/linkProjections";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Column types whose value can post into a ledger. */
export const POSTABLE_TYPES = new Set(["int", "bigint", "numeric", "money", "boolean", "text"]);

const INTEGER_TYPES = new Set(["int", "bigint"]);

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

/** Boolean ledger operator: 0 none, 1 any posting true, 2 all postings true. */
export type BooleanLedger = 0 | 1 | 2;

/** A column's ledger role, as one choice: none, it is a ledger that linked
 * tables post into (quantity, or boolean any/all), or it posts into one or
 * more ledgers of linked tables. */
export function LedgerPostingFields({ value, onChange, keeps, onKeepsChange, canKeep, booleanLedger, onBooleanLedgerChange, canKeepBoolean, canPost, sourceType, currency, links, targetTables, dates }: {
  value: LedgerPostingDefinition[];
  onChange: (value: LedgerPostingDefinition[]) => void;
  keeps: boolean;
  onKeepsChange: (keeps: boolean) => void;
  canKeep: boolean;
  booleanLedger: BooleanLedger;
  onBooleanLedgerChange: (value: BooleanLedger) => void;
  canKeepBoolean: boolean;
  canPost: boolean;
  sourceType: string;
  currency: string;
  links: ProjectionLink[];
  targetTables: LedgerTargetTable[];
  dates: string[];
}) {
  const needsDate = sourceType === "text";
  const options = canPost ? links.flatMap((link) => (targetTables.find((table) => table.name === link.target)?.columns ?? [])
    .filter((column) => fits(sourceType, currency, column))
    .map((column) => ({ key: keyOf(link.name, column.name), link: link.name, target: column.name }))) : [];
  const postingKey = (posting: LedgerPostingDefinition) => keyOf(posting.link_column, posting.target_column);
  const offered = (posting: LedgerPostingDefinition) => options.some((option) => option.key === postingKey(posting))
    && (needsDate ? dates.includes(posting.date_column) : !posting.date_column);
  const postings = keeps || booleanLedger ? [] : value.filter(offered);

  // Drop choices the form no longer offers (type, currency, link or date changed).
  useEffect(() => { if (postings.length !== value.length) onChange(postings); }, [postings, value, onChange]);
  useEffect(() => { if (keeps && !canKeep) onKeepsChange(false); }, [keeps, canKeep, onKeepsChange]);
  useEffect(() => { if (booleanLedger && !canKeepBoolean) onBooleanLedgerChange(0); }, [booleanLedger, canKeepBoolean, onBooleanLedgerChange]);

  if (!canKeep && !canKeepBoolean && options.length === 0) return null;
  const date = needsDate ? dates[0] ?? "" : "";
  const posting = (key: string, date_column = date): LedgerPostingDefinition | null => {
    const option = options.find((candidate) => candidate.key === key);
    return option ? { link_column: option.link, target_column: option.target, date_column } : null;
  };
  const unused = options.filter((option) => !postings.some((existing) => postingKey(existing) === option.key));
  const replace = (index: number, next: LedgerPostingDefinition | null) => {
    if (next) onChange(postings.map((existing, position) => position === index ? next : existing));
  };
  const role = keeps ? "keep" : booleanLedger === 1 ? "any" : booleanLedger === 2 ? "all" : postings.length ? "post" : "none";
  const pick = (next: string) => {
    onKeepsChange(next === "keep");
    onBooleanLedgerChange(next === "any" ? 1 : next === "all" ? 2 : 0);
    const first = next === "post" ? posting(options[0].key) : null;
    onChange(first ? [first] : []);
  };
  const postBlocked = needsDate && dates.length === 0;
  return <div className="space-y-2">
    <Label>{tr("builder-ledger")}</Label>
    <Select value={role} onValueChange={pick}>
      <SelectTrigger><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">{tr("builder-ledger-none")}</SelectItem>
        {canKeep && <SelectItem value="keep">{tr("builder-ledger-keep")}</SelectItem>}
        {canKeepBoolean && <SelectItem value="any">{tr("builder-ledger-keep-any")}</SelectItem>}
        {canKeepBoolean && <SelectItem value="all">{tr("builder-ledger-keep-all")}</SelectItem>}
        {options.length > 0 && <SelectItem value="post" disabled={postBlocked}>{tr("builder-ledger-post")}</SelectItem>}
      </SelectContent>
    </Select>
    {role === "keep" && <p className="text-sm text-muted-foreground">{tr("builder-ledger-keep-hint")}</p>}
    {(role === "any" || role === "all") && <p className="text-sm text-muted-foreground">{tr("builder-ledger-keep-boolean-hint")}</p>}
    {role === "post" && <p className="text-sm text-muted-foreground">{tr("builder-ledger-post-hint")}</p>}
    {role === "none" && options.length > 0 && postBlocked && <p className="text-sm text-muted-foreground">{tr("builder-posting-no-dates")}</p>}
    {postings.map((current, index) => <div key={postingKey(current)} className="space-y-2 rounded border p-2">
      <Label>{tr("builder-posting-target")}</Label>
      <div className="flex items-center gap-2">
        <Select value={postingKey(current)} onValueChange={(key) => replace(index, posting(key, current.date_column))}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{options.filter((option) => option.key === postingKey(current) || unused.includes(option))
            .map((option) => <SelectItem key={option.key} value={option.key}>{option.link} → {option.target}</SelectItem>)}</SelectContent>
        </Select>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange(postings.filter((_, position) => position !== index))}>{tr("common-remove")}</Button>
      </div>
      {needsDate && <>
        <Label>{tr("builder-posting-date")}</Label>
        <Select value={current.date_column} onValueChange={(date_column) => replace(index, { ...current, date_column })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
        </Select>
      </>}
    </div>)}
    {role === "post" && unused.length > 0 && <Button type="button" size="sm" variant="outline"
      onClick={() => { const next = posting(unused[0].key); if (next) onChange([...postings, next]); }}>{tr("builder-posting-add")}</Button>}
  </div>;
}

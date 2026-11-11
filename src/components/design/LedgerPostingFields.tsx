import { useEffect } from "react";
import { translate as tr } from "@/i18n";
import type { LedgerPostingDefinition } from "@/api/tauri";
import type { LedgerTarget, LedgerTargetTable, ProjectionLink } from "@/lib/linkProjections";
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
 * tables post into (quantity, or boolean any/all), or it posts into a ledger
 * of a linked table. */
export function LedgerPostingFields({ value, onChange, keeps, onKeepsChange, canKeep, booleanLedger, onBooleanLedgerChange, canKeepBoolean, canPost, sourceType, currency, links, targetTables, dates }: {
  value: LedgerPostingDefinition | null;
  onChange: (value: LedgerPostingDefinition | null) => void;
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
  const valid = !keeps && !booleanLedger && !!value && options.some((option) => option.key === keyOf(value.link_column, value.target_column))
    && (needsDate ? dates.includes(value.date_column) : !value.date_column);

  // Drop a choice the form no longer offers (type, currency, link or date changed).
  useEffect(() => { if (value && !valid) onChange(null); }, [value, valid, onChange]);
  useEffect(() => { if (keeps && !canKeep) onKeepsChange(false); }, [keeps, canKeep, onKeepsChange]);
  useEffect(() => { if (booleanLedger && !canKeepBoolean) onBooleanLedgerChange(0); }, [booleanLedger, canKeepBoolean, onBooleanLedgerChange]);

  if (!canKeep && !canKeepBoolean && options.length === 0) return null;
  const choose = (key: string) => {
    const option = options.find((candidate) => candidate.key === key);
    if (option) onChange({ link_column: option.link, target_column: option.target, date_column: value?.date_column || (needsDate ? dates[0] ?? "" : "") });
  };
  const role = keeps ? "keep" : booleanLedger === 1 ? "any" : booleanLedger === 2 ? "all" : valid ? "post" : "none";
  const pick = (next: string) => {
    onKeepsChange(next === "keep");
    onBooleanLedgerChange(next === "any" ? 1 : next === "all" ? 2 : 0);
    if (next === "post") choose(options[0].key); else onChange(null);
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
    {role === "post" && value && <>
      <div className="space-y-2"><Label>{tr("builder-posting-target")}</Label>
        <Select value={keyOf(value.link_column, value.target_column)} onValueChange={choose}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{options.map((option) => <SelectItem key={option.key} value={option.key}>{option.link} → {option.target}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {needsDate && <div className="space-y-2"><Label>{tr("builder-posting-date")}</Label>
        <Select value={value.date_column} onValueChange={(date_column) => onChange({ ...value, date_column })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
        </Select>
      </div>}
    </>}
  </div>;
}

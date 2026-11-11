import { translate as tr } from "@/i18n";
import type { LedgerPostingDefinition } from "@/api/tauri";
import type { ProjectionLink, ProjectionSourceTable } from "@/lib/linkProjections";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Column types whose value can post into a ledger. */
export const POSTABLE_TYPES = new Set(["int", "bigint", "numeric", "money", "boolean", "text"]);

/** Where a column posts its value: through one of the table's links into a
 * ledger column of the linked table. Text posts also name their date column. */
export function LedgerPostingFields({ value, onChange, links, targetTables, dates, needsDate }: {
  value: LedgerPostingDefinition | null;
  onChange: (value: LedgerPostingDefinition | null) => void;
  links: ProjectionLink[];
  targetTables: ProjectionSourceTable[];
  dates: string[];
  needsDate: boolean;
}) {
  const targetsOf = (link: string) => {
    const target = links.find((candidate) => candidate.name === link)?.target;
    return targetTables.find((table) => table.name === target)?.columns ?? [];
  };
  const choose = (link_column: string) => onChange({ link_column, target_column: targetsOf(link_column)[0]?.name ?? "", date_column: needsDate ? dates[0] ?? "" : "" });
  return <>
    <Label className="flex items-center gap-3 text-sm">
      <Checkbox checked={!!value} disabled={links.length === 0} onCheckedChange={(checked) => checked ? choose(links[0]?.name ?? "") : onChange(null)} />
      {tr("builder-posting")}
    </Label>
    {links.length === 0 && <p className="text-sm text-muted-foreground">{tr("builder-posting-no-links")}</p>}
    {value && <>
      <div className="space-y-2"><Label>{tr("builder-posting-link")}</Label>
        <Select value={value.link_column} onValueChange={choose}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{links.map((link) => <SelectItem key={link.name} value={link.name}>{link.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2"><Label>{tr("builder-posting-target")}</Label>
        <Select value={value.target_column} onValueChange={(target_column) => onChange({ ...value, target_column })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{targetsOf(value.link_column).map((column) => <SelectItem key={column.name} value={column.name}>{column.name}</SelectItem>)}</SelectContent>
        </Select>
        {targetsOf(value.link_column).length === 0 && <p className="text-sm text-muted-foreground">{tr("builder-posting-no-targets")}</p>}
      </div>
      {needsDate && <div className="space-y-2"><Label>{tr("builder-posting-date")}</Label>
        <Select value={value.date_column} onValueChange={(date_column) => onChange({ ...value, date_column })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map((date) => <SelectItem key={date} value={date}>{date}</SelectItem>)}</SelectContent>
        </Select>
        {dates.length === 0 && <p className="text-sm text-muted-foreground">{tr("builder-posting-no-dates")}</p>}
      </div>}
    </>}
  </>;
}

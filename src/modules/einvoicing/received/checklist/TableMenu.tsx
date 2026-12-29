import type { ReactNode } from "react";
import { ChevronDown, Ellipsis } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import type { LinkTarget } from "./model";
import { targetNames } from "./state";

export type Choice = { label: string; targets: LinkTarget[]; choose: (target: LinkTarget) => void };

function Tables({ targets, choose, year }: Omit<Choice, "label"> & { year: string }) {
  return targetNames(targets, year).map((table, index) => <DropdownMenuItem key={table} onSelect={() => choose(targets[index])}>
    <bdi>{table}</bdi></DropdownMenuItem>);
}

/** One button. It asks for the table only when several can take the item, in the order of the tables, and suggests none. */
export function TableButton({ label, targets, choose, year }: Choice & { year: string }) {
  if (!targets.length) return null;
  if (targets.length === 1) return <Button type="button" size="sm" variant="outline" onClick={() => choose(targets[0])}>{label}</Button>;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline">{label}<ChevronDown aria-hidden /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="max-w-[calc(100vw-2rem)]">
      <DropdownMenuLabel>{tr("checklist-which-table")}</DropdownMenuLabel>
      <Tables targets={targets} choose={choose} year={year} />
    </DropdownMenuContent>
  </DropdownMenu>;
}

/** The same for an item that is linked already and still gets another record, such as the second half of a delivery. */
export function MoreMenu({ about, choices, year }: { about: string; choices: Choice[]; year: string }): ReactNode {
  const offered = choices.filter(({ targets }) => targets.length);
  if (!offered.length) return null;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" size="icon-sm" variant="ghost" aria-label={tr("checklist-more", { item: about })} title={tr("checklist-more", { item: about })}><Ellipsis /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="max-w-[calc(100vw-2rem)]">
      {offered.map(({ label, targets, choose }, index) => <div key={label}>
        {index > 0 && <DropdownMenuSeparator />}
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <Tables targets={targets} choose={choose} year={year} />
      </div>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}

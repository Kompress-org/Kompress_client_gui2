import { translate as tr } from "@/i18n";
import { cellText } from "@/modules/connect_tables/review/values";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import type { SourceChange, SourceRecord } from "../api";

export const recordName = (record: SourceRecord | null) => record ? [record.table, record.display].filter(Boolean).join(" ") : "";

/** What the invoice says next to what it should say. */
export function SourceChanges({ changes }: { changes: SourceChange[] }) {
  return <div className="max-h-[40vh] overflow-y-auto">
    <Table>
      <TableHeader><TableRow>
        <TableHead />
        <TableHead>{tr("outdated-invoice")}</TableHead>
        <TableHead>{tr("outdated-correct")}</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {changes.map((change, index) => <TableRow key={index}>
          <TableCell className="whitespace-normal break-words"><bdi>{change.what}</bdi></TableCell>
          <TableCell className="whitespace-normal break-words"><bdi>
            {change.before ? cellText(change.before, change.before_display) : tr("outdated-missing")}
          </bdi></TableCell>
          <TableCell className="whitespace-normal break-words font-semibold"><bdi>
            {change.after ? cellText(change.after, change.after_display) : tr("outdated-removed")}
          </bdi></TableCell>
        </TableRow>)}
      </TableBody>
    </Table>
  </div>;
}

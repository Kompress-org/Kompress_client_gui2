import { useTranslation } from "@/i18n";
import type { AccountingPeriod, OpeningBalanceResponse, PeriodBalance } from "@/lib/accounting";
import { OPENING_FINAL, PERIOD_OPEN } from "@/lib/accounting";
import { periodLabel, type AccountingTable } from "@/lib/accountingWorkspace";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type TransferReview = {
  table: AccountingTable;
  rows: { id: string; data: Record<string, unknown> }[];
  count: number;
  canRead: boolean;
  error: string;
};

function display(value: unknown): string {
  if (value == null || value === "") return "—";
  if (Array.isArray(value)) return value.join("/");
  if (typeof value === "string" && value.startsWith("[")) {
    try { const parsed = JSON.parse(value); if (Array.isArray(parsed)) return parsed.join("/"); } catch {}
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function OpeningBalanceReview({ period, previous, opening, balances, transfers, canOpenAssignments, onAssignments, onTransfer, onSetup }: {
  period: AccountingPeriod;
  previous?: AccountingPeriod;
  opening?: OpeningBalanceResponse;
  balances: PeriodBalance[];
  transfers: TransferReview[];
  canOpenAssignments: boolean;
  onAssignments: (source?: string) => void;
  onTransfer: (table: AccountingTable, id?: string) => void;
  onSetup?: () => void;
}) {
  const { t } = useTranslation();
  const hasPrevious = !!period.previous_period_id && period.previous_period_id !== "0";
  const generated = transfers.some((transfer) => transfer.count > 0);
  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold">{t("accounting-opening-balances")}</h2><p className="text-sm text-muted-foreground">{t("accounting-opening-review-help")}</p></div>
    {hasPrevious ? <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-3 text-sm"><span>{previous ? periodLabel(previous) : t("accounting-source-unavailable")}</span><span aria-hidden="true">→</span><span>{periodLabel(period)}</span></div>
      : <Alert><AlertDescription>{t("accounting-root-no-opening")}</AlertDescription></Alert>}
    {previous?.status === PERIOD_OPEN && <Alert><AlertDescription>{t(generated ? "accounting-opening-source-reopened" : "accounting-opening-provisional-help")}</AlertDescription></Alert>}
    {balances.length > 0 && <div className="overflow-x-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead><TableHead className="text-right">{t("accounting-opening")}</TableHead></TableRow></TableHeader><TableBody>
      {balances.map((row) => <TableRow key={`${row.account}:${row.currency}`}><TableCell>{row.account}</TableCell><TableCell className="text-right tabular-nums">{row.opening_balance} {row.currency}</TableCell></TableRow>)}
    </TableBody></Table></div>}
    <>
      {transfers.length === 0 && <Alert><AlertDescription className="space-y-2"><p>{t("accounting-transfer-setup-help")}</p>{onSetup && <Button variant="outline" onClick={onSetup}>{t("accounting-create-transfer-table")}</Button>}</AlertDescription></Alert>}
      {transfers.map((transfer) => {
        const columns = [...new Set(transfer.rows.flatMap((row) => Object.keys(row.data)))].filter((name) => !["id", "deleted", "row_revision", "created_at", transfer.table.sourcePeriodColumn, transfer.table.targetPeriodColumn].includes(name));
        return <section key={transfer.table.name} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{transfer.table.name}</h3><Button variant="outline" disabled={!transfer.canRead} onClick={() => onTransfer(transfer.table)}>{t(transfer.count > 0 ? "accounting-edit-transfers-records" : (hasPrevious ? "accounting-prepare-records" : "accounting-add-opening-record"))}</Button></div>
          {transfer.error ? <Alert variant="destructive"><AlertDescription>{transfer.error}</AlertDescription></Alert>
            : transfer.count === 0 ? <p className="text-sm text-muted-foreground">{t("accounting-transfer-not-prepared")}</p>
              : <><div className="overflow-x-auto"><Table><TableHeader><TableRow>{columns.map((column) => <TableHead key={column} className="whitespace-nowrap">{column}</TableHead>)}<TableHead>{t("accounting-source-record")}</TableHead></TableRow></TableHeader><TableBody>
                {transfer.rows.map((row) => <TableRow key={row.id}>{columns.map((column) => <TableCell key={column} className="whitespace-nowrap">{display(row.data[column])}</TableCell>)}<TableCell><Button variant="link" onClick={() => onTransfer(transfer.table, row.id)}>{t("accounting-edit-records")}</Button></TableCell></TableRow>)}
              </TableBody></Table></div>{transfer.count > transfer.rows.length && <p className="text-sm text-muted-foreground">{t("accounting-preview-limit", { shown: transfer.rows.length, total: transfer.count })}</p>}</>}
        </section>;
      })}
      {hasPrevious && opening && !generated && <>
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{t("accounting-mappings")}</h3>{canOpenAssignments && <Button variant="outline" onClick={() => onAssignments()}>{t("accounting-edit-assignments-records")}</Button>}</div>
          {opening.mappings.length > 0 ? <div className="overflow-x-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>{t("accounting-source-account")}</TableHead><TableHead>{t("accounting-target-account")}</TableHead><TableHead className="text-right">{t("accounting-opening")}</TableHead><TableHead>{t("accounting-state")}</TableHead></TableRow></TableHeader><TableBody>
            {opening.mappings.map((mapping) => <TableRow key={mapping.target_account}><TableCell>{mapping.source_profile_name} / {mapping.source_account}</TableCell><TableCell>{mapping.target_account}</TableCell><TableCell className="text-right tabular-nums">{mapping.opening_balance} {mapping.currency}</TableCell><TableCell><Badge variant="outline">{t(mapping.status === OPENING_FINAL ? "accounting-final" : "accounting-provisional")}</Badge></TableCell></TableRow>)}
          </TableBody></Table></div> : <p className="text-sm text-muted-foreground">{t("accounting-no-explicit-assignments")}</p>}
        </section>
        {(opening.unmapped_source_balances.length > 0 || opening.unmapped_source_denomination_balances.length > 0) && <section className="space-y-3">
          <h3 className="font-semibold">{t("accounting-unassigned-balances")}</h3>
          <div className="overflow-x-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>{t("accounting-source-account")}</TableHead><TableHead className="text-right">{t("accounting-amount")}</TableHead><TableHead>{t("common-actions")}</TableHead></TableRow></TableHeader><TableBody>
            {opening.unmapped_source_balances.map((row) => <TableRow key={`${row.source_account}:${row.currency}`}><TableCell>{row.source_account}</TableCell><TableCell className="text-right tabular-nums">{row.unmapped_balance} {row.currency}</TableCell><TableCell>{canOpenAssignments && <Button variant="link" onClick={() => onAssignments(row.source_account)}>{t("accounting-resolve-records")}</Button>}</TableCell></TableRow>)}
            {opening.unmapped_source_denomination_balances.map((row) => <TableRow key={`${row.source_account}:${row.denomination_currency}`}><TableCell>{row.source_account}</TableCell><TableCell className="text-right tabular-nums">{row.unmapped_quantity} {row.denomination_currency}</TableCell><TableCell>{canOpenAssignments && <Button variant="link" onClick={() => onAssignments(row.source_account)}>{t("accounting-resolve-records")}</Button>}</TableCell></TableRow>)}
          </TableBody></Table></div>
        </section>}
      </>}
      {hasPrevious && !canOpenAssignments && <p className="text-sm text-muted-foreground">{t("accounting-catalog-unavailable")}</p>}
    </>
  </div>;
}

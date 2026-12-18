import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import type { ReactNode } from "react";
import { translate as tr } from "@/i18n";
import type { JournalSide } from "@/modules/accounting/lib/journalPreview";
import { uiTable } from "@/shared/utils/uiTable";

export type LedgerLine = {
  key: string;
  account: string;
  side: JournalSide;
  amount: string;
  description?: string;
  // Shown under the amount when the line was converted from another currency.
  original?: { amount: string; currency: string };
  extra?: ReactNode;
};

const columns = "grid grid-cols-[minmax(0,1fr)_minmax(6.5rem,auto)_minmax(6.5rem,auto)] gap-3";

export function LedgerLineTable({ lines, emptyLabel }: { lines: LedgerLine[]; emptyLabel: string }) {
  return (
    <div data-slot="ledger-lines" className="border-y">
      <div className={`${columns} border-b bg-muted px-2 py-1.5 font-medium text-muted-foreground`}>
        <span>{tr("record-ledger-account")}</span>
        <span className="text-right">{tr("gui-debit")}</span>
        <span className="text-right">{tr("gui-credit")}</span>
      </div>
      <div data-slot="ledger-rows" className="divide-y">
        {lines.map((line) => {
          const amount = (
            <div className={`whitespace-nowrap ${uiTable.numericCell}`}>
              <div className="font-medium">{line.amount}</div>
              {line.original && (
                <div className="text-xs text-muted-foreground">
                  {line.original.amount || "—"}
                  {" "}
                  {line.original.currency}
                </div>
              )}
            </div>
          );
          return (
            <div key={line.key} className={`${columns} items-center px-2 py-1.5`}>
              <div className="min-w-0">
                <div className="truncate font-medium">
                  {line.account ? <AccountNumber value={line.account} /> : tr("msg-no-account")}
                </div>
                {line.description && (
                  <div className="truncate text-xs text-muted-foreground" title={line.description}>
                    {line.description}
                  </div>
                )}
                {line.extra}
              </div>
              <div>{line.side === "debit" ? amount : null}</div>
              <div>{line.side === "debit" ? null : amount}</div>
            </div>
          );
        })}
        {lines.length === 0 && (
          <div className="py-8 text-center text-muted-foreground">
            {emptyLabel}
          </div>
        )}
      </div>
    </div>
  );
}

export function LedgerTotals({ totalDebit, totalCredit, balance }: { totalDebit: string; totalCredit: string; balance?: string }) {
  return (
    <div data-slot="ledger-totals" className="border-t bg-muted px-6 py-2.5 text-xs tabular-nums max-sm:px-3">
      <div className={`${columns} items-center`}>
        <div className="font-semibold">{tr("record-ledger-total")}</div>
        <div className="whitespace-nowrap text-right font-semibold">
          {totalDebit}
        </div>
        <div className="whitespace-nowrap text-right font-semibold">
          {totalCredit}
        </div>
      </div>
      {balance !== undefined && (
        <div className="mt-2 flex items-center justify-between border-t pt-2">
          <span className="text-muted-foreground">{tr("gui-balance-cd")}</span>
          <span className="font-semibold">{balance}</span>
        </div>
      )}
    </div>
  );
}

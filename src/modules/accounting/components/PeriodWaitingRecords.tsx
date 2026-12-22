import { useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "@/i18n";
import type { WaitingRecord } from "../lib/singleEntryAccounting";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";

export function PeriodWaitingRecords({ profile, records }: { profile: string; records: WaitingRecord[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [unavailable, setUnavailable] = useState(false);
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  if (!records.length) return null;
  async function inspect(row: WaitingRecord) {
    if (!await confirmDiscardUnsavedChanges()) return;
    if (useWorkspace.getState().openExactRecord(profile, row.table_name, row.record_id)) navigate("/record?view=form");
    else setUnavailable(true);
  }
  return <section className="space-y-1 text-sm" aria-live="polite">
    <h3 className="font-medium text-destructive-text">{t("fx-wait-title")}</h3>
    {unavailable && <p role="alert">{t("msg-cannot-open-the-selected-record")}</p>}
    <ul className="max-h-56 divide-y overflow-auto">
      {records.map((row, index) => <li key={index} className="flex flex-wrap items-baseline gap-x-2 py-1">
        {row.table_name && row.record_id !== "0" && <Button variant="link" type="button" className="h-auto p-0" onClick={() => void inspect(row)}>
          {row.table_name} #{row.record_id}
        </Button>}
        {row.column_name && <strong>{row.column_name}</strong>}
        {row.basis_date && <span>{formatTemporal(row.basis_date)}</span>}
        <span>{row.reason}</span>
      </li>)}
    </ul>
  </section>;
}

import { useEffect, useState } from "react";
import { reportingApi } from "@/reporting/api";
import { useTranslation, translateError } from "@/i18n";
import type { DatasetDefinition } from "@/reporting/lib/contracts";
import { ChoiceField, ChoiceOption, ToggleField } from "./EditorFields";
import { Hint } from "@/shared/ui/hint";

type DateTable = { name: string; columns: { name: string; field_type: string }[] };

export function ViewPeriodSettings({ profile, dataset, onChange }: { profile: string; dataset: DatasetDefinition; onChange: (change: Pick<DatasetDefinition, "view_date">) => void }) {
  const { t } = useTranslation();
  const [catalog, setCatalog] = useState<DateTable[]>([]);
  const [catalogError, setCatalogError] = useState("");
  useEffect(() => {
    let current = true;
    void reportingApi.getAnalyticsCatalog(profile).then((result) => { if (current) { setCatalog(result.tables); setCatalogError(""); } })
      .catch((error) => { if (current) setCatalogError(translateError(error)); });
    return () => { current = false; };
  }, [profile]);
  const dateTables = catalog.filter((table) => table.columns.some((column) => column.field_type.toLowerCase() === "date"));
  const dateTable = dateTables.find((table) => table.name === dataset.view_date?.table_name);
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center gap-1.5">
        <ToggleField label={t("reports-allow-view-period")} value={!!dataset.view_date} onChange={(enabled) => onChange({ view_date: enabled ? { table_name: "", column_name: "" } : null })} />
        <Hint id="reports-view-period-setup-help" />
      </div>
      {dataset.view_date && <>
        <ChoiceField label={t("reports-source-table")} value={dataset.view_date.table_name} onChange={([table_name]) => onChange({ view_date: { table_name, column_name: "" } })}>
          <ChoiceOption value="">{t("reports-choose-source")}</ChoiceOption>
          {dataset.view_date.table_name && !dateTable && <ChoiceOption value={dataset.view_date.table_name} disabled>{dataset.view_date.table_name}</ChoiceOption>}
          {dateTables.map((table) => <ChoiceOption key={table.name} value={table.name}>{table.name}</ChoiceOption>)}
        </ChoiceField>
        <ChoiceField label={t("reports-view-period-date-field")} value={dataset.view_date.column_name} onChange={([column_name]) => onChange({ view_date: { ...dataset.view_date!, column_name } })}>
          <ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>
          {dataset.view_date.column_name && !dateTable?.columns.some((column) => column.name === dataset.view_date?.column_name && column.field_type.toLowerCase() === "date") && <ChoiceOption value={dataset.view_date.column_name} disabled>{dataset.view_date.column_name}</ChoiceOption>}
          {dateTable?.columns.filter((column) => column.field_type.toLowerCase() === "date").map((column) => <ChoiceOption key={column.name} value={column.name}>{column.name}</ChoiceOption>)}
        </ChoiceField>
        {catalogError && <p role="alert" className="text-sm text-destructive-text">{catalogError}</p>}
      </>}
    </section>
  );
}

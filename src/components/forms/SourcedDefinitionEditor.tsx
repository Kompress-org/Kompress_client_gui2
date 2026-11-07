import { useState } from "react";
import { translate as tr } from "@/i18n";
import { Button } from "@/components/ui/button";
import type { SourcedValueDefinition } from "@/api/tauri";
import type { ProjectionSourceTable } from "@/lib/linkProjections";
import { matchingSourceColumns } from "@/lib/sourcedDefinition";

export function SourcedDefinitionEditor({ value, fieldType, currency, tables, disabled, readOnly, onChange }: {
  value?: SourcedValueDefinition | null; fieldType: string; currency: string; tables: ProjectionSourceTable[];
  disabled?: boolean; readOnly?: boolean; onChange: (value: SourcedValueDefinition | null) => void;
}) {
  const [table, setTable] = useState("");
  const [column, setColumn] = useState("");
  const sources = value?.sources ?? [];
  const available = tables.filter((candidate) => matchingSourceColumns(candidate, fieldType, currency).length
    && !sources.some(({ source }) => "Table" in source && source.Table.table === candidate.name));
  const columns = available.find((candidate) => candidate.name === table);
  return <fieldset disabled={disabled} className="w-full space-y-2 rounded border p-2">
    <legend className="px-1 text-sm">{tr("sourced-definition")}</legend>
    {sources.map(({ source }, index) => <div key={index} className="flex items-center gap-2 text-sm">
      <span>{"Table" in source ? `${source.Table.table} → ${source.Table.column}` : tr("sourced-manual")}</span>
      {!readOnly && <Button size="sm" variant="ghost" onClick={() => {
        const next = sources.filter((_, position) => position !== index);
        onChange(next.length ? { sources: next } : null);
      }}>{tr("common-remove")}</Button>}
    </div>)}
    {!readOnly && <div className="flex flex-wrap gap-2">
      <select aria-label={tr("sourced-table")} value={table} onChange={(event) => { setTable(event.target.value); setColumn(""); }} className="max-w-full rounded border bg-background p-1 text-sm">
        <option value="">{tr("sourced-table")}</option>
        {available.map((candidate) => <option key={candidate.name} value={candidate.name}>{candidate.name}</option>)}
      </select>
      <select aria-label={tr("sourced-column")} value={column} onChange={(event) => setColumn(event.target.value)} className="max-w-full rounded border bg-background p-1 text-sm">
        <option value="">{tr("sourced-column")}</option>
        {columns && matchingSourceColumns(columns, fieldType, currency).map((candidate) => <option key={candidate.name} value={candidate.name}>{candidate.name}</option>)}
      </select>
      <Button size="sm" variant="outline" disabled={!columns || !matchingSourceColumns(columns, fieldType, currency).some((candidate) => candidate.name === column)} onClick={() => {
        onChange({ sources: [...sources, { source: { Table: { table, column } } }] }); setTable(""); setColumn("");
      }}>{tr("sourced-add-table")}</Button>
      <Button size="sm" variant="outline" disabled={sources.some(({ source }) => "Manual" in source)}
        onClick={() => onChange({ sources: [...sources, { source: { Manual: {} } }] })}>{tr("sourced-add-manual")}</Button>
    </div>}
  </fieldset>;
}

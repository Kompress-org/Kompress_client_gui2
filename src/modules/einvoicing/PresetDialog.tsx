import { useEffect, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { ManagedTableKind } from "@/shared/utils/protocolEnums";
import { tablesApi } from "@/tables/api";
import { workspaceApi } from "@/workspace/api";
import type { Preset } from "./api";
import { LineRole, buyerChoices, buyerFields, categoryName, emptyLine, lineChoices, lineFields, missingFields, parentLinks, presetRenderer, selectedRows, suggestRows,
  type PresetRows, type PresetTable } from "./presets";

function Picker({ label, value, options, onChange, empty }: {
  label: string; value: string; options: { name: string; value?: string }[]; onChange: (value: string) => void; empty?: string;
}) {
  return <label className="grid min-w-0 gap-1 text-sm">{label}{empty ? "" : " *"}
    <Select value={`:${value}`} onValueChange={v => onChange(v.slice(1))}>
      <SelectTrigger className="w-full min-w-0"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value=":">{empty ?? tr("gui-choose")}</SelectItem>
        {options.map(({ name, value = name }) => <SelectItem key={value} value={`:${value}`}>{name}</SelectItem>)}
      </SelectContent>
    </Select>
  </label>;
}

export function PresetDialog({ profile, preset, busy, error, conflict, apply }: {
  profile: string; preset: Preset; busy: boolean; error: string; conflict?: string;
  apply: (rows: () => Promise<PresetRows | undefined>, close: () => void) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [existing, setExisting] = useState(false);
  const [tables, setTables] = useState<PresetTable[]>();
  const [loadError, setLoadError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [rows, setRows] = useState<PresetRows>();
  useEffect(() => {
    if (!open || !existing) return;
    let current = true;
    setTables(undefined); setLoadError(""); setRows(undefined);
    void workspaceApi.getProfileDetails(profile).then(({ tables }: { tables: PresetTable[] }) => {
      if (!current) return;
      const local = tables.filter(t => !t.global && t.table_kind === ManagedTableKind.Dynamic).map(t => ({
        ...t, columns: t.columns.filter(c => !t.column_behaviors?.[c.name]?.system),
      }));
      setTables(local);
      const candidates = local.filter(t => parentLinks(t, local).length);
      if (candidates.length === 1) setRows(suggestRows(candidates[0], local));
    }).catch(cause => { if (current) setLoadError(translateError(cause)); });
    return () => { current = false; };
  }, [open, existing, profile]);

  const table = tables?.find(t => t.name === rows?.lines_table);
  const target = table?.columns.find(c => c.name === rows?.parent_link)?.link_target;
  const parent = tables?.find(t => t.name.toLowerCase() === target?.toLowerCase());
  const buyers = parent && tables ? buyerChoices(parent, tables).map((choice, index) => ({ ...choice, value: String(index) })) : [];
  const choices = tables && tables.filter(t => parentLinks(t, tables).length);
  const missing = existing && choices?.length ? missingFields(rows) : [];
  const selected = existing && rows ? selectedRows(rows) : undefined;
  // Every invoice line needs a place for its VAT category. Remember the new
  // column, so that applying again after an error does not create it twice.
  async function withCategory() {
    if (!selected || !rows || !table || selected.lines.some(c => c.role === LineRole.Category)) return selected;
    const column = categoryName(table.columns, tr("einvoicing-preset-category"));
    await tablesApi.addTableColumns({ profile_name: profile, table_name: rows.lines_table,
      columns: [{ name: column, field_type: "text" }], nonnegative_ledger_columns: [], indexes: [], generated_aliases: [] });
    const lines = rows.lines.map(c => c.role === LineRole.Category ? { ...c, column } : c);
    setTables(tables?.map(t => t.name === rows.lines_table ? { ...t, columns: [...t.columns, { name: column, field_type: "text" }] } : t));
    setRows({ ...rows, lines });
    return selectedRows({ ...rows, lines });
  }
  if (conflict) return <div className="grid gap-1">
    <Button size="sm" disabled>{tr("einvoicing-preset-apply")}</Button>
    <p className="text-sm text-muted-foreground">{tr("einvoicing-preset-renderer", { renderer: conflict })}</p>
  </div>;
  return <Dialog open={open} onOpenChange={next => {
    if (busy) return;
    setOpen(next); setExisting(false); setAttempted(false);
  }}>
    <DialogTrigger asChild><Button size="sm" disabled={busy}>{tr("einvoicing-preset-apply")}</Button></DialogTrigger>
    <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{tr("einvoicing-presets")} · {presetRenderer(preset.name) === "typst" ? "Typst (PDF)" : "Text (TXT)"}</DialogTitle>
        <DialogDescription>{tr("einvoicing-preset-sk")}</DialogDescription>
      </DialogHeader>
      <fieldset disabled={busy} className="grid gap-3">
        <label className="grid gap-1 text-sm">{tr("einvoicing-preset-rows")}
          <Select value={existing ? "existing" : "own"} onValueChange={v => setExisting(v === "existing")}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="own">{tr("einvoicing-preset-own")}</SelectItem>
              <SelectItem value="existing">{tr("einvoicing-preset-existing")}</SelectItem>
            </SelectContent>
          </Select>
        </label>
        {existing && <>
          {loadError ? <ErrorAlert>{loadError}</ErrorAlert> : !choices ? <LoadingStatus label={tr("msg-loading")} />
            : !choices.length ? <p>{tr("einvoicing-preset-no-links")}</p> : tables && <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Picker label={tr("einvoicing-preset-table")} value={rows?.lines_table ?? ""} options={choices}
                  onChange={name => {
                    const chosen = choices.find(t => t.name === name);
                    setRows(chosen && suggestRows(chosen, tables));
                  }} />
                {table && rows && <Picker label={tr("einvoicing-preset-link")} value={rows.parent_link} options={parentLinks(table, tables)}
                  onChange={link => setRows({ ...suggestRows(table, tables, link), lines: rows.lines })} />}
              </div>
              {table && rows && <>
                <p className="text-sm text-muted-foreground">{tr("einvoicing-preset-help")}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {lineFields.map(({ role, label }) => {
                    const options = lineChoices(table, role);
                    const money = role === LineRole.UnitPrice || role === LineRole.Amount;
                    return <div key={role} className="grid min-w-0 content-start gap-1">
                      <Picker label={tr(label)} value={rows.lines.find(c => c.role === role)?.column ?? ""} options={options}
                        empty={emptyLine[role] && tr(emptyLine[role])}
                        onChange={column => setRows({ ...rows, lines: rows.lines.map(c => c.role === role ? { role, column } : c) })} />
                      {money && !options.length && <span className="text-sm text-muted-foreground">{tr("einvoicing-preset-money")}</span>}
                    </div>;
                  })}
                </div>
                {parent && <>
                  <h3 className="font-medium">{tr("einvoicing-preset-buyer", { table: parent.name })}</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {buyerFields.map(({ role, label }) => {
                      const current = rows.buyer.find(c => c.role === role);
                      const choice = current && buyers.find(c => c.column === current.column && c.link_column === current.link_column);
                      return <Picker key={role} label={tr(label)} value={choice?.value ?? ""} options={buyers}
                        empty={tr("einvoicing-preset-manual")} onChange={value => {
                          const selected = buyers.find(c => c.value === value);
                          const field = { role, column: selected?.column ?? "", link_column: selected?.link_column ?? "" };
                          setRows({ ...rows, buyer: rows.buyer.map(c => c.role === role ? field : c) });
                        }} />;
                    })}
                  </div>
                </>}
              </>}
            </>}
        </>}
      </fieldset>
      {missing.length > 0 && <p role="status" className="text-sm">{tr("einvoicing-preset-missing", {
        fields: missing.map(key => tr(key)).join(", "),
      })}</p>}
      {attempted && error && <ErrorAlert>{error}</ErrorAlert>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>{tr("common-cancel")}</Button>
        <Button disabled={busy || (existing && !selected)} onClick={() => {
          setAttempted(true);
          void apply(withCategory, () => setOpen(false));
        }}>{tr("einvoicing-preset-apply")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

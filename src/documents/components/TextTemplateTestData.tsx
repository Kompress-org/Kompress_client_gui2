import { useEffect, useId, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { TextTemplateOutline } from "@/documents/api";
import { linkedParentPath } from "@/documents/lib/invoiceHydration";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

type Props = {
  outline: TextTemplateOutline;
  sampleJson: string;
  listRows: Record<string, number>;
  positions: Record<string, number>;
  values: Record<string, string>;
  setListRows: Dispatch<SetStateAction<Record<string, number>>>;
  setPositions: Dispatch<SetStateAction<Record<string, number>>>;
  setValues: Dispatch<SetStateAction<Record<string, string>>>;
  disabled?: boolean;
  actual?: boolean;
};

const pointerKey = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");

export function TextTemplateTestData(props: Props) {
  const id = useId();
  // Keep the text inputs mounted while their edited example is rendering.
  const [example, setExample] = useState<Pick<Props, "outline" | "listRows" | "positions" | "sampleJson">>();
  const { actual, outline, listRows, positions, sampleJson } = props;
  useEffect(() => {
    if (actual) setExample(undefined);
    else if (sampleJson) setExample({ outline, listRows, positions, sampleJson });
  }, [actual, outline, listRows, positions, sampleJson]);
  if (actual) return <p className="text-sm text-muted-foreground">{tr("text-workspace-sample-switch")}</p>;
  const draft = example?.outline === outline && example.positions === positions && example.listRows === listRows
    ? example.sampleJson : "";
  let sample: unknown = {};
  try { if (outline.tags.length) sample = JSON.parse(sampleJson || draft); } catch { /* No sample yet. */ }
  const linkedParents = new Set(props.outline.tags.flatMap((tag) => {
    const parent = linkedParentPath(tag);
    return parent === null ? [] : [parent];
  }));
  const tables = [...new Set(props.outline.tags.flatMap((tag) => tag.link ? [tag.link.table] : []))];
  const fields = (value: unknown, path: string, schema: string, label = ""): Array<{ path: string; label: string; value: string }> => {
    if (linkedParents.has(schema)) return [];
    if (typeof value === "string") return [{ path, label, value }];
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    return Object.entries(value).flatMap(([key, child]) => fields(child, path ? `${path}/${pointerKey(key)}` : pointerKey(key), schema ? `${schema}.${key}` : key, label ? `${label}.${key}` : key));
  };
  const input = (field: { path: string; label: string; value: string }) => (
    <Input id={`${id}-${field.path}`} aria-label={field.label} className="h-8 min-w-0 text-sm" disabled={props.disabled} value={props.values[field.path] ?? field.value} onChange={(event) => props.setValues((current) => ({ ...current, [field.path]: event.target.value }))} />
  );
  const remove = (schema: string, index: number) => {
    props.setListRows((current) => ({ ...current, [schema]: Math.max(0, (current[schema] ?? 2) - 1) }));
    props.setValues((current) => {
      const next: Record<string, string> = {};
      for (const [path, value] of Object.entries(current)) {
        const parts = path.split("/");
        let objectPath = "";
        let removed = false;
        for (let i = 0; i < parts.length; i++) {
          if (/^\d+$/.test(parts[i])) {
            objectPath += "[]";
            if (objectPath === schema) {
              const row = Number(parts[i]);
              if (row === index) { removed = true; break; }
              if (row > index) parts[i] = String(row - 1);
            }
          } else {
            const key = parts[i].replace(/~1/g, "/").replace(/~0/g, "~");
            objectPath += `${objectPath ? "." : ""}${key}`;
          }
        }
        if (!removed) next[parts.join("/")] = value;
      }
      return next;
    });
  };
  const lists = (value: unknown, path = "", schema = ""): ReactNode => {
    if (!value || typeof value !== "object" || linkedParents.has(schema)) return null;
    return Object.entries(value).map(([key, child]) => {
      const childPath = path ? `${path}/${pointerKey(key)}` : pointerKey(key);
      const childSchema = schema ? `${schema}.${key}` : key;
      if (!Array.isArray(child)) return <div key={key}>{lists(child, childPath, childSchema)}</div>;
      const listSchema = `${childSchema}[]`;
      const columns = fields(child[0], `${childPath}/0`, listSchema);
      return (
        <div key={key} className="space-y-2">
          <div className="font-mono">{key}</div>
          <div className="space-y-2 pl-4 max-sm:pl-2">
            {columns.length > 0 && <div className="grid gap-2 pr-10 max-sm:hidden" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>{columns.map((field) => <label key={field.path} htmlFor={`${id}-${field.path}`} className="truncate font-mono text-muted-foreground">{field.label}</label>)}</div>}
            {child.map((row, index) => (
              <div key={index} className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="grid min-w-0 flex-1 gap-2 max-sm:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]!" style={{ gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(0, 1fr))` }}>{fields(row, `${childPath}/${index}`, listSchema).map((field) => <div key={field.path} className="min-w-0"><label htmlFor={`${id}-${field.path}`} className="mb-1 hidden truncate font-mono text-xs text-muted-foreground max-sm:block">{field.label}</label>{input(field)}</div>)}</div>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={props.disabled} aria-label={`− ${key} ${index + 1}`} onClick={() => remove(listSchema, index)}>×</Button>
                </div>
                {lists(row, `${childPath}/${index}`, listSchema)}
              </div>
            ))}
            <Button type="button" variant="ghost" size="sm" disabled={props.disabled} onClick={() => props.setListRows((current) => ({ ...current, [listSchema]: (current[listSchema] ?? 2) + 1 }))}>{tr("text-template-add-line")}</Button>
          </div>
        </div>
      );
    });
  };
  return (
    <section className="space-y-3 rounded-lg border p-4 text-sm max-sm:p-3">
      <p className="text-muted-foreground">{tr("text-workspace-sample-note")}</p>
      <div className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] items-center gap-x-4 gap-y-2">
        {tables.map((table) => <div key={table} className="contents"><label htmlFor={`${id}-table-${table}`} className="font-mono">{table}</label><div className="flex items-center gap-2"><span>{tr("text-template-row")}</span><Input id={`${id}-table-${table}`} type="number" min={1} step={1} className="h-8 w-20 text-sm" disabled={props.disabled} value={props.positions[table] ?? 1} onChange={(event) => { const value = Number(event.target.value); if (Number.isSafeInteger(value) && value >= 1) props.setPositions((current) => ({ ...current, [table]: value })); }} /></div></div>)}
        {fields(sample, "", "").map((field) => <div key={field.path} className="contents"><label htmlFor={`${id}-${field.path}`} className="font-mono max-sm:break-all">{field.label}</label>{input(field)}</div>)}
      </div>
      {lists(sample)}
    </section>
  );
}

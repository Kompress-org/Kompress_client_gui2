import { useEffect, useMemo, useState } from "react";
import type { Node } from "jsonc-parser";
import { documentsApi } from "@/documents/api";
import { fieldText, validNumber, type DraftChanges } from "@/documents/lib/documentDraft";
import { pathSegments } from "@/documents/lib/invoiceHydration";
import { translate as tr } from "@/i18n";
import { temporalInputType } from "@/shared/temporal/temporal";
import { temporalInputValue } from "@/shared/temporal/temporalInput";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";

type Binding = {
  field_path: string;
  collection_path: string;
  column_name: string;
  source_table_name: string;
  source_profile_name: string;
  source_column_name: string;
};

function useBoundColumns(profile: string, version: string) {
  const session = useWorkspaceSession();
  const resource = useMemo(() => session?.profileDetails(profile), [session, profile]);
  const tables = useWorkspaceResource(resource)?.tables;
  const [template, setTemplate] = useState<{ input_table_name: string; field_bindings: Binding[] }>();
  useEffect(() => {
    let cancelled = false;
    void resource?.fetch().catch(() => {});
    void documentsApi.listEnabledDocumentTemplates(profile).then((response) => {
      if (!cancelled) setTemplate(response.templates?.find((item: { id: string }) => item.id === version));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [profile, version, resource]);

  return useMemo(() => {
    const types = new Map<string, string>();
    for (const binding of template?.field_bindings ?? []) {
      if (binding.source_profile_name && binding.source_profile_name !== profile) continue;
      const table = binding.source_table_name || (!binding.collection_path && template?.input_table_name);
      const column = binding.source_column_name || binding.column_name;
      const type = tables?.find((item) => item.name === table)?.columns?.find((item) => item.name === column)?.field_type;
      if (type) types.set(JSON.stringify(pathSegments(binding.field_path)), type);
    }
    return types;
  }, [profile, template, tables]);
}

export function DocumentFields({ root, source, changes, onChange, profile, templateVersion, disabled }: {
  root: Node;
  source: string;
  changes: DraftChanges;
  onChange: (changes: DraftChanges) => void;
  profile: string;
  templateVersion: string;
  disabled: boolean;
}) {
  const types = useBoundColumns(profile, templateVersion);

  function render(field: Node, name: string, path: string[], level: number): React.ReactNode {
    const label = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
    const key = field.offset;
    if (field.type === "object" || field.type === "array") {
      const children = field.children ?? [];
      const list = field.type === "array";
      const fields = (
        <div className="space-y-3">
          {!children.length && <span className="text-sm text-muted-foreground">{tr("invoice-review-empty")}</span>}
          {children.map((child, index) => {
            if (list) return render(child, `#${index + 1}`, [...path.slice(0, -1), path.at(-1) + "[]"], level + 1);
            const [property, value] = child.children!;
            return render(value, property.value, [...path, property.value], level + 1);
          })}
        </div>
      );
      if (!level) return fields;
      return (
        <details key={key} open={level === 1 || name === "#1"} className="border-t pt-2">
          <summary className="cursor-pointer break-words text-sm font-semibold">
            {label} {list && <span className="text-xs font-normal text-muted-foreground">{tr("invoice-review-items", { count: String(children.length) })}</span>}
          </summary>
          <div className="mt-3 border-l pl-3">{fields}</div>
        </details>
      );
    }

    const initial = fieldText(source, field);
    const value = changes.get(key)?.value ?? initial;
    const id = `draft-field-${key}`;
    const numeric = field.type === "number";
    const kind = !numeric ? temporalInputType(types.get(JSON.stringify(path)) ?? "") : undefined;
    function change(next: string) {
      const updated = new Map(changes);
      if (next === initial) updated.delete(key);
      else updated.set(key, { field, value: next, invalid: kind && !temporalInputValue(next, kind, "year-month-day").valid });
      onChange(updated);
    }
    if (field.type === "boolean") {
      return <Label key={key} htmlFor={id}><Checkbox id={id} disabled={disabled} checked={value === "true"} onCheckedChange={(checked) => change(String(checked))} />{label}</Label>;
    }
    const invalid = numeric ? !validNumber(value) : changes.get(key)?.invalid;
    const props = { id, disabled, value, "aria-invalid": invalid, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(event.target.value) };
    return (
      <div key={key} className="space-y-1.5">
        <Label className="break-all text-xs text-muted-foreground" htmlFor={id}>{label}</Label>
        {!numeric && !kind && (initial.includes("\n") || initial.length > 70)
          ? <Textarea {...props} />
          : <Input {...props} type={kind ?? "text"} inputMode={numeric ? "decimal" : undefined} placeholder={field.type === "null" ? tr("invoice-review-empty") : undefined} />}
        {invalid && <p className="text-xs text-destructive-text">{tr("documents-invalid-value")}</p>}
      </div>
    );
  }

  return <div className="space-y-4 p-4"><p className="text-xs text-muted-foreground">{tr("documents-copy-hint")}</p>{render(root, "", [], 0)}</div>;
}

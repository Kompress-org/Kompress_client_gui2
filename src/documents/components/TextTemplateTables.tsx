import { useMemo, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import type { TextTemplateAttachment } from "@/documents/api";
import { attachmentMapping, textTemplateAttachment, type ExistingTextTables, type SavedField } from "@/documents/lib/invoiceHydration";
import { attachmentChoices, attachmentLinkKey } from "@/documents/lib/templateDraft";
import type { InvoiceSourceTable } from "@/documents/components/InvoiceTemplateMappingEditor";
import type { ApplyInvoiceTemplateMapping } from "@/documents/lib/invoiceTemplateMapping";

type SubmitMapping = (mapping: ApplyInvoiceTemplateMapping) => Promise<void>;

export function ExistingTextTemplateTables({ match, saved, busy, parentLinks, onLinkChange, onSubmit }: {
  match: ExistingTextTables;
  saved?: TextTemplateAttachment;
  busy: boolean;
  parentLinks: Record<string, string>;
  onLinkChange: (key: string, link: string) => void;
  onSubmit?: SubmitMapping;
}) {
  const [error, setError] = useState("");
  const choices = attachmentChoices(match, parentLinks);
  const selection = textTemplateAttachment(match, choices, saved);
  return (
    <div className="space-y-2 text-sm">
      <h3 className="font-semibold">{tr("text-template-existing")}</h3>
      <p>{tr("text-template-existing-record", { table: match.root })}</p>
      {match.lists.map((list) => {
        const { scope, table, parent, links } = list;
        const label = tr("text-template-existing-list", { list: scope.replaceAll("[]", ""), table, parent });
        const link = saved?.lists.find((item) => item.collection_path === scope)?.parent_link;
        return (
          <div className="flex flex-wrap items-center gap-2" key={scope}>
            <span>{label}</span>
            {link || links.length === 1 ? <strong>{link ?? links[0]}</strong> : (
              <Select value={choices[scope] ?? ""} disabled={busy}
                onValueChange={(value) => onLinkChange(attachmentLinkKey(match.root, list), value)}>
                <SelectTrigger aria-label={label}><SelectValue placeholder={tr("text-template-choose-link")} /></SelectTrigger>
                <SelectContent>
                  {links.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
        );
      })}
      {error && <p className="text-destructive-text">{error}</p>}
      {onSubmit && <Button type="button" disabled={busy || !selection} onClick={async () => {
        if (!selection) return;
        setError("");
        try {
          await onSubmit({ tables: [], fieldBindings: [], existingTables: selection });
        } catch (cause) { setError(translateError(cause)); }
      }}>{tr("template-workspace-review")}</Button>}
    </div>
  );
}

export function ExistingTemplateMapping({ fields, profile, tables, suggestedRoot, saved, savedFields, busy, onDirtyChange, submitLabel, onSubmit }: {
  fields: string[];
  profile: string;
  tables: InvoiceSourceTable[];
  suggestedRoot: string;
  saved?: TextTemplateAttachment;
  savedFields?: SavedField[];
  busy: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  submitLabel: string;
  onSubmit: SubmitMapping;
}) {
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const { controls, mapping } = useMemo(() => attachmentMapping(fields, tables, profile, choices, suggestedRoot, saved, savedFields),
    [fields, tables, profile, choices, suggestedRoot, saved, savedFields]);
  return <fieldset className="grid min-w-0 gap-3 text-sm" disabled={busy}>
    <legend className="mb-2 font-semibold">{tr("documents-map-fields")}</legend>
    {controls.map(({ key, label, options, value, fixed }) => <label key={key} className="grid min-w-0 items-center gap-1 sm:grid-cols-2">
      <span className="break-all">{label || tr("blueprint-detail-source-table")}</span>
      <select className="min-w-0 rounded-md border bg-background p-2" value={value} disabled={fixed || !options.length}
        onChange={event => {
          setChoices({ ...choices, [key]: event.target.value });
          setError("");
          onDirtyChange?.(true);
        }}>
        <option value="" disabled>{options.length ? "…" : tr("msg-no-results")}</option>
        {options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
    </label>)}
    {error && <p className="text-destructive-text">{error}</p>}
    <Button className="justify-self-start" disabled={!mapping} onClick={async () => {
      if (!mapping) return;
      setError("");
      try { await onSubmit(mapping); }
      catch (cause) { setError(translateError(cause)); }
    }}>{submitLabel}</Button>
  </fieldset>;
}

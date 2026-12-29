import { useInvoiceSourceLinks, type TemplateLinkChoices } from "./InvoiceSourceLinks";
import { useMemo, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import type { TextTemplateAttachment } from "@/documents/api";
import { textTemplateAttachment, type ExistingTextTables } from "@/documents/lib/invoiceHydration";
import { attachmentChoices, attachmentLinkKey } from "@/documents/lib/templateDraft";
import type { InvoiceSourceTable } from "@/documents/components/InvoiceTemplateMappingEditor";
import {
  buildInvoiceTemplateMapping,
  createSourceMappedInvoiceDraft,
  type ApplyInvoiceTemplateMapping,
  type TemplateModuleMapping,
  type TemplateTableDraft,
} from "@/documents/lib/invoiceTemplateMapping";

type Props = {
  fieldPaths: string[];
  inputTableName: string;
  profileName: string;
  sourceTables: InvoiceSourceTable[];
  moduleMapping: TemplateModuleMapping;
  busy: boolean;
  linkChoices: TemplateLinkChoices;
  retry?: boolean;
  onSubmit(mapping: ApplyInvoiceTemplateMapping): Promise<void>;
};

export function ExistingTextTemplateTables({ match, saved, busy, parentLinks, onLinkChange, onSubmit }: {
  match: ExistingTextTables;
  saved?: TextTemplateAttachment;
  busy: boolean;
  parentLinks: Record<string, string>;
  onLinkChange: (key: string, link: string) => void;
  onSubmit?: Props["onSubmit"];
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

// The tables a text template creates, each column with its type, and one way
// to save them: every `{{ table.column }}` is read through a link, every other
// field gets a column of its own.
export function TextTemplateTables(props: Props) {
  const [error, setError] = useState("");
  const draft = useMemo(
    () => createSourceMappedInvoiceDraft(props.fieldPaths, props.inputTableName, props.sourceTables),
    [props.fieldPaths, props.inputTableName, props.sourceTables],
  );
  const { mapping, controls } = useInvoiceSourceLinks(draft, props.busy, undefined, props.linkChoices);
  const depth = (table: TemplateTableDraft): number => {
    const parent = draft.tables.find((candidate) => candidate.scope === table.parentScope);
    return parent ? depth(parent) + 1 : 0;
  };
  const type = (fieldType: string, currency: string) => {
    const link = /^link\((.+)\)$/i.exec(fieldType);
    if (link) return `link → ${link[1]}`;
    return currency ? `${fieldType} ${currency}` : fieldType;
  };

  async function save() {
    setError("");
    try {
      await props.onSubmit(buildInvoiceTemplateMapping(mapping, props.profileName, props.inputTableName, props.moduleMapping));
    } catch (cause: any) {
      setError(translateError(cause));
    }
  }

  return (
    <section className="space-y-3 rounded-lg border p-4 text-sm max-sm:p-3">
      <h3 className="font-semibold">{tr("text-template-create-tables")}</h3>
      {draft.tables.map((table) => (
        <div key={table.scope} className="space-y-1" style={{ paddingLeft: `${depth(table) * 1.5}rem` }}>
          <div className="flex items-center gap-2 max-sm:flex-wrap">
            <span className="font-mono font-medium max-sm:break-all">{table.tableName}</span>
            <Badge variant="outline" className="text-muted-foreground">{tr("text-template-system")}</Badge>
          </div>
          <div className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-x-6 gap-y-0.5 pl-4 font-mono max-sm:gap-x-3 max-sm:pl-2 max-sm:[overflow-wrap:anywhere]">
            {table.columns.map((column) => (
              <div key={column.id} className="contents">
                <span>{column.name}</span>
                <span className="text-muted-foreground">{type(column.fieldType, column.currency)}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
      {controls}
      {error && <p className="text-xs text-destructive-text">{error}</p>}
      <Button type="button" onClick={save} disabled={props.busy}>{tr(props.retry ? "invoice-apply-mapping" : "invoice-publish-and-apply")}</Button>
    </section>
  );
}

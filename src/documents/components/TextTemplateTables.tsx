import { useInvoiceSourceLinks } from "./InvoiceSourceLinks";
import { useMemo, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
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
  onDirtyChange: (dirty: boolean) => void;
  onSubmit(mapping: ApplyInvoiceTemplateMapping): Promise<void>;
};

// The tables a text template creates, each column with its type, and one way
// to save them: every `{{ table.column }}` is read through a link, every other
// field gets a column of its own.
export function TextTemplateTables(props: Props) {
  const [error, setError] = useState("");
  const draft = useMemo(
    () => createSourceMappedInvoiceDraft(props.fieldPaths, props.inputTableName, props.sourceTables),
    [props.fieldPaths, props.inputTableName, props.sourceTables],
  );
  const { mapping, controls } = useInvoiceSourceLinks(draft, props.busy, props.onDirtyChange);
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
      <h3 className="font-semibold">{tr("text-template-tables-heading")}</h3>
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
      <Button type="button" onClick={save} disabled={props.busy}>{tr("text-template-save")}</Button>
    </section>
  );
}

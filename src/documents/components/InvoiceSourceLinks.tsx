import { useState } from "react";
import { translate as tr } from "@/i18n";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { LinkMode, linkModeFromSelect, linkModeLabelKey } from "@/tables/lib/linkMode";
import { sourceLinkModes, type InvoiceTemplateMappingDraft } from "@/documents/lib/invoiceTemplateMapping";

export function useInvoiceSourceLinks(draft: InvoiceTemplateMappingDraft, busy: boolean) {
  const [choices, setChoices] = useState<Record<string, LinkMode>>({});
  const mapping = { ...draft, linkModes: choices };
  const links = sourceLinkModes(mapping);
  const controls = draft.tables.flatMap((table) => table.columns.map((column) => {
    const mode = links.get(column.id);
    if (mode === undefined) return null;
    const label = `${table.tableName} · ${column.name}`;
    return (
      <div key={column.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <Select disabled={busy} value={String(mode)}
          onValueChange={(value) => setChoices((current) => ({ ...current, [column.id]: linkModeFromSelect(value) }))}>
          <SelectTrigger aria-label={`${tr("link-mode")} · ${label}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {[LinkMode.Copied, LinkMode.Lookup].map((choice) => (
              <SelectItem key={choice} value={String(choice)}>{tr(linkModeLabelKey(choice))}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }));
  return { mapping, controls };
}

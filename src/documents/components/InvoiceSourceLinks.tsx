import { useLayoutEffect, useMemo, useState } from "react";
import { translate as tr } from "@/i18n";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { LinkMode, linkModeFromSelect, linkModeLabelKey } from "@/tables/lib/linkMode";
import { sourceLinkModes, type InvoiceTemplateMappingDraft } from "@/documents/lib/invoiceTemplateMapping";

export type TemplateLinkChoices = {
  choices: Record<string, LinkMode>;
  onChange: (id: string, value: LinkMode) => void;
};

export function useInvoiceSourceLinks(draft: InvoiceTemplateMappingDraft, busy: boolean, onDirtyChange?: (dirty: boolean) => void, controlled?: TemplateLinkChoices) {
  const signature = useMemo(() => JSON.stringify(draft), [draft]);
  const [initial] = useState(signature);
  const [choices, setChoices] = useState<Record<string, LinkMode>>({});
  const mapping = { ...draft, linkModes: controlled?.choices ?? choices };
  const links = sourceLinkModes(mapping);
  const dirty = signature !== initial || Array.from(links.values()).some((mode) => mode !== LinkMode.Copied);
  useLayoutEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const controls = draft.tables.flatMap((table) => table.columns.map((column) => {
    const mode = links.get(column.id);
    if (mode === undefined) return null;
    const label = `${table.tableName} · ${column.name}`;
    return (
      <div key={column.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <Select disabled={busy} value={String(mode)}
          onValueChange={(value) => {
            const next = linkModeFromSelect(value);
            if (controlled) controlled.onChange(column.id, next);
            else setChoices((current) => ({ ...current, [column.id]: next }));
          }}>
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

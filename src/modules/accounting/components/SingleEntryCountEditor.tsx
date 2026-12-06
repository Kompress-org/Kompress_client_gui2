import { amountOf, moneyIn } from "@/shared/utils/money";
import { useEffect, useRef, useState } from "react";
import { accountingApi } from "@/modules/accounting/api";
import { useTranslation } from "@/i18n";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import type { Period, RegisterItem } from "@/modules/accounting/lib/singleEntryAccounting";
import { retryKey } from "@/modules/accounting/lib/singleEntryDrafts";

/** Records the physical and documentary count of the auxiliary registers. The books are stated at the period's closing date. */
export function SingleEntryCountEditor({ profile, period, items, currency, busy, onSave, onCancel }: {
  profile: string; period: Period; items: RegisterItem[]; currency: string; busy: boolean;
  onSave: (operation: () => Promise<unknown>) => Promise<void>; onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(period.ends_on);
  const [document, setDocument] = useState("");
  const [responsible, setResponsible] = useState("");
  const [note, setNote] = useState("");
  const [counted, setCounted] = useState(() => Object.fromEntries(items.map(item => [item.id, { quantity: item.quantity, value: amountOf(item.value_accounting) }])));
  const [dirty, setDirty] = useState(false);
  const request = useRef<{ body: string; key: string } | null>(null);
  useEffect(() => registerUnsavedDiscardHandler(onCancel), [onCancel]);
  const update = (id: string, patch: Partial<{ quantity: string; value: string }>) => { setDirty(true); setCounted(values => ({ ...values, [id]: { ...values[id], ...patch } })); };
  async function submit() {
    const count = { id: "", period_id: period.id, counted_on: date, document_number: document, responsible, note, created_at: "",
      lines: items.map(item => ({ item_id: item.id, book_quantity: "", book_value_accounting: null, counted_quantity: counted[item.id].quantity, counted_value_accounting: moneyIn(counted[item.id].value, currency) })) };
    const input = { profile_name: profile, count };
    request.current = retryKey(request.current, input);
    return accountingApi.singleEntrySaveInventoryCount({ ...input, request_key: request.current.key });
  }
  return <form className="space-y-4 rounded-lg border p-4" data-dirty={dirty ? "true" : undefined} onChange={() => setDirty(true)} onSubmit={event => { event.preventDefault(); void onSave(submit); }}>
    <h2 className="flex items-center gap-1.5 font-semibold">{t("single-entry-count")}<Hint id="single-entry-count-help" /></h2>
    <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
      <label className="grid gap-1 text-sm">{t("single-entry-date")}<Input required type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{t("single-entry-document")}<Input required value={document} onChange={event => setDocument(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{t("single-entry-count-responsible")}<Input required value={responsible} onChange={event => setResponsible(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{t("single-entry-note")}<Input value={note} onChange={event => setNote(event.target.value)} /></label>
      <div className="overflow-x-auto md:col-span-2"><table className="w-full text-left text-sm"><thead><tr>
        {[t("single-entry-name"), t("single-entry-count-book"), t("single-entry-count-quantity"), t("single-entry-count-value", { currency })].map(heading => <th className="border-b p-2" key={heading}>{heading}</th>)}
      </tr></thead><tbody>{items.map(item => <tr key={item.id}>
        <td className="border-b p-2">{item.reference} {item.name}</td>
        <td className="border-b p-2">{item.quantity} {item.quantity_unit} · {amountOf(item.value_accounting)}</td>
        <td className="border-b p-2"><Input required inputMode="decimal" disabled={!item.quantity_unit} aria-label={t("single-entry-count-quantity")} value={counted[item.id].quantity} onChange={event => update(item.id, { quantity: event.target.value })} /></td>
        <td className="border-b p-2"><Input required inputMode="decimal" aria-label={t("single-entry-count-value", { currency })} value={counted[item.id].value} onChange={event => update(item.id, { value: event.target.value })} /></td>
      </tr>)}</tbody></table></div>
      <div className="flex gap-2 md:col-span-2"><Button type="submit" disabled={items.length === 0}>{t("single-entry-save")}</Button><Button type="button" variant="outline" onClick={() => { void confirmUnsavedChanges(dirty).then(proceed => { if (proceed) onCancel(); }); }}>{t("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}

import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { useTranslation } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { BookChoice } from "@/components/modules/SingleEntryEditor";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { ClosingCase, EntryKind, ObligationKind, TaxCategory, type Allocation, type Obligation, type Period, type AccountingCommand } from "@/lib/singleEntryAccounting";
import { newEntry, retryKey } from "@/lib/singleEntryDrafts";

export function SingleEntryOffsetEditor({ profile, period, obligations, busy, onSave, onCancel }: {
  profile: string; period: Period; obligations: Obligation[]; busy: boolean;
  onSave: (operation: () => Promise<unknown>) => Promise<void>; onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState("");
  const [document, setDocument] = useState("");
  const [reason, setReason] = useState("");
  const [sides, setSides] = useState([{ id: "", amount: "", allocations: [] as Allocation[] }, { id: "", amount: "", allocations: [] as Allocation[] }]);
  const [dirty, setDirty] = useState(false);
  const request = useRef<{ body: string; key: string } | null>(null);
  useEffect(() => registerUnsavedDiscardHandler(onCancel), [onCancel]);
  const update = (index: number, patch: Partial<typeof sides[number]>) => { setDirty(true); setSides(values => values.map((value, i) => i === index ? { ...value, ...patch } : value)); };
  async function submit() {
    const commands: AccountingCommand[] = sides.map(side => {
      const obligation = obligations.find(value => value.id === side.id);
      if (!obligation) throw new Error(t("single-entry-select"));
      return { operation: { SettleObligation: { profile_name: profile, request_key: "", obligation_id: obligation.id, expected_revision: obligation.revision, obligation_amount: side.amount,
        entry: { ...newEntry(period.id), kind: EntryKind.NoncashSettlement, booked_on: date, document_number: document, description: reason, amount: "0", amount_eur: "0", allocations: side.allocations, closing_case: ClosingCase.Offset },
      } } };
    });
    const input = { profile_name: profile, commands };
    request.current = retryKey(request.current, input);
    return api.singleEntryExecuteBatch({ ...input, request_key: request.current.key });
  }
  return <form className="space-y-4 rounded-lg border p-4" data-dirty={dirty ? "true" : undefined} onChange={() => setDirty(true)} onSubmit={event => { event.preventDefault(); void onSave(submit); }}>
    <h2 className="font-semibold">{t("single-entry-offset")}</h2><p className="text-sm text-muted-foreground">{t("single-entry-offset-help")}</p>
    <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
      <label className="grid gap-1 text-sm">{t("single-entry-date")}<Input required type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{t("single-entry-document")}<Input required value={document} onChange={event => setDocument(event.target.value)} /></label>
      <label className="grid gap-1 text-sm md:col-span-2">{t("single-entry-reason")}<Input required value={reason} onChange={event => setReason(event.target.value)} /></label>
      {sides.map((side, index) => {
        const kind = index === 0 ? ObligationKind.Receivable : ObligationKind.Payable;
        const selected = obligations.find(value => value.id === side.id);
        return <div className="space-y-3 rounded border p-3" key={index}>
          <label className="grid gap-1 text-sm">{t(`single-entry-obligation-kind-${kind}`)}<select required className="h-9 rounded-md border bg-background px-2" value={side.id} onChange={event => update(index, { id: event.target.value, amount: "", allocations: [] })}>
            <option value="">{t("single-entry-select")}</option>{obligations.filter(value => value.kind === kind && !/^0(?:\.0+)?$/.test(value.outstanding)).map(value => <option key={value.id} value={value.id}>{value.document_number} · {value.counterparty} · {value.outstanding} {value.currency}</option>)}
          </select></label>
          <label className="grid gap-1 text-sm">{t("single-entry-settled-amount")} {selected?.currency}<Input required value={side.amount} inputMode="decimal" onChange={event => update(index, { amount: event.target.value })} /></label>
          <p className="text-sm text-muted-foreground">{t("single-entry-noncash-classification-help")}</p>
          {side.allocations.map((allocation, i) => <div key={i} className="grid gap-2">
            <BookChoice label="single-entry-tax-category" choices={TaxCategory} prefix="single-entry-tax" value={allocation.category} onChange={category => update(index, { allocations: side.allocations.map((value, j) => j === i ? { ...value, category } : value) })} />
            <label className="grid gap-1 text-sm">{t("single-entry-eur")}<Input required inputMode="decimal" value={allocation.amount_eur} onChange={event => update(index, { allocations: side.allocations.map((value, j) => j === i ? { ...value, amount_eur: event.target.value } : value) })} /></label>
            <Button type="button" variant="outline" onClick={() => update(index, { allocations: side.allocations.filter((_, j) => j !== i) })}>{t("single-entry-remove")}</Button>
          </div>)}
          <Button type="button" variant="outline" onClick={() => update(index, { allocations: [...side.allocations, { category: kind === ObligationKind.Receivable ? TaxCategory.OtherTaxableIncome : TaxCategory.OtherDeductibleExpense, amount_eur: "" }] })}>{t("single-entry-add-classification")}</Button>
        </div>;
      })}
      <div className="flex gap-2 md:col-span-2"><Button type="submit">{t("single-entry-save")}</Button><Button type="button" variant="outline" onClick={() => { void confirmUnsavedChanges(dirty).then(proceed => { if (proceed) onCancel(); }); }}>{t("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}

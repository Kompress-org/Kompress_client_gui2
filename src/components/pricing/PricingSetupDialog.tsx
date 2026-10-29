import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { usePricingCatalog } from "@/hooks/usePricingCatalog";
import type { CreatedPricingTables, PricingTable } from "@/lib/pricing";
import {
  ManualPrice, MissingPrice, onlyChoice, saleChoices, saleTables, setupIssue,
  type ManualPrice as ManualPriceValue, type MissingPrice as MissingPriceValue, type SetupColumn,
} from "@/lib/pricingSetup";
import { setUpPricing } from "@/lib/pricingSetupRecords";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { LoadingStatus } from "@/components/layout/LoadingStatus";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const NONE = "none";

function ColumnSelect({ label, value, choices, onChange, optional }: {
  label: string; value: string; choices: SetupColumn[]; onChange: (value: string) => void; optional?: boolean;
}) {
  return <label className="grid gap-1 text-sm">{label}{optional ? "" : " *"}
    <Select value={value || NONE} onValueChange={(next) => onChange(next === NONE ? "" : next)}>
      <SelectTrigger><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{optional ? tr("pricing-setup-none") : tr("pricing-setup-choose")}</SelectItem>
        {choices.map((choice) => <SelectItem key={choice.id} value={choice.id}>{choice.label}</SelectItem>)}
      </SelectContent>
    </Select>
  </label>;
}

export function PricingSetupDialog({ profile, label, onDone }: {
  profile: string; label: string; onDone: (entries: PricingTable) => void;
}) {
  const catalog = usePricingCatalog(profile, true);
  const [open, setOpen] = useState(false);
  const [saleId, setSaleId] = useState("");
  const [item, setItem] = useState("");
  const [customer, setCustomer] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [dateValue, setDateValue] = useState("");
  const [listName, setListName] = useState(tr("pricing-setup-list-default"));
  const [missing, setMissing] = useState<MissingPriceValue>(MissingPrice.AllowManual);
  const [manual, setManual] = useState<ManualPriceValue>(ManualPrice.Allowed);
  const [requireReason, setRequireReason] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedPricingTables | null>(null);

  const sales = saleTables(catalog.tables);
  const sale = sales.find((table) => table.id === saleId);
  const choices = sale ? saleChoices(sale, catalog.tables) : null;
  const date = choices?.dates.find((candidate) => candidate.value === dateValue);
  const issue = setupIssue({ saleTable: sale, item, customer, quantity, price, date, listName });

  function chooseSale(id: string) {
    const next = sales.find((table) => table.id === id);
    const options = next ? saleChoices(next, catalog.tables) : null;
    setSaleId(id); setCreated(null); setError("");
    setItem(options ? onlyChoice(options.items) : "");
    setCustomer("");
    setQuantity(options ? onlyChoice(options.quantities) : "");
    setPrice(options ? onlyChoice(options.prices) : "");
    setDateValue(options?.dates.length === 1 ? options.dates[0].value : "");
  }

  async function save() {
    if (busy || issue || !sale || !date) return;
    setBusy(true); setError("");
    try {
      const result = await setUpPricing(profile, { saleTable: sale, item, customer, quantity, price, date, listName, missing, manual, requireReason },
        catalog.tables, created, setCreated);
      setOpen(false);
      setCreated(null);
      onDone(result.entries);
    } catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
  }

  return <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
    <DialogTrigger asChild><Button>{label}</Button></DialogTrigger>
    <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{tr("pricing-setup-title")}</DialogTitle><DialogDescription>{tr("pricing-setup-help")}</DialogDescription></DialogHeader>
      {catalog.loading && <LoadingStatus label={tr("msg-loading")} />}
      {catalog.error && <ErrorAlert>{catalog.error}</ErrorAlert>}
      {!catalog.loading && !catalog.error && !sales.length && <p className="text-sm text-muted-foreground">{tr("pricing-setup-no-tables")}</p>}
      <fieldset disabled={busy} className="grid gap-3">
        <label className="grid gap-1 text-sm">{tr("pricing-setup-sale-table")} *
          <Select value={saleId || NONE} onValueChange={(next) => chooseSale(next === NONE ? "" : next)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{tr("pricing-setup-choose")}</SelectItem>
              {sales.map((table) => <SelectItem key={table.id} value={table.id}>{table.table_name}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        {choices && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <ColumnSelect label={tr("pricing-setup-item")} value={item} choices={choices.items} onChange={setItem} />
            <ColumnSelect label={tr("pricing-setup-quantity")} value={quantity} choices={choices.quantities} onChange={setQuantity} />
            <ColumnSelect label={tr("pricing-setup-price")} value={price} choices={choices.prices} onChange={setPrice} />
            <ColumnSelect label={tr("pricing-setup-date")} value={dateValue}
              choices={choices.dates.map((choice) => ({ id: choice.value, label: choice.label, target: null }))} onChange={setDateValue} />
            <ColumnSelect label={tr("pricing-setup-customer")} value={customer} choices={choices.customers.filter((choice) => choice.id !== item)} onChange={setCustomer} optional />
            <label className="grid gap-1 text-sm">{tr("pricing-setup-list-name")} *
              <Input value={listName} onChange={(event) => setListName(event.target.value)} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">{tr("pricing-setup-missing")}
              <Select value={missing} onValueChange={(next) => setMissing(next as MissingPriceValue)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={MissingPrice.AllowManual}>{tr("pricing-setup-missing-manual")}</SelectItem>
                  <SelectItem value={MissingPrice.RequireMatch}>{tr("pricing-setup-missing-block")}</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1 text-sm">{tr("pricing-setup-manual")}
              <Select value={manual} onValueChange={(next) => setManual(next as ManualPriceValue)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ManualPrice.Allowed}>{tr("pricing-setup-manual-allowed")}</SelectItem>
                  <SelectItem value={ManualPrice.Forbidden}>{tr("pricing-setup-manual-forbidden")}</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={requireReason} onChange={(event) => setRequireReason(event.target.checked)} />
            {tr("pricing-setup-reason")}
          </label>
        </>}
      </fieldset>
      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
      {issue && sale && <p className="text-xs text-muted-foreground">{tr(issue)}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>{tr("common-cancel")}</Button>
        <Button disabled={busy || !!issue} onClick={() => void save()}>{tr(busy ? "msg-working" : "pricing-setup-save")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import { translate as tr, useTranslation } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { writtenAmount, type Money } from "@/shared/utils/money";
import { cn } from "@/shared/utils/utils";
import { readInvoice, type Adjustment, type Dated, type Entry, type Invoice, type Line, type Party, type Payment, type Vat } from "./invoice";

// The units suppliers use most. Any other stays as its code.
const units = new Map([
  ["H87", "received-read-pieces"], ["C62", "received-read-pieces"], ["EA", "received-read-pieces"], ["PCE", "received-read-pieces"],
  ["DAY", "received-read-days"], ["MON", "received-read-months"],
]);
const symbols = new Map([
  ["KGM", "kg"], ["GRM", "g"], ["TNE", "t"], ["LTR", "l"], ["MTR", "m"], ["KMT", "km"], ["MTK", "m²"], ["MTQ", "m³"], ["HUR", "h"], ["KWH", "kWh"],
]);

function unitText(code: string) {
  const key = units.get(code);
  return key ? tr(key) : symbols.get(code) ?? code;
}

function moneyText(money: Money | undefined) {
  return money && tr("postman-money", { amount: writtenAmount(money), currency: money.currency });
}

function dateText({ from, to }: Pick<Dated, "from" | "to">) {
  if (!to) return formatTemporal(from);
  if (!from) return tr("received-read-until", { to: formatTemporal(to) });
  return tr("received-read-from-to", { from: formatTemporal(from), to: formatTemporal(to) });
}

function vatText({ percent, label }: Vat) {
  return [percent && `${percent} %`, label && tr(label)].filter(Boolean).join(" · ");
}

function adjustmentText({ label, reason, percent, amount, vat }: Adjustment) {
  return [tr(label), reason, percent && `${percent} %`, moneyText(amount), vat && `${tr("received-read-vat")} ${vatText(vat)}`].filter(Boolean).join(" · ");
}
/** With the unit price before it, because the one in the table is already lowered. */
const priceAdjustmentText = (item: Adjustment) => `${[tr("received-read-price"), moneyText(item.base)].filter(Boolean).join(" ")} · ${adjustmentText(item)}`;

/** A received invoice as a page to read, made only from its stored XML. It works without the postman and without a PDF. */
export function ReadableInvoice({ xml }: { xml: string }) {
  useTranslation();
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const invoice = useMemo(() => readInvoice(xml), [xml]);
  if (!invoice) return <FeedbackAlert tone="warning">{tr("received-read-broken")}</FeedbackAlert>;
  const { title, number, dates, references, parties, lines, adjustments, vat, totals, payments, terms, notes } = invoice;
  return <article className="@container grid min-w-0 grid-cols-1 gap-5 text-sm [overflow-wrap:anywhere]">
    <h2 className="text-lg font-semibold">{tr(title)} {number && <bdi>{number}</bdi>}</h2>
    {parties.length > 0 && <div className="grid min-w-0 gap-4 @md:grid-cols-2">
      {parties.map(party => <PartyBlock key={party.label} party={party} />)}
    </div>}
    {(dates.length > 0 || references.length > 0) && <Entries>
      {dates.map(date => <Field key={date.label} label={date.label}><span className="tabular-nums">{dateText(date)}</span></Field>)}
      {references.map(({ label, value, date }, index) => <Field key={index} label={label}>
        <bdi>{value}</bdi>{date && <span className="tabular-nums"> · {formatTemporal(date)}</span>}
      </Field>)}
    </Entries>}
    {lines.length > 0 && <Lines lines={lines} />}
    {adjustments.length > 0 && <ul className="grid gap-1">
      {adjustments.map((item, index) => <li key={index}><bdi>{adjustmentText(item)}</bdi></li>)}
    </ul>}
    <Sums vat={vat} totals={totals} />
    {payments.length > 0 && <Block label="received-read-payment">
      {payments.map((payment, index) => <PaymentFields key={index} payment={payment} />)}
    </Block>}
    {terms.length > 0 && <Texts label="received-read-terms" texts={terms} />}
    {notes.length > 0 && <Texts label="received-read-notes" texts={notes} />}
  </article>;
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return <section className="grid min-w-0 gap-1">
    <h3 className="font-semibold">{tr(label)}</h3>
    {children}
  </section>;
}

function Texts({ label, texts }: { label: string; texts: string[] }) {
  return <Block label={label}>
    {texts.map((text, index) => <p key={index} className="whitespace-pre-wrap"><bdi>{text}</bdi></p>)}
  </Block>;
}

function Entries({ children }: { children: ReactNode }) {
  return <dl className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-x-4 gap-y-2">{children}</dl>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0">
    <dt className="text-muted-foreground">{tr(label)}</dt>
    <dd>{children}</dd>
  </div>;
}

function Codes({ entries }: { entries: Entry[] }) {
  return entries.map(({ label, value }, index) => <p key={index}>
    <span className="text-muted-foreground">{tr(label)}</span> <bdi>{value}</bdi>
  </p>);
}

function PartyBlock({ party: { label, name, address, ids, contact } }: { party: Party }) {
  return <section className="min-w-0">
    <h3 className="text-muted-foreground">{tr(label)}</h3>
    {name && <p className="font-semibold"><bdi>{name}</bdi></p>}
    {address.map((text, index) => <p key={index}><bdi>{text}</bdi></p>)}
    <Codes entries={ids} />
    {contact.map((text, index) => <p key={index}><bdi>{text}</bdi></p>)}
  </section>;
}

function PaymentFields({ payment: { way, reference, account, holder, bank, mandate, payer } }: { payment: Payment }) {
  const fields: Entry[] = [
    { label: "received-read-account", value: account }, { label: "received-read-reference", value: reference },
    { label: "received-read-bank", value: bank }, { label: "received-read-holder", value: holder },
    { label: "received-read-mandate", value: mandate }, { label: "received-read-payer", value: payer },
  ];
  return <Entries>
    {way && <Field label="received-read-way"><bdi>{way.label ? tr(way.label) : way.name || tr("received-read-way-code", { code: way.code })}</bdi></Field>}
    {fields.filter(({ value }) => value).map(({ label, value }) => <Field key={label} label={label}><bdi className="tabular-nums">{value}</bdi></Field>)}
  </Entries>;
}

const cell = "px-2 py-1.5 align-top first:pl-0 last:pr-0";
const numeric = cn(cell, "text-right whitespace-nowrap tabular-nums");
// In a narrow place the numbers of a line stand below its name.
const lineCell = "align-top @xl:px-2 @xl:py-1.5 @xl:first:pl-0 @xl:last:pr-0";
const lineNumeric = cn(lineCell, "whitespace-nowrap tabular-nums @xl:text-right");
const head = "border-b text-left text-muted-foreground";

function Lines({ lines }: { lines: Line[] }) {
  const priced = lines.some(line => line.price);
  const taxed = lines.some(line => line.vat);
  return <div className="min-w-0 overflow-x-auto">
    <table className="block w-full @xl:table">
      <thead className={cn(head, "hidden @xl:table-header-group")}><tr>
        <th className={cn(cell, "font-medium")}>{tr("received-read-item")}</th>
        <th className={cn(numeric, "font-medium")}>{tr("received-read-quantity")}</th>
        {priced && <th className={cn(numeric, "font-medium")}>{tr("received-read-price")}</th>}
        {taxed && <th className={cn(numeric, "font-medium")}>{tr("received-read-vat")}</th>}
        <th className={cn(numeric, "font-medium")}>{tr("received-read-without-vat")}</th>
      </tr></thead>
      <tbody className="block divide-y border-y @xl:table-row-group @xl:border-y-0">
        {lines.map((line, index) => <tr key={index} className="flex flex-wrap items-baseline gap-x-3 py-2 @xl:table-row">
          <td className={cn(lineCell, "min-w-40 basis-full")}>
            <p className="font-medium">{line.id && <span className="text-muted-foreground tabular-nums">{line.id} · </span>}<bdi>{line.name}</bdi></p>
            {line.description && <p className="whitespace-pre-wrap"><bdi>{line.description}</bdi></p>}
            <Codes entries={line.codes} />
            {line.properties.map((property, index) => <p key={index}><bdi className="text-muted-foreground">{property.name}</bdi> <bdi>{property.value}</bdi></p>)}
            {line.period && <p><span className="text-muted-foreground">{tr(line.period.label)}</span> {dateText(line.period)}</p>}
            {line.priceAdjustments.map((item, index) => <p key={index}><bdi>{priceAdjustmentText(item)}</bdi></p>)}
            {line.adjustments.map((item, index) => <p key={index}><bdi>{adjustmentText(item)}</bdi></p>)}
            {line.notes.map((note, index) => <p key={index} className="whitespace-pre-wrap"><bdi>{note}</bdi></p>)}
          </td>
          <td className={lineNumeric}>{line.quantity} {line.quantity && unitText(line.unit)}</td>
          {priced && <td className={lineNumeric}>{line.price && <span className="text-muted-foreground @xl:hidden">× </span>}{moneyText(line.price)}
            {line.price && line.per && <span className="text-muted-foreground @xl:block"> {tr("received-read-per", { quantity: line.per, unit: unitText(line.unit) })}</span>}</td>}
          {taxed && <td className={cn(lineCell, "tabular-nums @xl:text-right")}>{line.vat && <span className="text-muted-foreground @xl:hidden">{tr("received-read-vat")} </span>}{line.vat && vatText(line.vat)}</td>}
          <td className={cn(lineNumeric, "ml-auto font-medium @xl:font-normal")}>{moneyText(line.amount)}</td>
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function Sums({ vat, totals }: Pick<Invoice, "vat" | "totals">) {
  if (!vat.length && !totals.length) return null;
  return <div className="grid min-w-0 items-start gap-5 @2xl:grid-cols-2">
    {vat.length > 0 && <div className="min-w-0 overflow-x-auto">
      <table className="w-full">
        <thead className={head}><tr>
          <th className={cn(cell, "font-medium")}>{tr("received-read-vat")}</th>
          <th className={cn(numeric, "font-medium")}>{tr("received-read-base")}</th>
          <th className={cn(numeric, "font-medium")}>{tr("received-read-vat-amount")}</th>
        </tr></thead>
        <tbody className="divide-y">
          {vat.map((row, index) => <tr key={index}>
            <td className={cell}>{vatText(row)}{row.reason && <p className="text-muted-foreground"><bdi>{row.reason}</bdi></p>}</td>
            <td className={numeric}>{moneyText(row.base)}</td>
            <td className={numeric}>{moneyText(row.amount)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>}
    {totals.length > 0 && <dl className="grid min-w-0 grid-cols-[1fr_auto] gap-x-4 gap-y-1">
      {totals.map(({ label, amount, payable }, index) => <div key={index} className={cn("contents", payable && "text-base font-semibold")}>
        <dt>{tr(label)}</dt>
        <dd className="text-right whitespace-nowrap tabular-nums">{moneyText(amount)}</dd>
      </div>)}
    </dl>}
  </div>;
}

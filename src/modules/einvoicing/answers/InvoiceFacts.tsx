import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, Copy, ExternalLink, TriangleAlert } from "lucide-react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Code, RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { amountOf } from "@/shared/utils/money";
import { cn } from "@/shared/utils/utils";
import type { ReceivedDocument } from "../api";
import { kindLabels } from "../received/state";
import { plainIban, type AccountChange, type Compared } from "./accounts";
import { sideOf } from "./model";

/** The public list of accounts of VAT payers at the tax office. Kompress never asks it by itself. */
export const accountList = "https://www.financnasprava.sk/sk/elektronicke-sluzby/verejne-sluzby/zoznamy/detail/_3a11bae5-4c60-46fd-b57e-ae0700a98ee7";

/** In fours, as on a card and in a bank, so that two of them can be compared. */
export const ibanInFours = (iban: string) => plainIban(iban).replace(/(.{4})(?=.)/g, "$1 ");

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return <Button type="button" size="sm" variant="outline" className="h-auto min-h-8 justify-self-start whitespace-normal"
    onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>
    {copied ? <Check /> : <Copy />}{tr(copied ? "answer-copied" : label)}
  </Button>;
}

function Ibans({ ibans, others }: { ibans: string[]; others?: string[] }) {
  const known = new Set(others?.map(plainIban));
  return ibans.map(iban => <bdi key={iban} className={cn("block font-semibold tabular-nums", others && known.has(plainIban(iban)) && "font-normal")}>{ibanInFours(iban)}</bdi>);
}

/** An earlier invoice that already has the account. */
export function Since({ source, className }: { source: Compared["since"]; className?: string }) {
  return source && <bdi className={cn("text-muted-foreground", className)}>{tr("answer-iban-since", {
    number: source.number || tr("postman-no-number"), date: source.date ? formatTemporal(source.date) : "",
  })}</bdi>;
}

/**
 * The earlier and the present account side by side. `help` says what to do about it, with the VAT ID the public list is searched by.
 * `verified` is the tick an approval needs.
 */
export function ChangedAccount({ item, account: { ibans, before, since }, help, verified }: {
  item: ReceivedDocument; account: AccountChange; help?: { vatId?: string }; verified?: { checked: boolean; set: (checked: boolean) => void };
}) {
  const messages = item.warnings.flatMap(warning => warning.kind?.ProviderWarning?.code === Code.IbanChanged ? warning.kind.ProviderWarning.message || [] : []);
  return <section className="grid min-w-0 gap-3 rounded-md border-2 border-destructive-text p-3">
    <h3 className="flex items-center gap-2 font-semibold text-destructive-text"><TriangleAlert aria-hidden className="size-4 shrink-0" />{tr("answer-iban-changed")}</h3>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="min-w-0">
        <p className="text-muted-foreground">{tr("answer-iban-before")}</p>
        {before ? <>
          <Ibans ibans={before.ibans} />
          <p className="text-muted-foreground"><bdi>{tr("answer-iban-source", {
            number: before.number || tr("postman-no-number"), date: before.date ? formatTemporal(before.date) : "",
          })}</bdi></p>
        </> : <p>{tr("answer-iban-not-ours")}</p>}
      </div>
      <div className="min-w-0">
        <p className="text-muted-foreground">{tr("answer-iban-now")}</p>
        {ibans.length > 0 ? <Ibans ibans={ibans} others={before?.ibans} /> : <p>{tr("answer-iban-none")}</p>}
        <Since source={since} className="block" />
      </div>
    </div>
    {!before && messages.map((message, index) => <p key={index} className="whitespace-pre-wrap">{tr("postman-message")} · <bdi>{message}</bdi></p>)}
    {help && <>
      <p>{tr("answer-iban-help")}</p>
      <div className="grid min-w-0 gap-1">
        <a className="inline-flex items-center gap-1 justify-self-start font-medium text-primary-text underline" href={accountList} target="_blank" rel="noreferrer">
          {tr("answer-iban-list")}<ExternalLink aria-hidden className="size-4" /></a>
        {help.vatId && <span className="flex flex-wrap items-center gap-2">{tr("received-read-vat-id")} <bdi className="font-medium select-all">{help.vatId}</bdi>
          <CopyButton text={help.vatId} label="answer-copy-short" /></span>}
      </div>
    </>}
    {verified && <Tick checked={verified.checked} onChange={verified.set} className="font-medium">{tr("answer-iban-verified")}</Tick>}
  </section>;
}

/** Our own invoices could not be read, so nobody knows whether the account changed. That stops no decision, an approval only needs the tick. */
export function UncomparedAccount({ error, retry, verified }: { error: string; retry: () => void; verified?: { checked: boolean; set: (checked: boolean) => void } }) {
  return <FeedbackAlert tone="warning" descriptionClassName="grid justify-items-start gap-2">
    <p className="font-medium">{tr("received-page-compare-failed")}</p>
    <p>{error}</p>
    <Button type="button" size="sm" variant="outline" onClick={retry}>{tr("postman-fetch-again")}</Button>
    {verified && <Tick checked={verified.checked} onChange={verified.set} className="font-medium">{tr("answer-iban-checked")}</Tick>}
  </FeedbackAlert>;
}

export function Tick({ checked, onChange, disabled, className, children }: {
  checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; className?: string; children: ReactNode;
}) {
  return <label className={cn("flex min-w-0 items-start gap-2", disabled ? "text-muted-foreground" : "cursor-pointer", className)}>
    <Checkbox className="mt-0.5" checked={checked} disabled={disabled} onCheckedChange={value => onChange(value === true)} />
    <span className="min-w-0">{children}</span>
  </label>;
}

/** What the person decides about: who wants how much, until when and where. It stands on top of every dialog. */
export function InvoiceFacts({ profile, item, account, since, children }: Compared & {
  profile: string; item: ReceivedDocument; children?: ReactNode;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const party = sideOf(item) === "customer" ? "received-read-customer" : "received-read-supplier";
  const isNew = (warning: ReceivedDocument["warnings"][number]) => warning.kind?.ProviderWarning?.code === Code.NewSupplier;
  // The changed account has its own block, and a rejection is already the state of the invoice.
  const warnings = item.warnings.filter(warning => !isNew(warning) && !warning.kind?.RejectedDocument
    && !(account && warning.kind?.ProviderWarning?.code === Code.IbanChanged));
  // One the program does not know speaks in the words of the postman. Its code stands with the data for support.
  const isUnknown = (warning: ReceivedDocument["warnings"][number]) => warning.kind?.ProviderWarning?.code === Code.Unknown;
  const unknown = warnings.filter(isUnknown), known = warnings.filter(warning => !isUnknown(warning));
  return <div className="grid min-w-0 gap-3">
    <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 rounded-md bg-muted p-3">
      <div className="min-w-0">
        <dt className="sr-only">{tr(party)}</dt>
        <dd className="font-semibold"><bdi>{item.supplier_name || item.sender_participant_id || tr("postman-no-supplier")}</bdi></dd>
        <dd>{tr(kindLabels[item.kind])} <bdi>{item.document_id || tr("postman-no-number")}</bdi></dd>
      </div>
      <div className="text-right">
        <dt className="sr-only">{tr("received-page-amount")}</dt>
        {item.total && <dd className="font-semibold whitespace-nowrap tabular-nums">{tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</dd>}
        {item.due_date && <dd className="whitespace-nowrap tabular-nums">{tr("received-due", { date: formatTemporal(item.due_date) })}</dd>}
      </div>
      {!account && item.ibans.length > 0 && <div className="col-span-2 min-w-0">
        <dt className="inline">IBAN</dt> <dd className="inline tabular-nums">{item.ibans.map(iban => <bdi key={iban} className="mr-3">{ibanInFours(iban)}</bdi>)}<Since source={since} className="block" /></dd>
      </div>}
    </dl>
    {account && children}
    {item.warnings.some(isNew) && <p className="flex items-start gap-2 rounded-md border border-warning-text bg-warning-surface p-3 text-warning-surface-foreground">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{tr("answer-new-supplier")}</p>}
    {known.length > 0 && <RecordWarnings profile={profile} warnings={known} />}
    {unknown.length > 0 && <RecordWarnings inline profile={profile} warnings={unknown} />}
  </div>;
}

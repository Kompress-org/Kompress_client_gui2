import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown, CircleCheck } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { amountOf } from "@/shared/utils/money";
import { cn } from "@/shared/utils/utils";
import { einvoicingApi, type Channel, type InvoicePage, type Issue, type PreparedInvoice } from "../api";
import { ConfirmationWarnings } from "../CheckFindings";
import type { ProblemKind } from "../postman/model";
import { ProblemNotice } from "../postman/ProblemNotice";
import { CustomerState, type Customer, type useCustomers } from "./customer";

/** Invoices newest first, page by page. Nothing is read until `read` is known. */
export function useInvoicePages<Item>(read?: (before: string) => Promise<InvoicePage<Item>>) {
  const [invoices, setInvoices] = useState<Item[]>([]);
  const [rights, setRights] = useState({ maySend: false, mayIssue: false });
  const [older, setOlder] = useState("0");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const shown = useRef(0);

  const load = useCallback(async (before = "0") => {
    const request = ++sequence.current;
    if (!read) return;
    setLoading(true); setError("");
    // Reloading keeps the pages already open, so the chosen invoice stays in place.
    const keep = before === "0" ? shown.current : 0;
    try {
      const rows: Item[] = [];
      let cursor = before;
      do {
        const page = await read(cursor);
        if (sequence.current !== request) return;
        setRights({ maySend: !!page.may_send, mayIssue: !!page.may_issue });
        rows.push(...page.invoices);
        cursor = page.next_before_id;
      } while (cursor !== "0" && rows.length < keep);
      shown.current = before === "0" ? rows.length : shown.current + rows.length;
      setInvoices(current => before === "0" ? rows : [...current, ...rows]);
      setOlder(cursor);
    } catch (cause) {
      if (sequence.current === request) setError(translateError(cause));
    } finally { if (sequence.current === request) setLoading(false); }
  }, [read]);
  useEffect(() => {
    shown.current = 0;
    setInvoices([]); setOlder("0");
    void load();
    return () => { sequence.current++; };
  }, [load]);
  return { invoices, older, loading, error, load, ...rights };
}

/** The invoices waiting for a person. Another `setup`, such as a new account, reads them again. */
export function usePreparedInvoices(profile: string, setup?: Channel) {
  return useInvoicePages(useMemo(() => profile && setup
    ? (before: string) => einvoicingApi.preparedInvoices(profile, before) : undefined, [profile, setup]));
}

export function invoiceSummary({ customer, total }: PreparedInvoice) {
  const amount = total && tr("postman-money", { amount: amountOf(total), currency: total.currency });
  return [customer, amount].filter(Boolean).join(" · ");
}

/** Send can not be taken back, so it first names the document, the customer and the total. */
export function sendConfirmation(invoice: PreparedInvoice, sandbox: boolean, template?: string, issues: Issue[] = []): ConfirmRequest {
  return {
    title: tr("postman-confirm-send", { number: invoice.number }),
    description: <>
      <bdi className="block font-medium text-foreground">{invoiceSummary(invoice)}</bdi>
      {tr(sandbox ? "postman-confirm-send-test" : "postman-confirm-send-help")}
      {!sandbox && <> {template ? tr("printed-send-template", { name: template }) : tr("printed-send-no-template")}</>}
      <ConfirmationWarnings issues={issues} />
    </>,
    confirmLabel: tr("einvoicing-send"),
  };
}

/** Says only what stands in the way. A customer who can receive gets a quiet mark beside the name. */
export function CustomerNote({ name, customer, sandbox }: { name: string; customer?: Customer; sandbox: boolean }) {
  if (!customer || customer.state === CustomerState.Reachable) return null;
  if (customer.state === CustomerState.Unknown) return <p className="whitespace-pre-line text-muted-foreground">
    <bdi>{customer.error || tr("postman-customer-unknown", { name })}</bdi>
  </p>;
  return <FeedbackAlert tone="warning">
    <bdi>{tr(customer.state === CustomerState.NotRegistered
      ? sandbox ? "postman-not-registered-test" : "postman-not-registered"
      : sandbox ? "postman-cannot-receive-test" : "postman-cannot-receive", { name })}</bdi>
  </FeedbackAlert>;
}

export function reachableText({ postman }: Customer) {
  return postman ? tr("postman-can-receive-via", { name: postman }) : tr("postman-can-receive");
}

export function PreparedLine({ invoice, customer, sandbox, open, disabled, onChoose, children }: {
  invoice: PreparedInvoice; customer?: Customer; sandbox: boolean; open: boolean; disabled: boolean; onChoose: () => void; children?: ReactNode;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const { total } = invoice;
  const reachable = customer?.state === CustomerState.Reachable && reachableText(customer);
  return <article className="col-span-full grid min-w-0 grid-cols-subgrid gap-y-2 py-2 text-sm [overflow-wrap:anywhere]">
    <button type="button" aria-expanded={open} disabled={disabled} onClick={onChoose}
      className="col-span-full grid min-w-0 grid-cols-subgrid items-center gap-y-1 rounded-md py-1 text-left hover:bg-accent focus-visible:outline-2">
      <span className="min-w-0">
        <bdi className="font-medium">{invoice.number || tr("postman-no-number")}</bdi>
        {invoice.source_profile && <bdi className="block text-xs text-muted-foreground">{invoice.source_profile}</bdi>}
      </span>
      <span className="flex min-w-0 items-center gap-1.5">
        <bdi className="min-w-0">{invoice.customer}</bdi>
        {reachable && <CircleCheck role="img" aria-label={reachable} className="size-4 shrink-0 text-green-800 dark:text-green-300">
          <title>{reachable}</title>
        </CircleCheck>}
      </span>
      <time dateTime={invoice.issue_date} className="whitespace-nowrap text-muted-foreground tabular-nums">{formatTemporal(invoice.issue_date)}</time>
      <span className="flex min-w-0 items-center justify-end gap-2">
        <span className="whitespace-nowrap tabular-nums">{total && tr("postman-money", { amount: amountOf(total), currency: total.currency })}</span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0", open && "rotate-180")} />
      </span>
    </button>
    <div className="col-span-full empty:hidden">
      {invoice.unreadable ? <FeedbackAlert tone="warning">{tr("postman-unreadable")}</FeedbackAlert>
        : <CustomerNote name={invoice.customer || invoice.recipient_participant_id} customer={customer} sandbox={sandbox} />}
    </div>
    {open && <div className="col-span-full grid min-w-0 grid-cols-1 gap-2 pb-2">{children}</div>}
  </article>;
}

/** `said` is the problem an answer to Send already shows. */
export function PreparedInvoices({ customers: { problem, customerOf }, sandbox, invoices, chosen, disabled, onChoose, said, openPostman, children }: {
  customers: ReturnType<typeof useCustomers>; sandbox: boolean; invoices: PreparedInvoice[]; chosen: string; disabled: boolean;
  onChoose: (record: string) => void; said?: ProblemKind; openPostman: () => void; children: ReactNode;
}) {
  return <>
    {problem && problem.kind !== said && <ProblemNotice problem={problem} openPostman={openPostman} />}
    <div className="@container min-w-0 rounded-lg border">
      <div className="grid min-w-0 grid-cols-2 gap-x-3 divide-y px-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_max-content_max-content]">
        {invoices.map(invoice => <PreparedLine key={invoice.record_id} invoice={invoice} disabled={disabled}
          customer={customerOf(invoice.recipient_participant_id)} sandbox={sandbox}
          open={chosen === invoice.record_id}
          onChoose={() => onChoose(chosen === invoice.record_id ? "" : invoice.record_id)}>{children}</PreparedLine>)}
      </div>
    </div>
  </>;
}

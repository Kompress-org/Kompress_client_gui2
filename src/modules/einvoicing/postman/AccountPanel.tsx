import { useState } from "react";
import { translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { amountOf, type Money } from "@/shared/utils/money";
import { accountTarget, ProviderCapability, type Channel } from "./model";

export const Section = { Credit: 1, Movements: 2, Monthly: 3, Notifications: 4 } as const;
type Section = typeof Section[keyof typeof Section];
const labels: Record<Section, string> = { 1: "Credit", 2: "Credit movements", 3: "Monthly usage", 4: "Notifications" };

export type Amount = { value: { Money: Money } | { MissingCurrency: string } | { MissingCurrencyCents: string } };
type Entry = {
  at: string | null; title: string | null; message: string | null; state: string | null;
  price: Amount | null; balance: Amount | null; amount: Amount | null;
  threshold: number | null; month: string | null; count: number | null; sent: number | null;
  received: number | null; remaining: number | null; used: number | null;
  low_credit: boolean | null; exhausted: boolean | null;
};
type Page = {
  entries: Entry[]; incomplete: boolean; has_more: boolean;
  last_submission_balance: Amount | null; last_submitted_at: string | null;
};

function read(channel: Channel, section: Section) {
  return invoke<Page>("einvoicing_account_page", { account: accountTarget(channel), section });
}

export function displayAmount({ value }: Amount) {
  if ("Money" in value) return amountOf(value.Money) + " " + value.Money.currency;
  const literal = "MissingCurrency" in value ? value.MissingCurrency : value.MissingCurrencyCents + " cents";
  return literal + " (iPoštár did not state the currency)";
}

export function creditAdvice(entry?: Pick<Entry, "low_credit" | "exhausted">) {
  if (entry?.exhausted) return "Credit has run out. Top up before sending.";
  if (entry?.low_credit) return "Credit is low. Check your balance before sending.";
  return "";
}

export async function beforeSending(channel: Channel): Promise<string> {
  if (!channel.capabilities?.includes(ProviderCapability.Credit)) return "";
  try {
    const page = await read(channel, Section.Credit);
    const account = page.entries[0];
    const advice = creditAdvice(account);
    if (advice || account?.low_credit != null || account?.exhausted != null) return advice;
    if (channel.capabilities.includes(ProviderCapability.Notifications)) {
      const latest = (await read(channel, Section.Notifications)).entries[0];
      if (latest?.at && creditAdvice(latest)) {
        return "Postman notice (" + formatLocalDateTime(latest.at) + ") · " + creditAdvice(latest);
      }
    }
    return "";
  } catch (cause) { return translateError(cause); }
}

export function refusalAdvice(status?: number) {
  if (status === 402) return "The last send failed because credit ran out. Check your balance before sending again.";
  if (status === 403) return "The postman denied the last send. Check the key’s permissions, plan and credit.";
  return "";
}

function EntryDetails({ entry }: { entry: Entry }) {
  const advice = creditAdvice(entry);
  return <li className="grid min-w-0 gap-1 py-2 [overflow-wrap:anywhere]">
    {entry.at && <span className="text-muted-foreground">{formatLocalDateTime(entry.at)}</span>}
    {entry.title && <strong><bdi>{entry.title}</bdi></strong>}
    {entry.message && <p className="whitespace-pre-wrap"><bdi>{entry.message}</bdi></p>}
    {entry.state && <p>State · <bdi>{entry.state}</bdi></p>}
    {entry.month && <p>Month · {entry.month}</p>}
    {entry.price && <p>Per document · {displayAmount(entry.price)}</p>}
    {entry.balance && <p>Credit left · {displayAmount(entry.balance)}</p>}
    {entry.amount && <p>Amount · {displayAmount(entry.amount)}</p>}
    {entry.count != null && <p>Documents · {entry.count}</p>}
    {entry.sent != null && <p>Sent · {entry.sent}</p>}
    {entry.received != null && <p>Received · {entry.received}</p>}
    {entry.used != null && <p>Used · {entry.used}</p>}
    {entry.remaining != null && <p>Remaining · {entry.remaining}</p>}
    {entry.threshold != null && <p>Warning threshold · {entry.threshold}%</p>}
    {advice && <FeedbackAlert tone="warning">{advice}</FeedbackAlert>}
  </li>;
}

export function AccountPanel({ channel, section, manager = false }: { channel: Channel; section: Section; manager?: boolean }) {
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pct, setPct] = useState("");
  const [busy, setBusy] = useState(false);
  async function load(change = false) {
    if (busy) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      if (change) {
        await invoke("einvoicing_set_threshold", { account: accountTarget(channel), pct: Number(pct) });
        setNotice("Threshold saved at the postman.");
        setPage(undefined);
      }
      const result = await read(channel, section);
      setPage(result);
      setPct(String(result.entries[0]?.threshold ?? ""));
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return <details className="min-w-0 text-sm" onToggle={event => {
    if (event.currentTarget.open && !page) void load();
  }}>
    <summary className="cursor-pointer font-medium">{labels[section]}</summary>
    {busy && <p>Contacting the postman…</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {notice && <FeedbackAlert tone="success">{notice}</FeedbackAlert>}
    {page?.last_submission_balance && page.last_submitted_at && <p className="py-1 [overflow-wrap:anywhere]">
      Credit at last reported send ({formatLocalDateTime(page.last_submitted_at)}) · {displayAmount(page.last_submission_balance)}
    </p>}
    {page?.incomplete && <p>Some details could not be read.</p>}
    {page?.has_more && <p>Only the first page is shown. Open your postman account for more entries.</p>}
    {page && !page.incomplete && !page.has_more && !page.entries.length && <p>No entries.</p>}
    <ul className="max-h-80 divide-y overflow-auto">
      {page?.entries.map((entry, index) => <EntryDetails key={index} entry={entry} />)}
    </ul>
    <div className="flex flex-wrap items-end gap-2 py-1">
      {manager && section === Section.Credit && page && <>
        <label className="grid min-w-0 gap-1">Warning threshold (%)
          <Input className="w-24" inputMode="numeric" value={pct} onChange={event => setPct(event.target.value)} disabled={busy} />
        </label>
        <Button size="sm" disabled={busy || !/^\d{1,3}$/.test(pct) || Number(pct) > 100 || Number(pct) === page.entries[0]?.threshold}
          onClick={() => load(true)}>Save at postman</Button>
      </>}
      <Button variant="outline" size="sm" disabled={busy} onClick={() => load()}>Refresh</Button>
    </div>
  </details>;
}

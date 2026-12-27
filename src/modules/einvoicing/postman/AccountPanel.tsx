import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { amountOf, type Money } from "@/shared/utils/money";
import { accountTarget, ProviderCapability, type Channel } from "./model";

export const Section = { Credit: 1, Movements: 2, Monthly: 3, Notifications: 4 } as const;
type Section = typeof Section[keyof typeof Section];
const labels: Record<Section, string> = { 1: "postman-credit", 2: "postman-movements", 3: "postman-monthly", 4: "postman-notifications" };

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
  if ("Money" in value) return tr("postman-money", { amount: amountOf(value.Money), currency: value.Money.currency });
  const amount = "MissingCurrency" in value ? value.MissingCurrency
    : tr("postman-cents", { count: Number(value.MissingCurrencyCents), value: value.MissingCurrencyCents });
  return tr("postman-currency-missing", { amount });
}

export function creditAdvice(entry?: Pick<Entry, "low_credit" | "exhausted">) {
  if (entry?.exhausted) return tr("postman-exhausted");
  if (entry?.low_credit) return tr("postman-low");
  return "";
}

export async function beforeSending(channel: Channel): Promise<string> {
  if (!channel.account?.may_read_account || !channel.capabilities?.includes(ProviderCapability.Credit)) return "";
  try {
    const page = await read(channel, Section.Credit);
    const account = page.entries[0];
    const advice = creditAdvice(account);
    if (advice || account?.low_credit != null || account?.exhausted != null) return advice;
    if (channel.capabilities.includes(ProviderCapability.Notifications)) {
      const latest = (await read(channel, Section.Notifications)).entries[0];
      if (latest?.at && creditAdvice(latest)) {
        return tr("postman-notice", { date: formatLocalDateTime(latest.at, "minute"), advice: creditAdvice(latest) });
      }
    }
    return "";
  } catch (cause) { return translateError(cause); }
}

export function refusalAdvice(status?: number) {
  if (status === 402) return tr("postman-last-credit");
  if (status === 403) return tr("postman-last-denied");
  return "";
}

function EntryDetails({ entry }: { entry: Entry }) {
  const advice = creditAdvice(entry);
  return <li className="grid min-w-0 gap-1 py-2 [overflow-wrap:anywhere]">
    {entry.at && <span className="text-muted-foreground">{formatLocalDateTime(entry.at, "minute")}</span>}
    {(entry.title || entry.message || entry.state) && <span className="text-xs text-muted-foreground">{tr("postman-message")}</span>}
    {entry.title && <strong><bdi>{entry.title}</bdi></strong>}
    {entry.message && <p className="whitespace-pre-wrap"><bdi>{entry.message}</bdi></p>}
    {entry.state && <p><bdi>{tr("postman-state", { state: entry.state })}</bdi></p>}
    {entry.month && <p>{tr("postman-month", { month: entry.month })}</p>}
    {entry.price && <p>{tr("postman-per-document", { amount: displayAmount(entry.price) })}</p>}
    {entry.balance && <p>{tr("postman-balance", { amount: displayAmount(entry.balance) })}</p>}
    {entry.amount && <p>{tr("postman-amount", { amount: displayAmount(entry.amount) })}</p>}
    {entry.count != null && <p>{tr("postman-documents", { count: entry.count })}</p>}
    {entry.sent != null && <p>{tr("postman-sent-count", { count: entry.sent })}</p>}
    {entry.received != null && <p>{tr("postman-received-count", { count: entry.received })}</p>}
    {entry.used != null && <p>{tr("postman-used", { count: entry.used })}</p>}
    {entry.remaining != null && <p>{tr("postman-remaining", { count: entry.remaining })}</p>}
    {entry.threshold != null && <p>{tr("postman-threshold", { percent: entry.threshold })}</p>}
    {advice && <FeedbackAlert tone="warning">{advice}</FeedbackAlert>}
  </li>;
}

export function AccountPanels({ channel, manager }: { channel: Channel; manager: boolean }) {
  const [opened, setOpened] = useState<Section[]>([]);
  const [refresh, setRefresh] = useState(0);
  const sections: Section[] = [];
  if (channel.capabilities?.includes(ProviderCapability.Credit)) sections.push(Section.Credit, Section.Movements, Section.Monthly);
  if (channel.capabilities?.includes(ProviderCapability.Notifications)) sections.push(Section.Notifications);
  return <>
    {sections.map(section => <AccountPanel key={section} channel={channel} section={section} manager={manager}
      refresh={refresh} open={opened.includes(section)} toggle={open => setOpened(previous => {
        const others = previous.filter(value => value !== section);
        return open ? [...others, section] : others;
      })} />)}
    {opened.length > 0 && <Button variant="outline" size="sm" className="self-start" onClick={() => setRefresh(previous => previous + 1)}>
      {tr("common-refresh")}
    </Button>}
  </>;
}

function AccountPanel({ channel, section, manager, refresh, open, toggle }: {
  channel: Channel; section: Section; manager: boolean; refresh: number; open: boolean; toggle: (open: boolean) => void;
}) {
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
        setNotice(tr("postman-threshold-saved"));
        setPage(undefined);
      }
      const result = await read(channel, section);
      setPage(result);
      setPct(String(result.entries[0]?.threshold ?? ""));
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  const requested = useRef(-1);
  useEffect(() => {
    if (open && !busy && requested.current !== refresh) {
      requested.current = refresh;
      void load();
    }
  }, [open, refresh, busy]);
  return <details className="min-w-0 text-sm" onToggle={event => toggle(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">{tr(labels[section])}</summary>
    {busy && <p>{tr("postman-contacting")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {notice && <FeedbackAlert tone="success">{notice}</FeedbackAlert>}
    {page?.last_submission_balance && page.last_submitted_at && <p className="py-1 [overflow-wrap:anywhere]">
      {tr("postman-last-balance", { date: formatLocalDateTime(page.last_submitted_at, "minute"), amount: displayAmount(page.last_submission_balance) })}
    </p>}
    {page?.incomplete && <p>{tr("postman-incomplete")}</p>}
    {page?.has_more && <p>{tr("postman-first-page")}</p>}
    {page && !page.incomplete && !page.has_more && !page.entries.length && <p>{tr("postman-empty")}</p>}
    <ul className="max-h-80 divide-y overflow-auto">
      {page?.entries.map((entry, index) => <EntryDetails key={index} entry={entry} />)}
    </ul>
    <div className="flex flex-wrap items-end gap-2 py-1">
      {manager && section === Section.Credit && page && <>
        <label className="grid min-w-0 gap-1">{tr("postman-threshold-label")}
          <Input className="w-24" inputMode="numeric" value={pct} onChange={event => setPct(event.target.value)} disabled={busy} />
        </label>
        <Button size="sm" disabled={busy || !/^\d{1,3}$/.test(pct) || Number(pct) > 100 || Number(pct) === page.entries[0]?.threshold}
          onClick={() => load(true)}>{tr("postman-save-threshold")}</Button>
      </>}
    </div>
  </details>;
}

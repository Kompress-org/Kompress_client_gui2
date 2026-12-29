import { useEffect, useState, type ReactNode } from "react";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError, translateRefusal, translateSystemMessage } from "@/i18n";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { accountSelection, saveReviewedChannel } from "../confirmations";
import { Advanced } from "../Advanced";
import { PostmanName } from "../ChannelPicker";
import { einvoicingApi, type Format, type XmlMappingSummary } from "../api";
import type { SetupPreset, TablePreview } from "../presets";
import { ChannelEditor, ProviderHint, rejectionMessage } from "./ChannelEditor";
import { SandboxInbox } from "./SandboxInbox";
import { CreditThreshold } from "./CreditThreshold";
import { knownProvider, Protocol, ProviderCapability, ProviderEnvironment, type Account, type Channel, type ChannelTest, type Provider } from "./model";
import { activeChannels, canTestChannel, Change, currentChannel } from "./setup";

export type Setup = {
  profile: string; channels: Channel[]; formats: Format[]; mappings: XmlMappingSummary[]; providers: Provider[];
  presets: SetupPreset[]; showInvoices: (name: string) => void;
  report?: { name: string; test: ChannelTest }; verified: (name: string, test: ChannelTest) => void;
};

type Settings = Setup & {
  current: () => boolean; saved: () => Promise<void>; advanced: ReactNode;
  prepare: (preview: TablePreview, progress: (label: string) => void, valid: () => boolean) => Promise<void>;
};

function Identity({ channel, providers, test }: { channel: Channel; providers: Provider[]; test?: ChannelTest }) {
  const provider = knownProvider(providers, channel);
  const name = provider ? translateSystemMessage(provider.name) : channel.protocol === Protocol.Ipostar ? "iPoštár" : "SAPI-SK";
  return <div className="flex flex-wrap items-center gap-2">
    <PostmanName name={channel.name} channel={channel} environment={test?.environment || undefined} />
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      {name.toLowerCase() !== channel.name.toLowerCase() && name}
      <ProviderHint provider={provider} />
    </span>
  </div>;
}

export function ChannelSettings({ current, prepare, saved, advanced, report, verified, ...setup }: Settings) {
  const { profile, channels, providers, showInvoices } = setup;
  const admin = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const channel = currentChannel(channels);
  const [expanded, setExpanded] = useState(false);
  const [history, setHistory] = useState(() => new Map<string, Account>());
  const [historyError, setHistoryError] = useState("");
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    setHistoryError("");
    void einvoicingApi.einvoicingChannels(profile, true).then(items => {
      if (!active) return;
      const totals = new Map<string, Account>();
      for (const item of items) if (item.account) totals.set(item.account.id, item.account);
      setHistory(totals);
    }).catch(cause => { if (active) setHistoryError(translateError(cause)); });
    return () => { active = false; };
  }, [expanded, profile, channels]);
  const previous = channels.filter(item => item !== channel && (item.endpoint || item.account?.until));
  const confirm = useConfirm();
  const [editor, setEditor] = useState<Change>();
  const [sandbox, setSandbox] = useState<Channel>();
  const [needsId, setNeedsId] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const test = report && channel && report.name === channel.name && report.test.participant_id === channel.participant_id
    && (!channel.account?.environment || channel.account.environment === report.test.environment)
    ? report.test : undefined;
  const activated = !!channel?.account?.activated;
  const mode = !channel && editor !== Change.GoLive ? Change.Connect : editor ?? (activated ? Change.GoLive : undefined);
  const live = mode === Change.GoLive ? sandbox ?? channel : undefined;
  const guard = useActionGuard(profile, admin, accountSelection(channels), mode, live?.account?.id, needsId);

  /** A refusal may have shown the server that a sandbox account now sends for real. The page then offers that step. */
  async function offerGoLive(refused: Channel) {
    const { account } = refused;
    if (account?.environment !== ProviderEnvironment.Sandbox || account.activated) return;
    const items = await einvoicingApi.einvoicingChannels(profile).catch((): Channel[] => []);
    if (!current() || !items.some(item => item.account?.id === account.id && item.account.activated)) return;
    await saved().then(() => edit(Change.GoLive, refused), () => {});
  }

  function run(label: string, work: (valid: () => boolean) => Promise<void>, asked?: Channel) {
    return guard(async unchanged => {
      const valid = () => unchanged() && current();
      if (!valid()) return;
      setStatus(tr(label));
      try { await work(valid); }
      catch (cause) {
        if (!current()) return;
        setError(translateRefusal(cause));
        if (asked) await offerGoLive(asked);
      }
      finally { if (current()) setStatus(""); }
    });
  }

  function probe(target: Channel, show: boolean) {
    return run("postman-testing", async valid => {
      setError("");
      setShowReport(false);
      const result = await einvoicingApi.einvoicingTestChannel(profile, target.name);
      if (!valid()) return;
      verified(target.name, result);
      setShowReport(show);
    }, target);
  }

  useEffect(() => {
    if (admin && channel?.protocol === Protocol.Ipostar && !activated && !test) void probe(channel, false);
  }, [admin, channel]);

  function edit(next?: Change, from?: Channel) {
    setError("");
    setShowReport(false);
    setNeedsId(false);
    setEditor(next);
    setSandbox(from);
  }

  function submit(draft: Channel, change: Change, preview?: TablePreview) {
    const label = change === Change.Rename ? "common-saving" : "postman-connecting";
    const asked = change === Change.ChangeKey || change === Change.UseAgain ? draft : undefined;
    void run("msg-working", async valid => {
      const switching = activeChannels(channels).some(item => item.account?.id !== draft.account?.id);
      const response = await saveReviewedChannel(draft, change, channels, providers, {
        current, reviewed: valid, put: einvoicingApi.einvoicingPutChannel, confirm,
        preset: preview?.state.kind === "missing" ? preview.preset : undefined,
        prepare: async () => {
          setError("");
          setShowReport(false);
          if (preview) await prepare(preview, setStatus, valid);
          if (valid()) setStatus(tr(switching ? "postman-switching" : label));
        },
      });
      if (!response || !current()) return;
      if ("ParticipantRequired" in response) return setNeedsId(true);
      if ("Rejected" in response) {
        setError(rejectionMessage(response.Rejected.reason, switching ? channel?.name : undefined));
        if (asked) await offerGoLive(asked);
        return;
      }
      if (!("Saved" in response)) throw new Error(tr("postman-changed"));
      const result = response.Saved.test ?? test;
      if (result) verified(response.Saved.channel.name, result);
      await saved();
      if (current()) edit();
    }, asked);
  }

  const form = admin && mode && <ChannelEditor {...setup} key={`${mode} ${(live ?? channel)?.account?.id ?? ""}`} mode={mode}
    saved={mode === Change.Connect ? undefined : live ?? channel} needsId={needsId} advanced={advanced}
    status={status} submit={submit} cancel={editor && live?.account?.id !== channel?.account?.id ? () => edit() : undefined} />;

  return <section className="grid min-w-0 grid-cols-1 gap-3 text-sm [overflow-wrap:anywhere]">
    {activeChannels(channels).length > 1 && <FeedbackAlert tone="warning">{tr("postman-choose")}</FeedbackAlert>}
    <Card className="min-w-0 gap-3 p-4">
      {channel && <>
        <Identity channel={channel} providers={providers} test={test} />
        {test && <bdi>{[test.company_name, test.company_id].filter(Boolean).join(" · ")}</bdi>}
        {channel.participant_id && <bdi>{tr("einvoicing-participant")} {channel.participant_id}</bdi>}
        {admin && !mode && channel.account?.may_read_account && channel.capabilities?.includes(ProviderCapability.Credit) &&
          <CreditThreshold key={channel.account.id} channel={channel} />}
        {!mode && <SandboxInbox key={channel.account?.id} channel={channel} manager={admin} />}
        {admin && !mode && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!!status} onClick={() => edit(Change.Rename)}>{tr("postman-rename")}</Button>
          <Button size="sm" variant="outline" disabled={!!status} onClick={() => edit(Change.ChangeKey)}>{tr("postman-change-key")}</Button>
          <Button size="sm" variant="outline" disabled={!!status} onClick={() => probe(channel, true)}>{tr("einvoicing-test")}</Button>
          <Button size="sm" disabled={!!status} onClick={() => edit(Change.Connect)}>{tr("postman-switch")}</Button>
        </div>}
      </>}
      {!channel && !admin && <p>{tr("postman-disconnected")}</p>}
      {live && <FeedbackAlert tone="warning">{tr("postman-go-live-help", { name: live.name })}</FeedbackAlert>}
      {form}
      {admin && activated && mode === Change.GoLive && <Button size="sm" variant="outline" className="justify-self-start" disabled={!!status}
        onClick={() => edit(Change.Connect)}>{tr("postman-switch")}</Button>}
      {!form && status && <LoadingStatus label={status} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {test && (showReport || !test.inbox_readable) && <FeedbackAlert tone={test.inbox_readable ? "success" : "warning"}>
        {tr(test.inbox_readable ? "postman-inbox-readable" : "postman-inbox-limited")}
      </FeedbackAlert>}
      {advanced && mode !== Change.Connect && <Advanced>{advanced}</Advanced>}
    </Card>
    {previous.length > 0 && <details onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">{tr("postman-previous", { count: previous.length })}</summary>
      {historyError && <ErrorAlert>{historyError}</ErrorAlert>}
      <div className="mt-2 divide-y rounded-md border">
        {previous.map(item => {
          const totals = item.account ? history.get(item.account.id) : undefined;
          return <div key={item.name} className="flex flex-wrap items-center gap-2 p-3">
            <div className="mr-auto grid gap-1">
              <Identity channel={item} providers={providers} />
              {totals?.first_document && <span>{tr("postman-first", { date: formatLocalDateTime(totals.first_document, "minute") })}</span>}
              {item.account?.until && <span>{tr("postman-until", { date: formatLocalDateTime(item.account.until, "minute") })}</span>}
              {totals?.sent != null && totals.received != null &&
                <span>{tr("postman-counts", { sent: totals.sent, received: totals.received })}</span>}
            </div>
            <Button size="sm" variant="outline" onClick={() => showInvoices(item.name)}>{tr("postman-invoices")}</Button>
            {admin && canTestChannel(item) && !item.account?.activated && <Button size="sm" variant="outline" disabled={!!status}
              onClick={() => submit(item, Change.UseAgain)}>{tr("postman-reuse")}</Button>}
            {admin && item.account?.activated && <Button size="sm" variant="outline" disabled={!!status}
              onClick={() => edit(Change.GoLive, item)}>{tr("postman-go-live")}</Button>}
          </div>;
        })}
      </div>
    </details>}
  </section>;
}

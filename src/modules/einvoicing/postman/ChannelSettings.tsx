import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Ellipsis } from "lucide-react";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Switch } from "@/shared/ui/switch";
import { Advanced } from "../Advanced";
import { disableChannelConfirmation } from "../confirmations";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { einvoicingApi, type Format, type XmlMappingSummary } from "../api";
import { ChannelEditor, Editor, ProviderHint } from "./ChannelEditor";
import {
  discovering, emptyChannel, environmentLabels, knownProvider, Protocol, ProviderEnvironment,
  type Channel, type Provider,
} from "./model";
import {
  canTestChannel, changeKey, connectChannel, sameTestTarget, saveChannel, testConnection, type ChannelActions, type TestedChannel,
} from "./setup";

export type Setup = {
  profile: string; channels: Channel[]; formats: Format[]; mappings: XmlMappingSummary[]; providers: Provider[];
  updateChannel: (name: string, saved?: Channel) => void;
};

type Settings = Setup & { current: () => boolean };

export function ChannelSettings(props: Settings) {
  const { profile, channels, formats, mappings } = props;
  const admin = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const [adding, setAdding] = useState<Channel>();
  const [created, setCreated] = useState<TestedChannel>();

  function finish(tested?: TestedChannel) {
    setCreated(tested);
    setAdding(undefined);
  }

  return <section className="grid min-w-0 grid-cols-1 gap-3">
    {channels.map(channel => <ChannelCard key={channel.name} {...props} channel={channel} admin={admin}
      initial={created && sameTestTarget(created.channel, channel) ? created : undefined} />)}
    {admin && <Advanced>
      {channels.filter(item => item.endpoint).map(item => <div key={item.name} className="text-sm [overflow-wrap:anywhere]">
        <strong>{item.name}</strong> · {item.endpoint}
        {!item.layouts.length && <p className="text-muted-foreground">{item.format} · {item.mapping}</p>}
      </div>)}
      {adding ? <ChannelCard {...props} channel={adding} admin finish={finish} /> :
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">{tr("postman-custom-help")}</p>
          <Button size="sm" onClick={() => setAdding(emptyChannel(profile, formats, mappings))}>
            {tr("einvoicing-channel-add")}
          </Button>
        </div>}
    </Advanced>}
  </section>;
}

type CardProps = Settings & {
  channel: Channel; admin: boolean; initial?: TestedChannel;
  finish?: (tested?: TestedChannel) => void;
};

function ChannelCard({ channel, admin, initial, finish, current: sessionCurrent, updateChannel, ...setup }: CardProps) {
  const { profile, providers } = setup;
  const { name } = channel;
  const confirm = useConfirm();
  const provider = knownProvider(providers, channel);
  const native = channel.protocol === Protocol.Ipostar;
  const configured = canTestChannel(channel);
  const [editor, setEditor] = useState<Editor | undefined>(finish ? Editor.Add : !configured ? Editor.Connect :
    initial && discovering(channel) ? Editor.Participant : undefined);
  const [tested, setTested] = useState(initial);
  const [activating, setActivating] = useState(!!initial);
  const [showReport, setShowReport] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const result = tested && sameTestTarget(tested.channel, channel) ? tested.result : undefined;
  const guardToggle = useGuardedAction(profile, channel, admin, result, editor, status);
  const mounted = useRef(false);
  const running = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function current() {
    return mounted.current && sessionCurrent() && channel.profile_name === profile;
  }
  const actions: ChannelActions = {
    current,
    put: einvoicingApi.einvoicingPutChannel,
    test: einvoicingApi.einvoicingTestChannel,
  };

  async function run(label: string, work: () => Promise<void>) {
    if (running.current || !current()) return;
    running.current = true;
    setStatus(tr(label));
    setError("");
    setShowReport(false);
    try { await work(); }
    catch (cause) { if (current()) setError(translateError(cause)); }
    finally {
      running.current = false;
      if (mounted.current) setStatus("");
    }
  }

  function test(report: boolean) {
    return run("postman-testing", async () => {
      setTested(undefined);
      const checked = await testConnection(channel, actions);
      if (!current()) return;
      if (!checked) return setError(tr("postman-changed"));
      setTested(checked);
      setShowReport(report);
      setEditor(discovering(channel) && !checked.result.participant_id ? Editor.Participant : undefined);
    });
  }

  useEffect(() => {
    // Channel lists omit the company and environment. Refresh them without caching account data on disk.
    if (admin && !finish && !initial && native && configured && !discovering(channel)) void test(false);
  }, []);

  function submit(draft: Channel, connect: boolean) {
    return run(connect ? "postman-connecting" : "common-saving", async () => {
      const saved = editor === Editor.Key ? await changeKey(draft, channel, result, actions)
        : connect ? await connectChannel(draft, actions) : await saveChannel(draft, actions, tested);
      if (!current()) return;
      if (!saved) return setError(tr("postman-changed"));
      const checked = saved.result ? { channel: saved.channel, result: saved.result } : undefined;
      updateChannel(saved.channel.name, saved.channel);
      if (finish) return finish(checked);
      setTested(checked);
      if (connect) setActivating(!!checked && saved.channel.disabled);
      setShowReport(connect && !!checked);
      setEditor(!canTestChannel(saved.channel) ? Editor.Connect : checked && discovering(saved.channel) ? Editor.Participant : undefined);
    });
  }

  async function toggle(enable: boolean) {
    if (!current() || running.current || !admin || enable !== channel.disabled) return;
    if (enable && native && !result) return;
    const review = !enable ? disableChannelConfirmation(channel) : result?.environment === ProviderEnvironment.Production ? {
      title: tr("postman-live-title"),
      description: tr("postman-live-confirm", { company: result.company_name || result.company_id, id: channel.participant_id }),
      confirmLabel: tr("postman-turn-on"),
    } : null;
    await guardToggle(review, () => run("common-saving", async () => {
      const saved = await saveChannel({ ...channel, disabled: !enable }, actions);
      if (!current()) return;
      if (!saved) return setError(tr("postman-changed"));
      updateChannel(name, saved.channel);
      setTested(result ? { channel: saved.channel, result } : undefined);
      setActivating(false);
    }));
  }

  async function deleteChannel() {
    if (!current() || !await confirm({
      title: tr("postman-delete-title", { name }),
      description: tr("postman-delete-description", { profile }),
      children: <div className="space-y-2 text-sm">
        <p>{tr("postman-delete-preset", { setups: tr("einvoicing-presets") })}</p>
        <p>{tr("postman-delete-history")}</p>
      </div>,
      confirmLabel: tr("einvoicing-channel-delete"),
      destructive: true,
    })) return;
    void run("msg-deleting", async () => {
      await einvoicingApi.einvoicingDeleteChannel(profile, name);
      if (current()) updateChannel(name);
    });
  }

  function edit(mode?: Editor) {
    if (status) return;
    setError("");
    if (editor === Editor.Participant) setTested(undefined);
    setEditor(mode ?? (configured ? undefined : Editor.Connect));
  }
  const form = admin && editor && <ChannelEditor {...setup} mode={editor} saved={channel} key={editor}
    status={status} error={error} submit={submit} cancel={() => finish ? finish() : edit()} />;
  if (finish) return form;
  const online = configured && !discovering(channel);
  const label = tr(channel.disabled ? "postman-disabled" : "postman-enabled");
  const pendingId = result?.participant_id;
  return <Card className="min-w-0 gap-3 p-4 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-3">
      <div className="grid min-w-0 flex-1 basis-48 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <bdi className="font-semibold">{name}</bdi>
          {channel.endpoint && editor !== Editor.Connect && <span className="inline-flex items-center gap-1 text-muted-foreground">
            {provider?.name ?? (native ? "iPoštár" : "SAPI-SK")}<ProviderHint provider={provider} />
          </span>}
          {result && result.environment !== ProviderEnvironment.Unspecified &&
            <Badge variant={result.environment === ProviderEnvironment.Sandbox ? "secondary" : "default"}>
              {tr(environmentLabels[result.environment])}
            </Badge>}
        </div>
        {result && <bdi>{[result.company_name, result.company_id].filter(Boolean).join(" · ")}</bdi>}
        {channel.participant_id && <bdi>{tr("einvoicing-participant")} {channel.participant_id}</bdi>}
        {!online && <p className="text-warning-text">{tr("postman-disconnected")}</p>}
      </div>
      {online && !editor && (!admin ? <Badge variant="outline">{label}</Badge> :
        activating && result && channel.disabled ?
          <Button size="sm" disabled={!!status} onClick={() => toggle(true)}>{tr("postman-turn-on")}</Button> :
          <label className="flex items-center gap-2">
            {label}
            <Switch checked={!channel.disabled} disabled={!!status || (native && channel.disabled && !result)}
              onCheckedChange={toggle} aria-label={name} />
          </label>)}
      {admin && <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" disabled={!!status} aria-label={tr("postman-actions", { name })}><Ellipsis /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {configured && <DropdownMenuItem onSelect={() => edit(Editor.Key)}>{tr("postman-change-key")}</DropdownMenuItem>}
          <DropdownMenuItem disabled={!configured} onSelect={() => void test(true)}>{tr("einvoicing-test")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => edit(Editor.Edit)}>{tr("einvoicing-channel-edit")}</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => void deleteChannel()}>{tr("einvoicing-channel-delete")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>
    {!editor && status && <LoadingStatus label={status} />}
    {!editor && error && <ErrorAlert>{error}</ErrorAlert>}
    {admin && !editor && online && native && !result && !status &&
      <Button size="sm" variant="outline" className="self-start" onClick={() => void test(true)}>{tr("einvoicing-test")}</Button>}
    {admin && !editor && configured && discovering(channel) && !status &&
      <Button size="sm" className="self-start" onClick={() => submit({ ...channel, participant_id: pendingId || "" }, true)}>
        {pendingId ? tr("postman-use-id", { id: pendingId }) : tr("postman-connect")}
      </Button>}
    {admin && online && result && (showReport || (native && !result.inbox_readable)) &&
      <FeedbackAlert tone={native && !result.inbox_readable ? "warning" : "success"}>
        {native ? tr(result.inbox_readable ? "postman-inbox-readable" : "postman-inbox-limited")
          : tr(result.inbox_readable ? "einvoicing-test-inbox" : "einvoicing-test-ok", { seconds: String(result.token_seconds) })}
      </FeedbackAlert>}
    {editor === Editor.Connect || editor === Editor.Participant ? form : form && <Dialog open onOpenChange={open => { if (!open) edit(); }}>
      <DialogContent showCloseButton={!status} aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{tr(editor === Editor.Key ? "postman-change-key" : "einvoicing-channel-edit")} · {name}</DialogTitle></DialogHeader>
        {form}
      </DialogContent>
    </Dialog>}
  </Card>;
}

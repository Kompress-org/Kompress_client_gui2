import { useLayoutEffect, useRef, useState } from "react";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { einvoicingApi, type Format, type XmlMappingSummary } from "../api";
import {
  capabilityLabels, channelForSave, credentialFields, discovering, emptyChannel, environmentLabels,
  ipostarEndpoint, isPostman, knownProvider, Protocol, protocolCredentials, ProviderEnvironment, selectProvider,
  type Channel, type ChannelTest, type Provider,
} from "./model";
import { canTestChannel, connectionReadiness, sameTestTarget, saveChannel, storedCredential, testConnection, type ChannelReload } from "./setup";

const selectStyle = "h-9 min-w-0 rounded-md border border-input bg-background px-2";
type Setup = {
  profile: string; channels: Channel[]; formats: Format[]; mappings: XmlMappingSummary[]; providers: Provider[];
  busy: boolean; run: (work: () => Promise<void>) => Promise<void>; reload: ChannelReload;
};

function TestResult({ result, channel }: { result: ChannelTest; channel: Channel }) {
  const account = [result.company_name, result.company_id, result.participant_id].filter(Boolean).join(" · ");
  const discovery = discovering(channel);
  const limited = channel.protocol === Protocol.Ipostar && !discovery && !result.inbox_readable;
  return <FeedbackAlert className="basis-full" tone={limited || result.environment === ProviderEnvironment.Sandbox ? "warning" : "success"}>
    {channel.protocol === Protocol.SapiSk
      ? tr(result.inbox_readable ? "einvoicing-test-inbox" : "einvoicing-test-ok", { seconds: String(result.token_seconds) })
      : tr("postman-connected")}
    {account && <bdi>{account}</bdi>}
    {channel.protocol === Protocol.Ipostar && <span>
      {tr(discovery ? "postman-discovery" : limited ? "postman-inbox-limited" : "postman-inbox-readable")}
    </span>}
    {channel.protocol === Protocol.Ipostar && !result.participant_id && <span>{tr("postman-manual-participant")}</span>}
    {(channel.protocol === Protocol.Ipostar || result.environment !== ProviderEnvironment.Unspecified) &&
      <strong>{tr(environmentLabels[result.environment] ?? "postman-environment-unknown")}</strong>}
  </FeedbackAlert>;
}

export function ChannelSettings({ profile, channels, formats, mappings, providers, busy, run, reload }: Setup) {
  const admin = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const [editing, setEditing] = useState<Channel>();
  const [tested, setTested] = useState<{ channel: Channel; result: ChannelTest }>();
  const [session] = useState(() => {
    const { userId, serverId, role } = useAuth.getState();
    return { userId, serverId, role, endpoint: useConnection.getState().endpoint, generation: currentGeneration() };
  });
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function current() {
    const auth = useAuth.getState();
    return mounted.current && !isSwitching() && isCurrentGeneration(session.generation)
      && useWorkspace.getState().selectedProfile === profile && useConnection.getState().endpoint === session.endpoint
      && auth.authenticated && auth.userId === session.userId && auth.serverId === session.serverId
      && auth.role === session.role && canManage(auth.permissions, STRUCT_TABLE);
  }
  const actions = {
    current, reload, put: einvoicingApi.einvoicingPutChannel, test: einvoicingApi.einvoicingTestChannel,
    onSaved: () => { setEditing(undefined); setTested(undefined); }, onTested: setTested,
  };
  function change(work: () => Promise<void>) {
    if (!current()) return;
    void run(async () => {
      try { await work(); } catch (cause) { if (current()) throw cause; }
    });
  }

  return <section className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="mr-auto text-lg font-semibold">{tr("postman-title")}</h2>
      {admin && <>
        <Button size="sm" disabled={busy || !!editing}
          onClick={() => setEditing(emptyChannel(profile, Protocol.SapiSk, formats, mappings))}>{tr("einvoicing-channel-add")}</Button>
        <Button size="sm" variant="outline" disabled={busy || !!editing}
          onClick={() => setEditing(emptyChannel(profile, Protocol.HttpPost))}>{tr("postman-add-http")}</Button>
      </>}
    </div>
    <p className="text-sm text-muted-foreground">{tr("postman-help")}</p>
    {channels.map(item => {
      const provider = knownProvider(providers, item);
      const result = tested && sameTestTarget(tested.channel, item) ? tested.result : undefined;
      return <div key={item.name} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
        <div className="grid min-w-0 flex-1 basis-52 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <bdi className="break-all font-semibold">{item.name}</bdi>
            <Badge variant={item.disabled ? "outline" : "secondary"}>{tr(item.disabled ? "postman-disabled" : "postman-enabled")}</Badge>
            <span>{provider?.name ?? (item.protocol === Protocol.Ipostar ? "iPoštár" : item.protocol === Protocol.SapiSk ? "SAPI-SK" : "HTTP POST")}</span>
          </div>
          <span className="break-words">{[item.format, item.mapping, item.participant_id].filter(Boolean).join(" · ")}</span>
          {item.credit_note_mapping && <span className="break-words">{tr("postman-credits")} · {item.credit_note_format} · {item.credit_note_mapping}</span>}
          <span className="truncate text-xs text-muted-foreground">{item.endpoint}</span>
        </div>
        {admin && <div className="flex flex-wrap gap-2">
          {isPostman(item.protocol) && <Button size="sm" variant="outline" disabled={busy || !!editing || !canTestChannel(item)}
            onClick={() => change(() => { setTested(undefined); return testConnection(item, actions); })}>{tr("einvoicing-test")}</Button>}
          <Button size="sm" variant="outline" disabled={busy || !!editing}
            onClick={() => setEditing(item)}>{tr("einvoicing-channel-edit")}</Button>
          <Button size="sm" variant="outline" disabled={busy || !!editing} onClick={() => change(async () => {
            await einvoicingApi.einvoicingDeleteChannel(profile, item.name);
            if (!current()) return;
            setTested(undefined);
            await reload(undefined, current);
          })}>{tr("einvoicing-channel-delete")}</Button>
        </div>}
        {admin && result && <TestResult result={result} channel={item} />}
        {admin && result?.participant_id && discovering(item) && <Button size="sm" disabled={busy || !!editing}
          onClick={() => setEditing(item)}>{tr("postman-use-id", { id: result.participant_id })}</Button>}
      </div>;
    })}
    {admin && editing && <ChannelEditor saved={editing} channels={channels} formats={formats} mappings={mappings}
      discoveredId={tested && discovering(editing) && sameTestTarget(tested.channel, editing) ? tested.result.participant_id : undefined}
      providers={providers} busy={busy} save={(draft, test) => change(() => saveChannel(draft, test, actions))} cancel={() => setEditing(undefined)} />}
  </section>;
}

function ChannelEditor({ saved, channels, formats, mappings, providers, busy, save, cancel, discoveredId }:
  Pick<Setup, "channels" | "formats" | "mappings" | "providers" | "busy"> & {
    saved: Channel; discoveredId?: string; save: (channel: Channel, test: boolean) => void; cancel: () => void;
  }) {
  const [draft, setDraft] = useState<Channel>({ ...saved, participant_id: discoveredId || saved.participant_id, credentials: {} });
  const [headers, setHeaders] = useState(() => Object.keys(saved.headers).map(name => `${name}: `).join("\n"));
  const native = draft.protocol === Protocol.Ipostar;
  const postman = isPostman(draft.protocol);
  const provider = knownProvider(providers, draft);
  const fields = credentialFields(draft.protocol, provider);
  const { canSave, canSaveAndTest } = connectionReadiness(saved, draft, discoveredId);
  const duplicate = !saved.name && channels.some(item => item.name.toLowerCase() === draft.name.trim().toLowerCase());
  const ready = fields.length === protocolCredentials[draft.protocol].length &&
    !!draft.name.trim() && !duplicate && !!draft.mapping && !!draft.format;
  const submit = (test: boolean) => save(channelForSave(draft, headers), test);

  return <fieldset disabled={busy} className="grid min-w-0 gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
    <label className="grid min-w-0 gap-1">{tr("einvoicing-channel-name")}
      <Input value={draft.name} readOnly={!!saved.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
      {duplicate && <span className="text-destructive-text">{tr("postman-duplicate")}</span>}
    </label>
    {postman ? <label className="grid min-w-0 gap-1">{tr("einvoicing-provider")}
      <select className={selectStyle} value={provider?.name ?? ""} onChange={event => {
        const name = event.target.value;
        const choice = providers.find(item => item.name === name);
        if (name && !choice) return;
        setDraft(selectProvider(draft, choice));
        setHeaders("");
      }}>
        {providers.filter(item => item.protocol === Protocol.Ipostar).map(item =>
          <option key={item.name} value={item.name}>{item.name}</option>)}
        <optgroup label="SAPI-SK">
          {providers.filter(item => item.protocol === Protocol.SapiSk).map(item =>
            <option key={item.name} value={item.name}>{item.name}</option>)}
          <option value="">{tr("postman-custom-sapi")}</option>
        </optgroup>
      </select>
    </label> : <p className="self-center">{tr("einvoicing-protocol-http-post")}</p>}
    {provider && <div className="grid gap-2 sm:col-span-2">
      <p className="text-muted-foreground">{provider.description} <a className="underline" href={provider.documentation_url}
        target="_blank" rel="noreferrer">{tr("einvoicing-provider-docs")}</a></p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span>{tr("postman-supports")}</span>
        {provider.capabilities.map(value => capabilityLabels[value] &&
          <Badge key={value} variant="secondary">{tr(capabilityLabels[value])}</Badge>)}
      </div>
    </div>}
    <label className="grid min-w-0 gap-1">{tr("einvoicing-endpoint")}
      <Input value={native ? ipostarEndpoint : draft.endpoint} readOnly={native} onChange={event => {
        setDraft({ ...draft, endpoint: event.target.value, credentials: {}, disabled: postman || draft.disabled });
        setHeaders("");
      }} />
    </label>
    {postman && <label className="grid min-w-0 gap-1">{tr("einvoicing-participant")}
      <Input value={draft.participant_id} required={native && !draft.disabled} onChange={event =>
        setDraft({ ...draft, participant_id: event.target.value, disabled: native || draft.disabled })} />
      {native && <span className="text-xs text-muted-foreground">{tr("postman-participant-help")}</span>}
    </label>}
    {fields.map(name => <label key={name}
      className={native ? "grid min-w-0 gap-1 sm:col-span-2" : "grid min-w-0 gap-1"}>
      {native ? tr("postman-api-key") : name}
      <Input type={name === "client_id" ? "text" : "password"} autoComplete="off" spellCheck={false}
        placeholder={storedCredential(saved, draft, name, discoveredId) ? tr("einvoicing-credential-keep") : ""}
        value={draft.credentials[name] ?? ""} onChange={event =>
          setDraft({ ...draft, credentials: { ...draft.credentials, [name]: event.target.value } })} />
    </label>)}
    {(["invoice", "credit"] as const).map(kind => {
      const credit = kind === "credit";
      const format = credit ? "credit_note_format" : "format";
      const mapping = credit ? "credit_note_mapping" : "mapping";
      return <fieldset key={kind} className="grid min-w-0 gap-3 sm:col-span-2 sm:grid-cols-2">
        <legend className="mb-1 font-medium">{credit ? `${tr("postman-credits")} (${tr("postman-optional")})` : tr("postman-invoices")}</legend>
        <label className="grid min-w-0 gap-1">{tr("einvoicing-format")}
          <select className={selectStyle} value={draft[format]} onChange={e => setDraft({ ...draft, [format]: e.target.value })}>
            <option value="" />{formats.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1">{tr("einvoicing-mapping")}
          <select className={selectStyle} value={draft[mapping]} onChange={e => setDraft({ ...draft, [mapping]: e.target.value })}>
            <option value="" />{mappings.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
        </label>
        {credit && !!draft[format] !== !!draft[mapping] &&
          <p className="text-destructive-text sm:col-span-2">{tr("postman-credit-pair")}</p>}
      </fieldset>;
    })}
    {!native && <label className="grid gap-1 sm:col-span-2">{tr("einvoicing-headers")}
      <Textarea rows={3} value={headers} onChange={e => setHeaders(e.target.value)} />
    </label>}
    {postman && <div className="grid gap-1 sm:col-span-2">
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={!draft.disabled} disabled={discovering(draft)}
          onChange={event => setDraft({ ...draft, disabled: !event.target.checked })} />
        {tr("postman-enable")}
      </label>
      <p className="text-muted-foreground">{tr("postman-disable-help")}</p>
    </div>}
    <div className="flex flex-wrap gap-2 sm:col-span-2">
      <Button disabled={!ready || !canSave} onClick={() => submit(false)}>{tr("einvoicing-channel-save")}</Button>
      {postman && <Button variant="outline" disabled={!ready || !canSaveAndTest} onClick={() => submit(true)}>{tr("postman-save-test")}</Button>}
      <Button variant="outline" onClick={cancel}>{tr("einvoicing-channel-cancel")}</Button>
    </div>
  </fieldset>;
}

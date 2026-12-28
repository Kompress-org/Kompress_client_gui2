import { useId, useState } from "react";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { Advanced } from "../Advanced";
import type { Setup } from "./ChannelSettings";
import {
  canReuseSecrets, capabilityLabels, channelForSave, credentialFields, knownProvider, Protocol, protocolCredentials,
  selectProvider, type Channel, type Provider,
} from "./model";
import { canExchange, connectionReadiness, storedCredential } from "./setup";
import { channelEditConfirmation } from "../confirmations";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";

const selectStyle = "h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2";
export const Editor = { Connect: 1, Edit: 2, Add: 3, Key: 4, Participant: 5 } as const;
export type Editor = typeof Editor[keyof typeof Editor];

export function ProviderHint({ provider }: { provider?: Provider }) {
  if (!provider) return null;
  return <Hint label={tr("postman-supports")}>
    <p>{translateSystemMessage(provider.description)}</p>
    <div className="flex flex-wrap gap-1">
      {provider.capabilities.map(value => capabilityLabels[value] &&
        <Badge key={value} variant="secondary">{tr(capabilityLabels[value])}</Badge>)}
    </div>
    {provider.documentation_url && <a className="underline" href={provider.documentation_url}
      target="_blank" rel="noreferrer">{tr("einvoicing-provider-docs")}</a>}
  </Hint>;
}

type EditorProps = Pick<Setup, "channels" | "formats" | "mappings" | "providers"> & {
  mode: Editor; saved: Channel; status: string; error: string;
  submit: (channel: Channel, connect: boolean) => void | Promise<void>; cancel: () => void;
};

function headerLines(channel: Channel) {
  return Object.keys(channel.headers).map(name => `${name}: `).join("\n");
}

export function ChannelEditor({ mode, saved, channels, formats, mappings, providers, status, error, submit, cancel }: EditorProps) {
  const providerId = useId();
  const participantId = useId();
  const [original] = useState(saved);
  const [draft, setDraft] = useState<Channel>(() => {
    const initial = { ...saved, credentials: {}, disabled: mode !== Editor.Edit || !canExchange(saved) };
    return saved.endpoint ? initial : selectProvider(initial, providers.find(item => item.protocol === Protocol.Ipostar));
  });
  const [headers, setHeaders] = useState(() => headerLines(saved));
  const guard = useGuardedAction(saved, draft, headers, mode, status, channels);
  const native = draft.protocol === Protocol.Ipostar;
  const provider = knownProvider(providers, draft);
  const fields = credentialFields(draft.protocol, provider);
  const { canSave, canSaveAndTest } = connectionReadiness(saved, draft);
  const duplicate = !saved.name && channels.some(item => item.name.toLowerCase() === draft.name.trim().toLowerCase());
  const ready = fields.length === protocolCredentials[draft.protocol].length &&
    !!draft.name.trim() && !duplicate && !!draft.mapping && !!draft.format;
  const keyOnly = mode === Editor.Key;
  const manual = mode === Editor.Participant;
  const custom = mode === Editor.Add || mode === Editor.Edit;
  const connect = ready && canSaveAndTest && (!manual || !!draft.participant_id.trim())
    && (!keyOnly || fields.some(name => draft.credentials[name]?.trim()));
  function save(test: boolean) {
    if (status || (test ? !connect : !ready || !canSave)) return;
    const channel = channelForSave(test ? { ...draft, disabled: true } : draft, headers);
    void guard(channelEditConfirmation(saved, channel, keyOnly, test), () => submit(channel, test));
  }
  const participant = <div className="grid min-w-0 gap-1">
    <div className="flex items-center gap-1">
      <label htmlFor={participantId}>{tr("einvoicing-participant")}</label>
      <Hint label={tr("einvoicing-participant")}><p>{tr("postman-participant-help")}</p></Hint>
    </div>
    <Input id={participantId} autoComplete="off" spellCheck={false} required={manual}
      value={draft.participant_id} onChange={event => setDraft({ ...draft, participant_id: event.target.value, disabled: true })} />
    {manual && <span className="text-xs text-muted-foreground">{tr("postman-manual-participant")}</span>}
  </div>;
  const settings = <>
    {!draft.layouts.length && <>
      <label className="grid min-w-0 gap-1">{tr("einvoicing-format")}
        <select className={selectStyle} value={draft.format} onChange={e => setDraft({ ...draft, format: e.target.value })}>
          <option value="" />{formats.map(format => <option key={format.name} value={format.name}>{format.name}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1">{tr("einvoicing-mapping")}
        <select className={selectStyle} value={draft.mapping} onChange={e => setDraft({ ...draft, mapping: e.target.value })}>
          <option value="" />{mappings.map(mapping => <option key={mapping.name} value={mapping.name}>{mapping.name}</option>)}
        </select>
      </label>
    </>}
    {!native && <label className="grid min-w-0 gap-1">{tr("einvoicing-headers")}
      <Textarea rows={3} value={headers} onChange={e => setHeaders(e.target.value)} />
    </label>}
    {native && mode === Editor.Edit && saved.participant_id && participant}
  </>;

  return <form className="min-w-0" onSubmit={event => {
    event.preventDefault();
    save(true);
  }}>
    <fieldset disabled={!!status} className="grid min-w-0 grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      {mode === Editor.Add && <label className="grid min-w-0 gap-1 sm:col-span-2">{tr("einvoicing-channel-name")}
        <Input value={draft.name} readOnly={!!saved.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
        {duplicate && <span className="text-destructive-text">{tr("postman-duplicate")}</span>}
      </label>}
      {!manual && !keyOnly && <div className="grid min-w-0 gap-1">
        <div className="flex items-center gap-1">
          <label htmlFor={providerId}>{tr("einvoicing-provider")}</label>
          <ProviderHint provider={provider} />
        </div>
        <select id={providerId} className={selectStyle} value={provider?.name ?? ""} onChange={event => {
          const choice = providers.find(item => item.name === event.target.value);
          if (event.target.value && !choice) return;
          const next = selectProvider(draft, choice);
          const reuse = canReuseSecrets(saved, next);
          setDraft(reuse ? { ...next, credentials: {}, participant_id: saved.participant_id } : next);
          setHeaders(reuse ? headerLines(saved) : "");
        }}>
          {providers.filter(item => item.protocol === Protocol.Ipostar).map(item =>
            <option key={item.name} value={item.name}>{item.name}</option>)}
          <optgroup label="SAPI-SK">
            {providers.filter(item => item.protocol === Protocol.SapiSk).map(item =>
              <option key={item.name} value={item.name}>{item.name}</option>)}
            <option value="">{tr("postman-custom-sapi")}</option>
          </optgroup>
        </select>
      </div>}
      {!manual && !keyOnly && !native && <label className="grid min-w-0 gap-1">{tr("einvoicing-endpoint")}
        <Input value={draft.endpoint} onChange={event => {
          setDraft({ ...draft, endpoint: event.target.value, credentials: {}, disabled: true });
          setHeaders("");
        }} />
      </label>}
      {!manual && fields.map(name => {
        const stored = storedCredential(saved, draft, name);
        if (!keyOnly && storedCredential(original, draft, name) && stored) return null;
        return <label key={name} className="grid min-w-0 gap-1">
          {tr(native ? "postman-api-key" : name === "client_id" ? "postman-client-id" : "postman-client-secret")}
          <Input type={name === "client_id" ? "text" : "password"} autoComplete="off" spellCheck={false}
            placeholder={stored && !native ? tr("einvoicing-credential-keep") : ""}
            value={draft.credentials[name] ?? ""} onChange={event =>
              setDraft({ ...draft, credentials: { ...draft.credentials, [name]: event.target.value } })} />
        </label>;
      })}
      {(manual || (!native && !keyOnly)) && participant}
      {error && <ErrorAlert className="sm:col-span-2">{error}</ErrorAlert>}
      {!manual && !keyOnly && (mode === Editor.Add ? settings :
        (!native || (custom && (!draft.layouts.length || saved.participant_id))) &&
        <div className="min-w-0 sm:col-span-2"><Advanced>{settings}</Advanced></div>)}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={!connect}>{tr("postman-connect")}</Button>
        {custom && <Button type="button" variant="outline" disabled={!ready || !canSave}
          onClick={() => save(false)}>{tr("einvoicing-channel-save")}</Button>}
        {mode !== Editor.Connect && <Button type="button" variant="outline" onClick={cancel}>{tr("einvoicing-channel-cancel")}</Button>}
        {status && <LoadingStatus label={status} />}
      </div>
    </fieldset>
  </form>;
}

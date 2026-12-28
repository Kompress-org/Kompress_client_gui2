import { useId, useState, type ReactNode } from "react";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { Advanced } from "../Advanced";
import type { Setup } from "./ChannelSettings";
import {
  capabilityLabels, channelForSave, credentialFields, emptyChannel, knownProvider, Protocol,
  selectProvider, type Channel, type Provider,
} from "./model";
import { activeChannels, canTestChannel, Change, storedCredential } from "./setup";
import type { SetupPreset } from "../presets";

const selectStyle = "h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2";

export function rejectionMessage(reason: string, connected?: string) {
  const detail = translateSystemMessage(reason);
  return connected ? detail + " " + tr("postman-stays", { name: connected }) : detail;
}

export function ProviderHint({ provider }: { provider?: Provider }) {
  if (!provider) return null;
  return <Hint label={tr("postman-supports")}>
    <p>{translateSystemMessage(provider.description)}</p>
    <div className="flex flex-wrap gap-1">
      {provider.capabilities.map(value => capabilityLabels[value] &&
        <Badge key={value} variant="secondary">{tr(capabilityLabels[value]!)}</Badge>)}
    </div>
    {provider.documentation_url && <a className="underline" href={provider.documentation_url}
      target="_blank" rel="noreferrer">{tr("einvoicing-provider-docs")}</a>}
  </Hint>;
}

type EditorProps = Pick<Setup, "profile" | "channels" | "formats" | "mappings" | "providers" | "presets"> & {
  mode: Change; saved?: Channel; status: string; needsId: boolean; advanced?: ReactNode;
  submit: (channel: Channel, change: Change, preset?: SetupPreset) => void; cancel?: () => void;
};

export function ChannelEditor({ mode, saved, profile, channels, formats, mappings, providers, presets,
  status, needsId, advanced, submit, cancel }: EditorProps) {
  const providerId = useId();
  const participantId = useId();
  const connecting = mode === Change.Connect;
  const rename = mode === Change.Rename;
  const live = mode === Change.GoLive;
  const connectLabel = activeChannels(channels).length ? "postman-switch" : "postman-connect";
  const [preset, setPreset] = useState<SetupPreset | undefined>(presets[0]);
  function suggested(provider?: Provider) {
    if (!provider) return "";
    const base = translateSystemMessage(provider.name);
    let name = base;
    for (let i = 2; channels.some(item => item.name.toLowerCase() === name.toLowerCase()); i++) {
      name = base + " " + i;
    }
    return name;
  }
  const [draft, setDraft] = useState<Channel>(() => {
    // A key typed before the account turned out to be activated is kept.
    if (saved && live) return { ...saved, name: suggested(knownProvider(providers, saved)) };
    if (saved) return { ...saved, credentials: {} };
    const provider = providers[0];
    return selectProvider({ ...emptyChannel(profile), ...preset?.route, name: suggested(provider) }, provider);
  });
  const [headers, setHeaders] = useState("");
  const native = draft.protocol === Protocol.Ipostar;
  const provider = knownProvider(providers, draft);
  const fields = credentialFields(draft.protocol, provider);
  const duplicate = channels.some(item => (!saved || live || item.account?.id !== saved.account?.id)
    && item.name.toLowerCase() === draft.name.trim().toLowerCase());
  const ready = !!draft.name.trim() && !duplicate && (rename || (
    !!draft.mapping && !!draft.format && canTestChannel(saved ?? emptyChannel(profile), live ? { ...draft, name: saved!.name } : draft)
    && (native && !needsId || !!draft.participant_id.trim())
    && (connecting || live || !!draft.credentials[native ? "api_key" : "client_secret"]?.trim())
  ));
  const participant = <div className="grid min-w-0 gap-1">
    <div className="flex items-center gap-1">
      <label htmlFor={participantId}>{tr("einvoicing-participant")}</label>
      <Hint label={tr("einvoicing-participant")}><p>{tr("postman-participant-help")}</p></Hint>
    </div>
    <Input id={participantId} autoComplete="off" spellCheck={false}
      value={draft.participant_id} onChange={event => setDraft({ ...draft, participant_id: event.target.value })} />
    {needsId && <span className="text-xs text-muted-foreground">{tr("postman-manual-participant")}</span>}
  </div>;
  const custom = !native && !provider;
  return <form className="min-w-0" onSubmit={event => {
    event.preventDefault();
    if (ready && !status) submit(channelForSave(draft, headers), mode, connecting ? preset : undefined);
  }}>
    <fieldset disabled={!!status} className="grid min-w-0 grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      {connecting && <div className="grid min-w-0 gap-1">
        <div className="flex items-center gap-1">
          <label htmlFor={providerId}>{tr("einvoicing-provider")}</label>
          <ProviderHint provider={provider} />
        </div>
        <select id={providerId} className={selectStyle} value={provider?.name ?? ""} onChange={event => {
          const choice = providers.find(item => item.name === event.target.value);
          const name = !draft.name || draft.name === suggested(provider) ? suggested(choice) : draft.name;
          setDraft(selectProvider({ ...draft, name }, choice));
          setHeaders("");
        }}>
          {providers.map(item => <option key={item.name} value={item.name}>{translateSystemMessage(item.name)}</option>)}
          <option value="">{tr("postman-custom-sapi")}</option>
        </select>
      </div>}
      {(connecting || rename || live) && <label className="grid min-w-0 gap-1">{tr("einvoicing-channel-name")}
        <Input value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
        {duplicate && <span className="text-destructive-text">{tr("postman-duplicate")}</span>}
      </label>}
      {!rename && fields.map(name => {
        if (connecting && provider?.test_credentials[name]) return null;
        const stored = saved && storedCredential(saved, draft, name);
        return <label key={name} className="grid min-w-0 gap-1">
          {tr(native ? "postman-api-key" : name === "client_id" ? "postman-client-id" : "postman-client-secret")}
          <Input type={name === "client_id" ? "text" : "password"} autoComplete="off" spellCheck={false}
            placeholder={live || (stored && name === "client_id") ? tr("einvoicing-credential-keep") : ""}
            value={draft.credentials[name] ?? ""} onChange={event =>
              setDraft({ ...draft, credentials: { ...draft.credentials, [name]: event.target.value } })} />
        </label>;
      })}
      {connecting && (needsId || (!native && !provider?.test_participant_id)) && participant}
      {connecting && (advanced || presets.length > 1 || !native || (formats.length > 0 && mappings.length > 0)) &&
        <div className="min-w-0 sm:col-span-2"><Advanced>
          {(presets.length > 1 || (formats.length > 0 && mappings.length > 0)) && <label className="grid gap-1">
            {tr("postman-setup")}
            <select className={selectStyle} value={preset?.name ?? ""} onChange={event => {
              const next = presets.find(item => item.name === event.target.value);
              setPreset(next);
              setDraft({ ...draft, ...(next?.route ?? { mapping: "", format: "", layouts: [] }) });
            }}>
              {presets.map(item => <option key={item.name} value={item.name}>
                {item.name === "sk-efaktura-peppol-bis3" ? tr("einvoicing-sk-title") : item.name}
              </option>)}
              {!!formats.length && !!mappings.length && <option value="">{tr("postman-custom")}</option>}
            </select>
          </label>}
          {!preset && <>
            <label className="grid gap-1">{tr("einvoicing-format")}
              <select className={selectStyle} value={draft.format} onChange={e => setDraft({ ...draft, format: e.target.value })}>
                <option value="" />{formats.map(item => <option key={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1">{tr("einvoicing-mapping")}
              <select className={selectStyle} value={draft.mapping} onChange={e => setDraft({ ...draft, mapping: e.target.value })}>
                <option value="" />{mappings.map(item => <option key={item.name}>{item.name}</option>)}
              </select>
            </label>
          </>}
          {custom && <label className="grid gap-1">{tr("einvoicing-endpoint")}
            <Input value={draft.endpoint} onChange={event => {
              setDraft({ ...draft, endpoint: event.target.value, credentials: {} });
              setHeaders("");
            }} />
          </label>}
          {!native && <label className="grid gap-1">{tr("einvoicing-headers")}
            <Textarea rows={3} value={headers} onChange={e => setHeaders(e.target.value)} />
          </label>}
          {advanced}
        </Advanced></div>}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={!ready}>{tr(rename ? "postman-rename" : connecting ? connectLabel : live ? "postman-go-live" : "postman-change-key")}</Button>
        {cancel && <Button type="button" variant="outline" onClick={cancel}>{tr("einvoicing-channel-cancel")}</Button>}
        {status && <LoadingStatus label={status} />}
      </div>
    </fieldset>
  </form>;
}

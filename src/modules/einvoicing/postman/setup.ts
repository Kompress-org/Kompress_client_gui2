import {
  canReuseSecrets, discovering, Protocol, protocolCredentials, ProviderEnvironment, sameParticipant,
  type Channel, type ChannelTest,
} from "./model.ts";

/** Only the server's masked response can establish that a blank input retains a credential. */
export function storedCredential(saved: Channel, draft: Channel, name: string) {
  return canReuseSecrets(saved, draft) && Object.hasOwn(saved.credentials, name)
    && saved.credentials[name] === "";
}

export function canTestChannel(saved: Channel, draft?: Channel) {
  const channel = draft ?? saved;
  return !!channel.endpoint.trim()
    && (channel.protocol !== Protocol.Ipostar || channel.disabled || !!channel.participant_id.trim())
    && protocolCredentials[channel.protocol].every(name =>
      !!draft?.credentials[name]?.trim() || storedCredential(saved, channel, name));
}

export function canExchange(channel: Channel) {
  return !channel.disabled && canTestChannel(channel);
}

export function connectionReadiness(saved: Channel, draft: Channel) {
  const canSaveAndTest = canTestChannel(saved, draft);
  const canSave = canSaveAndTest || (draft.protocol === Protocol.SapiSk && draft.disabled);
  return { canSave, canSaveAndTest };
}

export function sameTestTarget(a: Channel, b: Channel) {
  return canReuseSecrets(a, b) && sameParticipant(a.participant_id, b.participant_id) && a.disabled === b.disabled;
}

export type TestedChannel = { channel: Channel; result: ChannelTest };
export type ChannelActions = {
  current: () => boolean;
  put: (draft: Channel) => Promise<Channel>;
  reload: (name: string) => Promise<Channel | undefined>;
  test: (profile: string, name: string) => Promise<ChannelTest>;
  onSaved: (channel: Channel) => void;
  onDiscovered?: () => void;
};

export async function saveChannel(draft: Channel, { current, put, reload, onSaved }: ChannelActions) {
  if (!current()) return;
  const saved = await put(draft);
  if (!current() || !sameTestTarget(draft, saved)) return;
  onSaved(saved);
  const loaded = await reload(saved.name);
  if (current() && loaded && sameTestTarget(saved, loaded)) return loaded;
}

export async function testConnection(channel: Channel, { current, test }: ChannelActions): Promise<TestedChannel | undefined> {
  if (!current() || !canTestChannel(channel)) return;
  const result = await test(channel.profile_name, channel.name);
  if (!current()) return;
  if (channel.protocol === Protocol.Ipostar) {
    if (result.environment !== ProviderEnvironment.Sandbox && result.environment !== ProviderEnvironment.Production) return;
    if (!discovering(channel) && !sameParticipant(channel.participant_id, result.participant_id)) return;
  }
  return { channel, result };
}

function sameAccount(a: ChannelTest, b: ChannelTest) {
  return a.environment === b.environment && a.company_id === b.company_id
    && (!!a.company_id || a.company_name === b.company_name);
}

export async function connectChannel(draft: Channel, actions: ChannelActions) {
  const saved = await saveChannel(draft, actions);
  if (!saved) return;
  const first = await testConnection(saved, actions);
  if (!first || !discovering(saved) || !first.result.participant_id) return first;

  actions.onDiscovered?.();
  // Continue with the masked server response. The entered key only travels on the first save.
  const identified = await saveChannel({ ...saved, participant_id: first.result.participant_id }, actions);
  if (!identified) return;
  const verified = await testConnection(identified, actions);
  if (verified && sameAccount(first.result, verified.result)) return verified;
}

/** Pause exchange while checking a replacement key. Only restore an already confirmed account. */
export async function changeKey(draft: Channel, previous: Channel, account: ChannelTest | undefined, actions: ChannelActions) {
  const checked = await connectChannel({ ...draft, disabled: true }, actions);
  if (!checked || previous.disabled || !sameTestTarget({ ...previous, disabled: true }, checked.channel)) return checked;
  if (previous.protocol === Protocol.Ipostar && (!account || !sameAccount(account, checked.result))) return checked;
  const channel = await saveChannel({ ...checked.channel, disabled: false }, actions);
  if (channel) return { channel, result: checked.result };
}

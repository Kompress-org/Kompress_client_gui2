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

function newKey(draft: Channel) {
  return !!draft.credentials[draft.protocol === Protocol.Ipostar ? "api_key" : "client_secret"]?.trim();
}

export function connectionReadiness(saved: Channel, draft: Channel) {
  const canSaveAndTest = canTestChannel(saved, draft);
  const canSave = canSaveAndTest || (draft.protocol === Protocol.SapiSk && draft.disabled && !newKey(draft));
  return { canSave, canSaveAndTest };
}

export function sameTestTarget(a: Channel, b: Channel) {
  return canReuseSecrets(a, b) && sameParticipant(a.participant_id, b.participant_id) && a.disabled === b.disabled;
}

export type TestedChannel = { channel: Channel; result: ChannelTest };
export type SavedChannel = { channel: Channel; result: ChannelTest | null };
export type ChannelActions = {
  current: () => boolean;
  put: (draft: Channel, connect: boolean) => Promise<SavedChannel>;
  test: (profile: string, name: string) => Promise<ChannelTest>;
};

function verified(channel: Channel, result: ChannelTest) {
  return channel.protocol !== Protocol.Ipostar ||
    ((result.environment === ProviderEnvironment.Sandbox || result.environment === ProviderEnvironment.Production)
      && (discovering(channel) || sameParticipant(channel.participant_id, result.participant_id)));
}

export async function testConnection(channel: Channel, { current, test }: ChannelActions): Promise<TestedChannel | undefined> {
  if (!current() || !canTestChannel(channel)) return;
  const result = await test(channel.profile_name, channel.name);
  if (current() && verified(channel, result)) return { channel, result };
}

/** A plain save keeps an existing report only for the same, unchanged connection. */
export async function saveChannel(draft: Channel, actions: ChannelActions, previous?: TestedChannel): Promise<SavedChannel | undefined> {
  if (newKey(draft)) return connectChannel(draft, actions);
  if (!actions.current()) return;
  const { channel } = await actions.put(draft, false);
  if (!actions.current() || !sameTestTarget(draft, channel)) return;
  const keep = previous && sameTestTarget(previous.channel, channel) && canTestChannel(channel)
    && !draft.credentials.client_id?.trim()
    && Object.keys(previous.channel.headers).length === Object.keys(draft.headers).length
    && Object.entries(draft.headers).every(([name, value]) => !value && Object.hasOwn(previous.channel.headers, name));
  return { channel, result: keep ? previous.result : null };
}

/** The server tests the draft, adopts the verified ID and saves once. No test follows a committed write. */
export async function connectChannel(draft: Channel, actions: ChannelActions): Promise<TestedChannel | undefined> {
  if (!actions.current()) return;
  const { channel, result } = await actions.put(draft, true);
  if (!actions.current() || !result || !canTestChannel(channel) || !verified(channel, result)) return;
  const target = discovering(draft) ? { ...draft, participant_id: result.participant_id } : draft;
  if (sameTestTarget(target, channel)) return { channel, result };
}

export async function changeKey(draft: Channel, previous: Channel, account: ChannelTest | undefined, actions: ChannelActions) {
  const checked = await connectChannel({ ...draft, disabled: true }, actions);
  if (!checked || previous.disabled || !sameTestTarget({ ...previous, disabled: true }, checked.channel)) return checked;
  if (previous.protocol === Protocol.Ipostar && (!account || account.environment !== checked.result.environment
    || account.company_id !== checked.result.company_id || (!account.company_id && account.company_name !== checked.result.company_name))) {
    return checked;
  }
  const saved = await saveChannel({ ...checked.channel, disabled: false }, actions);
  if (saved) return { channel: saved.channel, result: checked.result };
}

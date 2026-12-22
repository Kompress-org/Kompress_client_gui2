import { canReuseSecrets, isPostman, Protocol, protocolCredentials, sameParticipant, type Channel, type ChannelTest } from "./model.ts";

/** Only the server's masked response can establish that a blank input retains a credential. */
export function storedCredential(saved: Channel, draft: Channel, name: string, discoveredId?: string) {
  return canReuseSecrets(saved, draft, discoveredId) && Object.hasOwn(saved.credentials, name)
    && saved.credentials[name] === "";
}

export function canTestChannel(saved: Channel, draft?: Channel, discoveredId?: string) {
  const channel = draft ?? saved;
  return isPostman(channel.protocol) && !!channel.endpoint.trim()
    && (channel.protocol !== Protocol.Ipostar || channel.disabled || !!channel.participant_id.trim())
    && protocolCredentials[channel.protocol].every(name =>
      !!draft?.credentials[name]?.trim() || storedCredential(saved, channel, name, discoveredId));
}

export function connectionReadiness(saved: Channel, draft: Channel, discoveredId?: string) {
  if (!!draft.credit_note_format !== !!draft.credit_note_mapping) return { canSave: false, canSaveAndTest: false };
  const canSaveAndTest = canTestChannel(saved, draft, discoveredId);
  const canSave = canSaveAndTest || draft.protocol === Protocol.HttpPost
    || (draft.protocol === Protocol.SapiSk && draft.disabled);
  return { canSave, canSaveAndTest };
}

export function sameTestTarget(a: Channel, b: Channel) {
  return canReuseSecrets(a, b) && sameParticipant(a.participant_id, b.participant_id) && a.disabled === b.disabled;
}

export type ChannelReload = (name?: string, current?: () => boolean) => Promise<Channel | undefined>;

type ChannelActions = {
  current: () => boolean;
  put: (draft: Channel) => Promise<Channel>;
  reload: ChannelReload;
  test: (profile: string, name: string) => Promise<ChannelTest>;
  onSaved: () => void;
  onTested: (result: { channel: Channel; result: ChannelTest }) => void;
};

export async function testConnection(channel: Channel, { current, test, onTested }: ChannelActions) {
  if (!current() || !canTestChannel(channel)) return;
  const result = await test(channel.profile_name, channel.name);
  if (current()) onTested({ channel, result });
}

export async function saveChannel(draft: Channel, testAfterSave: boolean, actions: ChannelActions) {
  const { current, put, reload, onSaved } = actions;
  if (!current()) return;
  const saved = await put(draft);
  if (!current() || !sameTestTarget(draft, saved)) return;
  onSaved();
  const loaded = await reload(saved.name, current);
  if (testAfterSave && loaded && current() && sameTestTarget(saved, loaded)) {
    await testConnection(loaded, actions);
  }
}

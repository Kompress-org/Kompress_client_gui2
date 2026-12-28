import {
  canReuseSecrets, knownProvider, Protocol, protocolCredentials, ProviderEnvironment, type Provider,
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

export const Change = { Connect: 1, UseAgain: 2, Rename: 3, ChangeKey: 4, GoLive: 5 } as const;
export type Change = typeof Change[keyof typeof Change];
export const Waiting = { Fetch: 1, SwitchAnyway: 2 } as const;
export type Waiting = typeof Waiting[keyof typeof Waiting];

export function activeChannels(channels: Channel[]) {
  return channels.filter(channel => !channel.disabled && channel.endpoint);
}

export function currentChannel(channels: Channel[]) {
  const active = activeChannels(channels);
  return active.length === 1 && canExchange(active[0]) ? active[0] : undefined;
}

/** An activated sandbox account is connected once more for real sending, unless that was done already. */
export function canGoLive(channel: Channel, channels: Channel[]) {
  return !!channel.account?.activated && !channels.some(item => item.protocol === channel.protocol
    && item.participant_id.toLowerCase() === channel.participant_id.toLowerCase()
    && item.account?.environment === ProviderEnvironment.Production);
}

export function accountEnvironment(channel: Channel, providers: Provider[]) {
  if (Object.keys(knownProvider(providers, channel)?.test_credentials ?? {}).length) return ProviderEnvironment.Sandbox;
  return channel.account?.environment ?? ProviderEnvironment.Unspecified;
}

export type ChannelOutcome = { Saved: { channel: Channel; test: ChannelTest | null } }
  | { InboxPending: Record<string, never> } | { ParticipantRequired: Record<string, never> }
  | { Rejected: { reason: string } };

type Actions = {
  current: () => boolean;
  put: (draft: Channel, change: Change, expected: string[], waiting: Waiting) => Promise<ChannelOutcome>;
  confirm: () => Promise<boolean>;
};

export async function saveChannel(draft: Channel, change: Change, channels: Channel[], actions: Actions) {
  if (!actions.current()) return;
  const expected = activeChannels(channels).map(channel => channel.account!.id);
  let result = await actions.put(draft, change, expected, Waiting.Fetch);
  if (!actions.current()) return;
  if ("InboxPending" in result) {
    if (!await actions.confirm() || !actions.current()) return;
    result = await actions.put(draft, change, expected, Waiting.SwitchAnyway);
  }
  if (actions.current()) return result;
}

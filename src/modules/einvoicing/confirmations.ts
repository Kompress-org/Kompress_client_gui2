import { translate as tr } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { integrationOrigin } from "@/shared/utils/integrationOrigin";
import type { Delivery, einvoicingApi } from "./api";
import { DeliveryResolution } from "./delivery";
import type { SetupPreset } from "./presets";
import { presetTitle } from "./useInvoiceSetup";
import { environmentLabels, knownProvider, Protocol, ProviderEnvironment, type Channel, type Provider } from "./postman/model";
import { accountEnvironment, activeChannels, Change, saveChannel } from "./postman/setup";

export function channelConfirmation(draft: Channel, change: Change, channels: Channel[], providers: Provider[],
  preset?: SetupPreset): ConfirmRequest | null {
  if (change === Change.Rename) return null;
  // Connect drafts and historical accounts are disabled until selected. Go Live
  // creates a new production identity even when it uses the active sandbox key.
  const stopping = activeChannels(channels).filter(item =>
    change === Change.Connect || change === Change.GoLive || item.account?.id !== draft.account?.id);
  const testCredentials = knownProvider(providers, draft)?.test_credentials;
  const testAccount = testCredentials && Object.keys(testCredentials).length > 0
    && Object.keys(draft.credentials).length === Object.keys(testCredentials).length
    && Object.entries(draft.credentials).every(([key, value]) => value === testCredentials[key]);
  const environment = change === Change.GoLive ? ProviderEnvironment.Production
    : change === Change.Connect && !testAccount ? ProviderEnvironment.Unspecified : accountEnvironment(draft, providers);
  const entered = Object.values(draft.credentials).some(value => value.trim()) || Object.values(draft.headers).some(value => value.trim());
  if (change === Change.Connect && !stopping.length && !preset && testAccount && !Object.keys(draft.headers).length) return null;

  const label = tr(change === Change.GoLive ? "postman-go-live" : change === Change.ChangeKey ? "postman-change-key"
    : change === Change.UseAgain ? "postman-reuse" : stopping.length ? "postman-switch" : "postman-connect");
  const destination = integrationOrigin(draft.endpoint);
  const previous = channels.find(item => item.account?.id === draft.account?.id);
  const accounts = stopping.map(item => item.name + " (" + tr(environmentLabels[accountEnvironment(item, providers)]) + ")");
  return {
    title: [label, draft.name, tr(environmentLabels[environment])].join(" · "),
    description: [
      tr("impact-access-channel-settings", { profile: draft.profile_name }),
      destination && tr("impact-access-destination", { destination }),
      change === Change.ChangeKey && tr("impact-access-channel-key"),
      change !== Change.ChangeKey && entered && tr("impact-access-channel-credentials"),
      change === Change.GoLive && previous && tr("impact-access-channel-history", { name: previous.name }),
      environment === ProviderEnvironment.Production && tr("impact-access-channel-live"),
      environment === ProviderEnvironment.Unspecified && tr("impact-access-channel-unknown"),
      stopping.length > 0 && tr("impact-access-channel-stop", { count: stopping.length, accounts: accounts.join(", ") }),
      preset && [presetTitle(preset), tr("impact-access-channel-setup")].join(" · "),
    ].filter(Boolean).join(" "),
    confirmLabel: label,
    tone: "warning",
  };
}

// Opening Postman from another tab reloads the same accounts. History totals
// and order do not change the selection sent to the server.
export function accountSelection(channels: Channel[]) {
  return JSON.stringify(channels.map(item => [
    item.account?.id, item.name, item.protocol, item.endpoint, item.participant_id, item.disabled,
    item.account?.environment, item.account?.activated, item.format, item.mapping,
  ]).sort(([a], [b]) => String(a).localeCompare(String(b))));
}

export async function saveReviewedChannel(draft: Channel, change: Change, channels: Channel[], providers: Provider[], actions: {
  current: () => boolean;
  reviewed: () => boolean;
  put: typeof einvoicingApi.einvoicingPutChannel;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  preset?: SetupPreset;
  prepare: () => Promise<void>;
}) {
  function requireReviewedSelection() {
    if (!actions.reviewed()) throw new Error(tr("postman-changed"));
  }
  if (!actions.current()) return;
  requireReviewedSelection();
  if (activeChannels(channels).some(item => !item.account?.id)
    || (change !== Change.Connect && !channels.some(item => item.account?.id && item.account.id === draft.account?.id))) {
    throw new Error(tr("postman-changed"));
  }
  const review = channelConfirmation(draft, change, channels, providers, actions.preset);
  if (review && !await actions.confirm(review)) return;
  if (!actions.current()) return;
  requireReviewedSelection();
  await actions.prepare();
  // A completed write may itself change the active account. Only the session
  // governs its outcome. Revalidate the selection before each further write.
  return saveChannel(draft, change, channels, {
    current: actions.current,
    put: (...args) => {
      requireReviewedSelection();
      return actions.put(...args);
    },
    confirm: () => {
      requireReviewedSelection();
      return actions.confirm({
        title: tr("postman-waiting-title"), description: tr("postman-waiting"),
        confirmLabel: tr("postman-anyway"),
      });
    },
  });
}

export function deliveryReviewFields(delivery: Pick<Delivery, "id" | "record_id" | "channel" | "protocol" | "document_sha256"
  | "status" | "can_reconcile" | "retried" | "reconciliation" | "submission_origin" | "submission_key">) {
  return [delivery.id, delivery.record_id, delivery.channel, delivery.protocol, delivery.document_sha256,
    delivery.status, delivery.can_reconcile, delivery.retried, !!delivery.reconciliation, delivery.submission_origin, delivery.submission_key];
}

export async function approveDelivery(request: ConfirmRequest, current: () => boolean,
  confirm: (request: ConfirmRequest) => Promise<boolean>, notify: (message: string) => void) {
  if (!await confirm(request)) return false;
  if (current()) return true;
  notify(tr("impact-access-delivery-changed"));
  return false;
}

export function deliveryConfirmation(delivery: Pick<Delivery, "channel" | "record_id" | "id" | "protocol">,
  resolution: DeliveryResolution): ConfirmRequest {
  const accepted = resolution === DeliveryResolution.Accepted;
  return {
    title: tr("impact-access-delivery", { channel: delivery.channel, record: delivery.record_id, id: delivery.id }),
    description: [
      accepted && delivery.protocol === Protocol.Ipostar && tr("impact-access-delivery-verify"),
      tr(accepted ? "impact-access-accepted" : "impact-access-rejected"),
    ].filter(Boolean).join(" "),
    confirmLabel: tr(accepted ? "impact-access-accept" : "impact-access-reject"),
    tone: "warning",
  };
}

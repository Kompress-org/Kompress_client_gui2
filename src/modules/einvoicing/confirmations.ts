import { translate as tr } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { integrationOrigin } from "@/shared/utils/integrationOrigin";
import type { Delivery } from "./api";
import { DeliveryResolution } from "./delivery";
import { canReuseSecrets, Protocol, type Channel } from "./postman/model";
import { canExchange } from "./postman/setup";

export function disableChannelConfirmation(channel: Channel): ConfirmRequest {
  return {
    title: tr("impact-access-channel-off", { name: channel.name }),
    description: tr("impact-access-channel-stop", { profile: channel.profile_name }),
    confirmLabel: tr("impact-access-turn-off"),
    destructive: true,
  };
}

export function channelEditConfirmation(saved: Channel, draft: Channel, keyOnly: boolean, test: boolean): ConfirmRequest | null {
  if (!saved.name || !saved.endpoint) return null;
  const live = canExchange(saved);
  const stop = live && draft.disabled;
  const changed = !canReuseSecrets(saved, draft)
    || Object.values(draft.credentials).some(value => value.trim())
    || Object.keys(saved.headers).length !== Object.keys(draft.headers).length
    || Object.entries(draft.headers).some(([name, value]) => value || !Object.hasOwn(saved.headers, name))
    || (live && saved.participant_id !== draft.participant_id);
  if (!changed && !stop) return null;

  const destination = integrationOrigin(draft.endpoint);
  const profile = saved.profile_name;
  return {
    title: tr("impact-access-channel", { name: saved.name }),
    description: [
      tr("impact-access-channel-settings", { profile }),
      destination && tr("impact-access-destination", { destination }),
      stop && tr(keyOnly ? "impact-access-channel-key" : "impact-access-channel-stop", { profile }),
    ].filter(Boolean).join(" "),
    confirmLabel: tr(keyOnly ? "postman-change-key" : test ? "impact-access-save-test" : "impact-access-save-channel"),
    tone: "warning",
  };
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

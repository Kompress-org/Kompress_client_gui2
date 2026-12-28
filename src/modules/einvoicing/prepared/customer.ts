import { useEffect, useState } from "react";
import { translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { accountTarget, ProviderCapability, type Channel } from "../postman/model";

export const CustomerState = { Reachable: 1, NotRegistered: 2, CannotReceive: 3, Unknown: 4 } as const;
export type CustomerState = typeof CustomerState[keyof typeof CustomerState];
type Participant = { registered: boolean | null; receives_invoices: boolean | null; access_point: string | null };
/** `error` replaces the plain sentence when the question itself was refused. */
export type Customer = { state: CustomerState; postman: string; error: string };

export function customerOf({ registered, receives_invoices, access_point }: Participant): Customer {
  const state = registered === false ? CustomerState.NotRegistered
    : receives_invoices === false ? CustomerState.CannotReceive
      : registered && receives_invoices ? CustomerState.Reachable : CustomerState.Unknown;
  return { state, postman: access_point ?? "", error: "" };
}

// iPoštár keeps an answer for an hour and a failed check for five minutes.
const minute = 60_000;
export function keepFor(customer: Customer) {
  return (customer.state === CustomerState.Unknown ? 5 : 60) * minute;
}

type Entry = { customer?: Customer; until: number; request?: Promise<void> };
const entries = new Map<string, Entry>();
// The register is the same for every account of one environment.
const keyOf = (channel: Channel, participant: string) => JSON.stringify([channel.account?.environment, participant]);

/** Asks at most once per customer while the answer is valid. */
export async function checkCustomer(channel: Channel, participant: string) {
  const key = keyOf(channel, participant);
  const entry = entries.get(key) ?? { until: 0 };
  entries.set(key, entry);
  if (entry.until > Date.now()) return;
  entry.request ??= invoke<Participant>("einvoicing_lookup", { account: accountTarget(channel), participantId: participant })
    .then(customerOf, (cause): Customer => ({ state: CustomerState.Unknown, postman: "", error: translateError(cause) }))
    .then(customer => {
      entry.customer = customer;
      entry.until = Date.now() + keepFor(customer);
      entry.request = undefined;
    });
  await entry.request;
}

export function customer(channel: Channel, participant: string) {
  return entries.get(keyOf(channel, participant))?.customer;
}

export function mayCheckCustomers(channel?: Channel) {
  return !!channel?.account?.may_lookup_participant && !!channel.capabilities?.includes(ProviderCapability.ParticipantLookup);
}

/** Checks the customers of the shown invoices one after another. Every new list looks for expired answers. */
export function useCustomers(channel: Channel, invoices: { recipient_participant_id: string }[]) {
  const [, answered] = useState(0);
  const allowed = mayCheckCustomers(channel);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    void (async () => {
      for (const id of new Set(invoices.map(item => item.recipient_participant_id).filter(Boolean))) {
        await checkCustomer(channel, id);
        if (!active) return;
        answered(count => count + 1);
      }
    })();
    return () => { active = false; };
  }, [channel, invoices, allowed]);
  return (id: string) => allowed && id ? customer(channel, id) : undefined;
}

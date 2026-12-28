import { useEffect, useState } from "react";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { accountTarget, ProblemKind, ProviderCapability, type Channel, type PostmanProblem } from "../postman/model";

export const CustomerState = { Reachable: 1, NotRegistered: 2, CannotReceive: 3, Unknown: 4 } as const;
export type CustomerState = typeof CustomerState[keyof typeof CustomerState];
type Participant = {
  registered: boolean | null; receives_invoices: boolean | null; access_point: string | null; problem: PostmanProblem | null;
};
/** `error` replaces the plain sentence when this customer can not be asked about, for example with a wrong ID. */
export type Customer = { state: CustomerState; postman: string; error: string };

export function customerOf({ registered, receives_invoices, access_point }: Omit<Participant, "problem">): Customer {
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

// A refused key, missing credit or a wait stops every question at once. A new key
// or another connection is loaded as a new channel, so nothing old stays with it.
const stopped = new WeakMap<Channel, { problem: PostmanProblem; until: number }>();

export function accountProblem(channel: Channel) {
  const stop = stopped.get(channel);
  return stop && stop.until > Date.now() ? stop.problem : undefined;
}

export function forgetAccountProblem(channel: Channel) {
  stopped.delete(channel);
}

function ofCustomer(cause: unknown) {
  return grpcErrorCode(cause) === ConnectionErrorCode.InvalidArgument;
}

/** Asks at most once per customer while the answer is valid. */
export async function checkCustomer(channel: Channel, participant: string) {
  if (accountProblem(channel)) return;
  const key = keyOf(channel, participant);
  const entry = entries.get(key) ?? { until: 0 };
  entries.set(key, entry);
  if (entry.until > Date.now()) return;
  entry.request ??= invoke<Participant>("einvoicing_lookup", { account: accountTarget(channel), participantId: participant })
    .then(answer => {
      const { problem } = answer;
      if (!problem || problem.kind === ProblemKind.NoAnswer) {
        const found = customerOf(answer);
        // iPoštár knows only the Slovak register. Asking again later would not help.
        return !problem && found.state === CustomerState.Unknown && !participant.startsWith("0245:")
          ? { ...found, error: tr("postman-customer-foreign") } : found;
      }
      stopped.set(channel, { problem, until: problem.until ? Date.parse(problem.until) : Date.now() + 5 * minute });
    }, (cause): Customer => ({ state: CustomerState.Unknown, postman: "", error: ofCustomer(cause) ? translateError(cause) : "" }))
    .then(customer => {
      entry.request = undefined;
      if (!customer) return;
      entry.customer = customer;
      entry.until = Date.now() + keepFor(customer);
    });
  await entry.request;
}

export function customer(channel: Channel, participant: string) {
  return entries.get(keyOf(channel, participant))?.customer;
}

export function mayCheckCustomers(channel?: Channel) {
  return !!channel?.account?.may_lookup_participant && !channel.account.activated && !!channel.capabilities?.includes(ProviderCapability.ParticipantLookup);
}

/** Checks the customers of the shown invoices one after another. Every new list looks for expired answers. */
export function useCustomers(channel: Channel | undefined, invoices: { recipient_participant_id: string }[]) {
  const [, answered] = useState(0);
  const allowed = mayCheckCustomers(channel);
  useEffect(() => {
    if (!allowed || !channel) return;
    let active = true;
    void (async () => {
      for (const id of new Set(invoices.map(item => item.recipient_participant_id).filter(Boolean))) {
        await checkCustomer(channel, id);
        if (!active) return;
        answered(count => count + 1);
        if (accountProblem(channel)) return;
      }
    })();
    return () => { active = false; };
  }, [channel, invoices, allowed]);
  return {
    problem: allowed && channel ? accountProblem(channel) : undefined,
    customerOf: (id: string) => allowed && channel && id ? customer(channel, id) : undefined,
  };
}

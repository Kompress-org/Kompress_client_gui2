import { translate as tr, translateRefusal, translateSystemMessage } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { notices, Status, submission, View, type Answers } from "../answers/model";
import type { Channel, ReceivedDocument } from "../api";
import { ProviderApproval } from "../postman/model";
import { Label, labels, offersAnswers, waitsForApproval } from "./state";

/** Why a selected document is not approved together with the others. */
export const LeftOut = { IbanChanged: "iban", SenderDiffers: "sender", Similar: "similar", NewSupplier: "supplier", Unchecked: "unchecked", NotWaiting: "decided" } as const;
export type LeftOut = typeof LeftOut[keyof typeof LeftOut];
export const leftOutTexts: Record<LeftOut, string> = {
  [LeftOut.IbanChanged]: "received-left-iban", [LeftOut.SenderDiffers]: "received-left-sender",
  [LeftOut.Similar]: "received-left-similar", [LeftOut.NewSupplier]: "received-left-supplier",
  [LeftOut.Unchecked]: "received-left-unchecked", [LeftOut.NotWaiting]: "received-left-decided",
};

/** A person has to look at the invoice itself when anything about it is new or doubtful, not at a list. */
export function leftOut(item: ReceivedDocument, channel?: Channel): LeftOut | undefined {
  if (!waitsForApproval(item) || !offersAnswers(item, channel)) return LeftOut.NotWaiting;
  const found = labels(item).map(({ label }) => label);
  if (found.includes(Label.IbanChanged)) return LeftOut.IbanChanged;
  if (found.includes(Label.SenderDiffers)) return LeftOut.SenderDiffers;
  if (found.includes(Label.Similar)) return LeftOut.Similar;
  if (found.includes(Label.NewSupplier)) return LeftOut.NewSupplier;
  return item.warnings.some(warning => warning.kind?.UncheckedWarnings) ? LeftOut.Unchecked : undefined;
}

export function splitForApproval(items: ReceivedDocument[], channelOf: (item: ReceivedDocument) => Channel | undefined) {
  const ready: ReceivedDocument[] = [];
  const left: { item: ReceivedDocument; reason: LeftOut }[] = [];
  for (const item of items) {
    const reason = leftOut(item, channelOf(item));
    if (reason) left.push({ item, reason });
    else ready.push(item);
  }
  return { ready, left };
}

/** What the postman answered to one approval. An empty text means that it is approved. */
export function approvalProblem(view: Answers) {
  const uncertain = view.state === View.DecisionNotSaved || view.state === View.DecisionUncertain;
  if (view.decision.approval === ProviderApproval.Approved && !uncertain) return "";
  return view.problem ? translateSystemMessage(view.problem.message) : tr(notices[view.state] || "postman-decision-not-saved");
}

export type ApprovalTarget = { profile_name: string; channel: string; id: string };
export const approvalApi = {
  read: (target: ApprovalTarget) => invoke<Answers>("einvoicing_get_answers", { target }),
  approve: (target: ApprovalTarget, view: Answers) => invoke<Answers>("einvoicing_send_answer", {
    target, revision: view.revision, ...submission(view.decision.approval, Status.Accepted, false, "", null, ""),
  }),
};

export type Approval = { item: ReceivedDocument; error: string };

/**
 * Approves one document after another without telling the suppliers. One that fails does not stop the others.
 * A postman that cannot be asked at all would refuse each of them, so the rest is not tried.
 */
export async function approveDocuments(profile: string, items: ReceivedDocument[], { api = approvalApi, progress, goOn, update }: {
  api?: typeof approvalApi; progress: (done: number) => void; goOn: () => boolean;
  update: (item: ReceivedDocument, view: Answers) => void;
}): Promise<Approval[]> {
  const results: Approval[] = [];
  let stopped = false;
  for (const item of items) {
    if (stopped || !goOn()) {
      results.push({ item, error: tr("received-not-tried") });
      continue;
    }
    const target = { profile_name: profile, channel: item.channel, id: item.id };
    try {
      let view = await api.read(target);
      if (view.can_decide && view.decision.approval === ProviderApproval.Pending) view = await api.approve(target, view);
      update(item, view);
      stopped = !!view.problem;
      results.push({ item, error: approvalProblem(view) });
    } catch (cause) {
      results.push({ item, error: translateRefusal(cause) });
    }
    progress(results.length);
  }
  return results;
}

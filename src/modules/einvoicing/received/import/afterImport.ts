import { translate as tr, translateSystemMessage } from "@/i18n";
import { Code, type RecordWarning } from "@/shared/record-warnings/RecordWarnings";
import type { ReceivedDocument } from "../../api";
import type { Compared } from "../../answers/accounts";
import type { Exchange } from "../../answers/exchange";
import { notices, Status, submission, View, type Answers } from "../../answers/model";
import { Act, offers } from "../../answers/offers";
import { End } from "../../answers/outcome";
import { ProviderApproval } from "../../postman/model";
import { waitsForApproval } from "../state";

/** How much a person has to look at before one tick may approve the invoice together with the import. */
export const Doubt = { None: "none", Some: "some", Account: "account" } as const;
export type Doubt = typeof Doubt[keyof typeof Doubt];

export function doubtOf(warnings: RecordWarning[], { account, vouched }: Compared): Doubt {
  if (account || !vouched && warnings.some(warning => warning.kind?.ProviderWarning?.code === Code.IbanChanged)) return Doubt.Account;
  return warnings.length || vouched?.unseen ? Doubt.Some : Doubt.None;
}

/** The tick stands above Allow only while the invoice waits for a decision the person may take now. */
export const offersTick = (item: ReceivedDocument, mayAnswer: boolean, view?: Answers) => waitsForApproval(item) && offers(item, mayAnswer, view).includes(Act.Approve);

/** `ticked` is what the person did with the tick, undefined when it was left as it stood. */
export const isTicked = (doubt: Doubt, ticked: boolean | undefined) => ticked ?? doubt === Doubt.None;

/**
 * Whether the import also approves. Allow asks the postman for warnings once more, so something may have come up that the tick
 * did not speak about when the person set it.
 */
export function approvesToo(shown: Doubt, ticked: boolean | undefined, atAllow: Doubt) {
  if (!isTicked(shown, ticked)) return false;
  if (atAllow === Doubt.Account) return shown === Doubt.Account;
  return atAllow === Doubt.None || ticked === true;
}

/** Why the invoice is not approved. Empty when the postman confirmed that it is. */
export function approvalProblem(view: Answers) {
  const uncertain = view.state === View.DecisionNotSaved || view.state === View.DecisionUncertain;
  if (view.decision.approval === ProviderApproval.Approved && !uncertain) return "";
  return view.problem ? translateSystemMessage(view.problem.message) : tr(notices[view.state] || "postman-decision-not-saved");
}

/**
 * Approves the imported invoice without telling the supplier. The text says why it is not approved, an empty one that it is.
 * The state is read first, so trying again never repeats an approval that went through.
 */
export async function approveImported({ current, read, send }: Pick<Exchange, "current" | "read" | "send">, note: string): Promise<string> {
  await read();
  const { view: before, error: unread } = current();
  if (!before || unread) return unread || tr("postman-decision-not-saved");
  if (!before.can_decide || before.decision.approval !== ProviderApproval.Pending) return approvalProblem(before);
  const outcome = await send(submission(true, Status.Accepted, false, note, null, ""));
  if (outcome?.end === End.Untold) return "";
  const { view, error } = current();
  if (outcome?.end === End.Uncertain) return [error, tr("postman-decision-uncertain")].filter(Boolean).join(" ");
  return error || (view && approvalProblem(view)) || tr("postman-decision-not-saved");
}

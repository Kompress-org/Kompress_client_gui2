import type { ReactNode } from "react";
import type { ReceivedDocument } from "../api";
import type { AnswerDialogProps } from "./AnswerFrame";
import { ApproveInvoice } from "./ApproveInvoice";
import { AskSupplier } from "./AskSupplier";
import type { Answers } from "./model";
import { Act } from "./offers";
import { RejectInvoice } from "./RejectInvoice";
import { TellSupplier } from "./TellSupplier";
import { useAnswers } from "./useAnswers";
import { useInvoiceFacts } from "./useInvoiceFacts";

const dialogs = { [Act.Approve]: ApproveInvoice, [Act.Reject]: RejectInvoice, [Act.Ask]: AskSupplier, [Act.Tell]: TellSupplier };

export function AnswerDialog({ act, ...props }: AnswerDialogProps & { act: Act }) {
  const Dialog = dialogs[act];
  return <Dialog {...props} />;
}

/** The dialog of one row of the list. It asks the postman by itself while the person already reads and types. */
export function RowDialog({ profile, item, act, imported, record, update, done, onClose }: {
  profile: string; item: ReceivedDocument; act: Act; imported: boolean; record?: ReactNode; update: (view: Answers) => void; done: (text: string) => void; onClose: () => void;
}) {
  const answers = useAnswers(profile, item, update);
  const facts = useInvoiceFacts(profile, item);
  return <AnswerDialog {...{ act, profile, item, imported, answers, facts, record, done, onClose }} />;
}

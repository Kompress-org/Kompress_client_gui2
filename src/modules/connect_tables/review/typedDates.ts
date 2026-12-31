import type { DateToSave } from "@/records/outsidePeriod/datesToSave";
import { dayOf } from "@/records/outsidePeriod/datesToSave";
import { Choice, type Answer, type CellValue, type ReviewRow } from "../api";
import { answerFor } from "./answers";

const typedDay = (value: CellValue) => value.kind && "Temporal" in value.kind ? dayOf(value.kind.Temporal) : null;

/** The dates the person typed in the review. What the document itself says is reviewed line by line. */
export function typedDates(answers: Answer[], rows: Pick<ReviewRow, "group" | "source_row" | "choice" | "questions" | "targets">[]): DateToSave[] {
  return rows.flatMap(row => {
    const answer = answerFor(answers, row);
    if (!answer || row.choice === Choice.LeaveOut) return [];
    // An answer kept from an earlier choice is not written, and its question or column is no longer shown.
    const answered = row.questions.map(({ key, label }) => ({ label, value: answer.inputs[key] }));
    const filled = row.targets.flatMap(({ key, cells }) => cells.map(({ column }) => ({
      label: column.name, value: answer.typed?.find(item => item.target === key && item.column === column.id)?.value,
    })));
    return [...answered, ...filled].flatMap(({ label, value }) => {
      const day = value && typedDay(value);
      return day ? [{ label, value: day }] : [];
    });
  });
}

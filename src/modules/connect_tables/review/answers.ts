import type { Answer } from "../api";

type RowKey = Pick<Answer, "group" | "source_row">;
type Difference = Answer["accepted"][number];

export function answerFor(answers: Answer[], row: RowKey) {
  return answers.find(item => item.group === row.group && item.source_row === row.source_row);
}

export function withAnswer(answers: Answer[], next: Answer): Answer[] {
  const previous = answerFor(answers, next);
  return previous ? answers.map(item => item === previous ? next : item) : [...answers, next];
}

export function chooseTarget(answer: Answer, target: string, row: number | "create"): Answer {
  const rows = { ...answer.rows };
  const create = answer.create.filter(key => key !== target);
  if (row === "create") {
    delete rows[target];
    create.push(target);
  } else {
    rows[target] = row;
  }
  return { ...answer, rows, create, accepted: answer.accepted.filter(item => item.target !== target || item.row === row) };
}

export function acceptDifference(answer: Answer, difference: Difference, checked: boolean): Answer {
  const accepted = answer.accepted.filter(item => item.target !== difference.target
    || item.row !== difference.row || item.column !== difference.column);
  if (checked) accepted.push(difference);
  return { ...answer, accepted };
}

export function selectedRows(answer: Answer, main: boolean, targets: { row: number }[]) {
  // A suggested delivery also belongs to the selection when a second delivery is added.
  return main && answer.main_rows.length ? answer.main_rows
    : targets.filter(item => item.row > 0).map(item => item.row);
}

export function linkRows(answer: Answer, target: string, rows: number[]): Answer {
  const accepted = answer.accepted.filter(item => item.target !== target || rows.includes(item.row));
  return { ...answer, main_rows: rows, accepted };
}

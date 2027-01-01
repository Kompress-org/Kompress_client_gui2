import { hasId, type Int64 } from "../../../shared/utils/int64.ts";
import type { Answer, CellValue, Group, ReviewRow } from "../api";

type RowKey = Pick<Answer, "group" | "source_row">;
type Difference = Answer["accepted"][number];

export function answerFor(answers: Answer[], row: RowKey) {
  return answers.find(item => item.group === row.group && item.source_row === row.source_row);
}

export function withAnswer(answers: Answer[], next: Answer): Answer[] {
  const previous = answerFor(answers, next);
  return previous ? answers.map(item => item === previous ? next : item) : [...answers, next];
}

export function hasReviewAnswers(answers: Answer[], initial: Pick<ReviewRow, "group" | "source_row" | "choice">[]) {
  return answers.some(answer => {
    const row = initial.find(item => item.group === answer.group && item.source_row === answer.source_row);
    return !!(answer.choice && answer.choice !== row?.choice || answer.main_rows.length || answer.create.length
      || Object.keys(answer.rows).length || Object.keys(answer.inputs).length || answer.accepted.length || answer.typed?.length);
  });
}

export function clearsReviewValues(previous: Answer | undefined, next: Answer) {
  if (!previous) return false;
  const retargeted = previous.choice !== next.choice || previous.main_rows !== next.main_rows
    || previous.rows !== next.rows || previous.create !== next.create;
  return retargeted && (!!previous.typed?.some(item => !next.typed?.includes(item))
    || previous.accepted.some(item => !next.accepted.includes(item))
    || (previous.choice !== next.choice && previous.main_rows.some(id => !next.main_rows.includes(id)))
    || previous.create.some(key => !next.create.includes(key) && !next.rows[key]));
}

export function chooseTarget(answer: Answer, target: string, row: Int64 | "create"): Answer {
  const rows = { ...answer.rows };
  const create = answer.create.filter(key => key !== target);
  if (row === "create") {
    delete rows[target];
    create.push(target);
  } else {
    rows[target] = row;
  }
  return { ...answer, rows, create, typed: answer.typed?.filter(item => item.target !== target),
    accepted: answer.accepted.filter(item => item.target !== target || item.row === row) };
}

export function acceptDifference(answer: Answer, difference: Difference, checked: boolean): Answer {
  const accepted = answer.accepted.filter(item => item.target !== difference.target
    || item.row !== difference.row || item.column !== difference.column);
  if (checked) accepted.push(difference);
  return { ...answer, accepted };
}

export function selectedRows(answer: Answer, main: boolean, targets: { row: Int64 }[]) {
  // A suggested delivery also belongs to the selection when a second delivery is added.
  return main && answer.main_rows.length ? answer.main_rows
    : targets.filter(item => hasId(item.row)).map(item => item.row);
}

export function linkRows(answer: Answer, target: string, rows: Int64[]): Answer {
  const accepted = answer.accepted.filter(item => item.target !== target || rows.includes(item.row));
  // The linked row brings its own related rows, so a new one asked for earlier must not be left behind.
  return { ...answer, main_rows: rows, create: [], accepted, typed: [] };
}

export function typeValue(answer: Answer, target: string, column: Int64, value?: CellValue): Answer {
  const typed = (answer.typed ?? []).filter(item => item.target !== target || item.column !== column);
  if (value) typed.push({ target, column, value });
  return { ...answer, typed };
}

export function answerQuestion(answer: Answer, key: string, value?: CellValue): Answer {
  const inputs = { ...answer.inputs };
  if (value) inputs[key] = value;
  else delete inputs[key];
  return { ...answer, inputs };
}

// Use the configured name suggestion and match columns, never a particular supplier's column names.
export function sourceSummary(group: Group, source: ReviewRow["source"], isUnit = (_code: string) => false) {
  const values = group.targets.flatMap(target => target.pairs.map(pair => pair.value.kind));
  const names = values.flatMap(kind => {
    const start = kind && "Ask" in kind && kind.Ask.initial?.kind;
    return start && "Source" in start ? [start.Source.name] : [];
  });
  const title = source.find(field => field.value?.kind && "Text" in field.value.kind && names.includes(field.name));
  const matched = group.targets.flatMap(target => target.find.flatMap(match => match.pairs.flatMap(({ value: { kind } }) =>
    kind && "Source" in kind ? [kind.Source.name] : [])));
  const keys = group.targets.flatMap(target => target.remember?.keys.flatMap(({ value: { kind } }) =>
    kind && "Source" in kind ? [kind.Source.name] : []) ?? []);
  const amounts = source.filter(field => field.value?.kind && "Money" in field.value.kind);
  const ordinary = source.filter(field => field !== title && !amounts.includes(field));
  const visible = ordinary.filter(field => matched.includes(field.name));
  if (group.each) {
    const quantity = ordinary.find(field => field.value?.kind && ("Decimal" in field.value.kind || "Integer" in field.value.kind));
    const base = values.map(kind => kind && "Divide" in kind ? kind.Divide.left.kind : kind)
      .find(kind => kind && "Reduced" in kind);
    const amount = base && "Reduced" in base && amounts.find(field => field.name === base.Reduced.amount.name) || amounts[0];
    for (const field of ordinary) {
      if ((field === quantity || keys.includes(field.name)) && !visible.includes(field)) visible.push(field);
    }
    if (amount) visible.push(amount);
    visible.push(...amounts.filter(field => field !== amount && field.value?.kind &&
      "Money" in field.value.kind && field.value.kind.Money.amount.startsWith("-")));
  }
  if (!visible.length) {
    const display = source.filter(field => field.in_display);
    visible.push(...(display.length ? display.filter(field => field !== title) : ordinary.slice(0, 2)));
  }
  // Where a person types what the count is multiplied by, such as the pieces in a box, the unit it is about stands beside the count.
  const multiplied = values.flatMap(kind => {
    const parts = kind && "Multiply" in kind ? [kind.Multiply.left.kind, kind.Multiply.right.kind] : [];
    return parts.some(part => part && "Ask" in part) ? parts.flatMap(part => part && "Source" in part ? [part.Source.name] : []) : [];
  });
  const count = visible.find(field => multiplied.includes(field.name));
  const unit = count && visible.find(({ name, value }) => keys.includes(name) && value?.kind && "Text" in value.kind && isUnit(value.kind.Text));
  const shown = visible.filter(field => field !== unit);
  return { title, visible: shown, rest: source.filter(field => field !== title && !shown.includes(field)), counted: unit && { count, unit } };
}

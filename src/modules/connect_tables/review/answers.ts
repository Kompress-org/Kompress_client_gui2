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

export function chooseTarget(answer: Answer, target: string, row: number | "create"): Answer {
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

export function selectedRows(answer: Answer, main: boolean, targets: { row: number }[]) {
  // A suggested delivery also belongs to the selection when a second delivery is added.
  return main && answer.main_rows.length ? answer.main_rows
    : targets.filter(item => item.row > 0).map(item => item.row);
}

export function linkRows(answer: Answer, target: string, rows: number[]): Answer {
  const accepted = answer.accepted.filter(item => item.target !== target || rows.includes(item.row));
  return { ...answer, main_rows: rows, accepted, typed: [] };
}

export function typeValue(answer: Answer, target: string, column: number, value?: CellValue): Answer {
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
export function sourceSummary(group: Group, source: ReviewRow["source"]) {
  const values = group.targets.flatMap(target => target.pairs.map(pair => pair.value.kind));
  const names = values.flatMap(kind => {
    const start = kind && "Ask" in kind && kind.Ask.initial?.kind;
    return start && "Source" in start ? [start.Source.name] : [];
  });
  const title = source.find(field => field.value?.kind && "Text" in field.value.kind && names.includes(field.name));
  const matched = group.targets.flatMap(target => target.find.flatMap(match => match.pairs.flatMap(({ value: { kind } }) =>
    kind && "Source" in kind ? [kind.Source.name] : [])));
  const amounts = source.filter(field => field.value?.kind && "Money" in field.value.kind);
  const ordinary = source.filter(field => field !== title && !amounts.includes(field));
  const keyFields = ordinary.filter(field => matched.includes(field.name));
  const visible = group.each ? [
    ...ordinary.filter(field => field.value?.kind && ("Decimal" in field.value.kind || "Integer" in field.value.kind)).slice(0, 1),
    ...amounts.filter(({ value }, i) => i === 0 || value?.kind && "Money" in value.kind && value.kind.Money.amount.startsWith("-")),
  ] : keyFields;
  if (!visible.length) visible.push(...ordinary.slice(0, 2));
  return { title, visible, rest: source.filter(field => field !== title && !visible.includes(field)) };
}

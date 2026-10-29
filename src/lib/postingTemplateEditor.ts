import type { PostingSide } from "./postingTemplates.ts";

export type EditorAmount = { kind: "input" } | { kind: "rate"; rate: string } | { kind: "rest" };
export type EditorLine = { account: string; side: PostingSide; amount: EditorAmount };
export type EditorTemplate = { name: string; lines: EditorLine[] };

// Every simple amount works on one money input; the editor creates it.
export const AMOUNT_INPUT_KEY = "amount";

export type StoredInput = { key: string; kind: string; required: boolean };
export type StoredLine = {
  account: string; accountInput: string; side: string; amountKind: string; amountInput: string; amountRate: string; amountScript: string; whenInput: string;
};

export function emptyEditorLine(side: PostingSide): EditorLine {
  return { account: "", side, amount: { kind: "input" } };
}

export function blankEditorTemplate(): EditorTemplate {
  return { name: "", lines: [emptyEditorLine("debit"), { account: "", side: "credit", amount: { kind: "rest" } }] };
}

/** The i18n key of the first problem that stops saving, or null. */
export function editorIssue(template: EditorTemplate): string | null {
  if (!template.name.trim()) return "posting-template-issue-name";
  const has = (side: PostingSide) => template.lines.some((line) => line.side === side);
  if (!has("debit") || !has("credit")) return "posting-template-issue-sides";
  if (template.lines.filter((line) => line.amount.kind === "rest").length > 1) return "posting-template-issue-rest";
  const incomplete = template.lines.some((line) => !line.account.trim() || (line.amount.kind === "rate" && !line.amount.rate.trim()));
  return incomplete ? "posting-template-issue-incomplete" : null;
}

export function needsAmountInput(template: EditorTemplate): boolean {
  return template.lines.some((line) => line.amount.kind !== "rest");
}

/** The amount columns of a post_lines row; only the columns of the line's kind are present. */
export function amountColumns(amount: EditorAmount): Record<string, string> {
  switch (amount.kind) {
    case "input": return { amount_kind: "input", amount_input: AMOUNT_INPUT_KEY };
    case "rate": return { amount_kind: "rate", amount_input: AMOUNT_INPUT_KEY, amount_rate: amount.rate.trim() };
    case "rest": return { amount_kind: "rest" };
  }
}

export function lineRow(templateId: string, line: EditorLine, ordinal: number): Record<string, string> {
  return { template_id: templateId, ordinal: String(ordinal), account: line.account.trim(), side: line.side, ...amountColumns(line.amount) };
}

/**
 * The template as the simple editor shows it, or null when it uses something
 * the editor cannot express (scripts, conditions, account inputs, extra inputs
 * or column values), so that copying it never drops a part.
 */
export function editableTemplate(name: string, inputs: StoredInput[], lines: StoredLine[], valueCount: number): EditorTemplate | null {
  if (valueCount > 0) return null;
  const simpleInputs = inputs.length === 0 || (inputs.length === 1 && inputs[0].key === AMOUNT_INPUT_KEY && inputs[0].kind === "money" && inputs[0].required);
  if (!simpleInputs) return null;
  const converted: EditorLine[] = [];
  for (const line of lines) {
    if (line.accountInput || line.whenInput || line.amountScript || !line.account) return null;
    if (line.side !== "debit" && line.side !== "credit") return null;
    const base = { account: line.account, side: line.side as PostingSide };
    if (line.amountKind === "rest") converted.push({ ...base, amount: { kind: "rest" } });
    else if (line.amountKind === "input" && line.amountInput === AMOUNT_INPUT_KEY) converted.push({ ...base, amount: { kind: "input" } });
    else if (line.amountKind === "rate" && line.amountInput === AMOUNT_INPUT_KEY && line.amountRate) converted.push({ ...base, amount: { kind: "rate", rate: line.amountRate } });
    else return null;
  }
  return { name, lines: converted };
}

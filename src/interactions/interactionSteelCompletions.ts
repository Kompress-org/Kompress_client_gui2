import type { Completion, CompletionResult, CompletionSource } from "@codemirror/autocomplete";

export type InteractionSteelContext = {
  columns: readonly string[];
  dialogIds: readonly string[];
};

export const INTERACTION_STEEL_BUILTINS: readonly Completion[] = [
  { label: "blank?", type: "function", detail: '(blank? "Col") or (blank? "Table" "Col")' },
  { label: "dialog-choice", type: "function", detail: '(dialog-choice "dialog-id")' },
  { label: "dialog-answered?", type: "function", detail: '(dialog-answered? "dialog-id")' },
  { label: "proceed", type: "function", detail: "(proceed)" },
  { label: "cancel", type: "function", detail: '(cancel) or (cancel "Col")' },
  { label: "block", type: "function", detail: '(block "reason")' },
  { label: "show-dialog", type: "function", detail: '(show-dialog "dialog-id")' },
  { label: "set-field", type: "function", detail: '(set-field "Col" value)' },
  { label: "apply-fields", type: "function", detail: '(apply-fields (list (set-field "Col" value)) "proceed"|"stay_on_form")' },
];

const DIALOG_ID_CALL = /\(\s*(?:show-dialog|dialog-choice|dialog-answered\?)\s+"([^"\\]*)$/;
const COLUMN_CALL = /\(\s*(?:blank\?|cancel|set-field)\s+"([^"\\]*)$/;
const AFTER_SET_FIELDS_CALL = /\(\s*apply-fields\b[\s\S]*\)\s+"([^"\\]*)$/;
const IDENTIFIER_PREFIX = /(?:^|[\s()[\]])([a-zA-Z_!?-][a-zA-Z0-9_!?-]*)$/;

function stringOptions(
  values: readonly string[],
  prefix: string,
  from: number,
  to: number,
  type: string,
): CompletionResult | null {
  const lower = prefix.toLowerCase();
  const matched = values.filter((value) => value && value.toLowerCase().includes(lower));
  if (!matched.length) return null;
  return {
    from,
    to,
    filter: false,
    options: matched.map((value) => ({ label: value, type })),
  };
}

/**
 * Context-aware completions for interaction Steel scripts: dialog IDs inside
 * `(show-dialog "...")` / `(dialog-choice "...")` / `(dialog-answered? "...")`,
 * column names inside `(blank? "...")` / `(cancel "...")` / `(set-field "...")`,
 * continuation modes inside `(apply-fields ... "...")`, and interaction builtins.
 */
export function completeInteractionSteel(
  source: string,
  pos: number,
  context: InteractionSteelContext,
  explicit = false,
): CompletionResult | null {
  const before = source.slice(0, Math.max(0, Math.min(source.length, pos)));

  const dialogMatch = DIALOG_ID_CALL.exec(before);
  if (dialogMatch) {
    const typed = dialogMatch[1];
    return stringOptions(context.dialogIds, typed, pos - typed.length, pos, "constant");
  }

  const columnMatch = COLUMN_CALL.exec(before);
  if (columnMatch) {
    const typed = columnMatch[1];
    return stringOptions(context.columns, typed, pos - typed.length, pos, "variable");
  }

  const afterMatch = AFTER_SET_FIELDS_CALL.exec(before);
  if (afterMatch) {
    const typed = afterMatch[1];
    return stringOptions(["proceed", "stay_on_form"], typed, pos - typed.length, pos, "constant");
  }

  const identMatch = IDENTIFIER_PREFIX.exec(before);
  if (identMatch) {
    const typed = identMatch[1];
    const lower = typed.toLowerCase();
    const options = INTERACTION_STEEL_BUILTINS.filter((item) => item.label.toLowerCase().startsWith(lower));
    if (!options.length) return null;
    return { from: pos - typed.length, to: pos, options };
  }

  if (explicit && /(?:^|[\s(])$/.test(before)) {
    return { from: pos, to: pos, options: [...INTERACTION_STEEL_BUILTINS] };
  }

  return null;
}

export function createInteractionSteelCompletionSource(
  getContext: () => InteractionSteelContext,
): CompletionSource {
  return (context) => completeInteractionSteel(
    context.state.doc.toString(),
    context.pos,
    getContext(),
    context.explicit,
  );
}

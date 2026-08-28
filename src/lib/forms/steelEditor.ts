import { translate as tr } from "@/i18n";
// Dependency-free, advisory language services for the table-logic Steel editor.
// The server remains authoritative for parsing, schema/link validation, type
// checking, dependency extraction, decimal transformation, and persistence.

export type SteelTokenKind =
  | "string"
  | "number"
  | "boolean"
  | "comment"
  | "builtin"
  | "identifier"
  | "punctuation"
  | "invalid";

export type SteelPosition = {
  offset: number;
  line: number;
  column: number;
};

export type SteelRange = {
  start: number;
  end: number;
};

export type SteelSpan = SteelRange & {
  startPosition: SteelPosition;
  endPosition: SteelPosition;
};

export type SteelToken = SteelSpan & {
  kind: SteelTokenKind;
  text: string;
};

export type SteelDiagnosticCode =
  | "empty-document"
  | "expected-expression"
  | "unexpected-close"
  | "unclosed-list"
  | "unterminated-string"
  | "unterminated-comment"
  | "malformed-form"
  | "invalid-arity"
  | "invalid-column-access"
  | "invalid-aggregate";

export type SteelDiagnostic = SteelSpan & {
  code: SteelDiagnosticCode;
  severity: "error" | "warning";
  message: string;
  advisory: true;
};

export type SteelColumn = {
  name: string;
  type?: string;
};

export type SteelCompletionKind = "form" | "function" | "column" | "constant";

export type SteelCompletionItem = {
  label: string;
  kind: SteelCompletionKind;
  detail: string;
  insertText: string;
  replacement: SteelRange;
};

export type SteelEditorContext = {
  columns?: readonly (SteelColumn | string)[];
  currentTable?: string;
  targetColumn?: string;
};

export type SteelDocumentAnalysis = {
  tokens: SteelToken[];
  diagnostics: SteelDiagnostic[];
  completions: SteelCompletionItem[];
  validationAuthority: "server";
};

export const STEEL_VALIDATION_NOTICE =
  "Editor diagnostics are advisory. The server remains authoritative for Steel syntax, schema links, column types, dependencies, and persistence.";

type Builtin = {
  label: string;
  kind: "form" | "function" | "constant";
  detail: string;
  insertText?: string;
};

const BUILTINS: readonly Builtin[] = [
  { label: "define", kind: "form", detail: tr("ui-bind-a-value-or-function") },
  { label: "if", kind: "form", detail: tr("ui-conditional-expression") },
  { label: "cond", kind: "form", detail: tr("ui-multi-branch-conditional") },
  { label: "let", kind: "form", detail: tr("ui-create-local-bindings") },
  { label: "lambda", kind: "form", detail: tr("ui-create-a-function") },
  { label: "begin", kind: "form", detail: tr("ui-evaluate-expressions-in-sequence") },
  { label: "and", kind: "form", detail: tr("ui-boolean-conjunction") },
  { label: "or", kind: "form", detail: tr("ui-boolean-disjunction") },
  { label: "not", kind: "function", detail: tr("ui-boolean-negation") },
  { label: "steel_get_column", kind: "function", detail: tr("ui-read-an-allowlisted-table-column") },
  { label: "@sum", kind: "function", detail: tr("ui-sum-a-related-column-via-an-anchor") },
  { label: "@min", kind: "function", detail: tr("ui-find-the-minimum-related-value-via-an-anchor") },
  { label: "@max", kind: "function", detail: tr("ui-find-the-maximum-related-value-via-an-anchor") },
  { label: "@count", kind: "function", detail: tr("ui-count-related-column-values-via-an-anchor") },
  { label: "@count_distinct", kind: "function", detail: tr("ui-count-distinct-related-values-via-an-anchor") },
  { label: "@any", kind: "function", detail: tr("ui-test-whether-any-related-boolean-is-true") },
  { label: "@all", kind: "function", detail: tr("ui-test-whether-every-related-boolean-is-true") },
  { label: "@count_rows", kind: "function", detail: tr("ui-count-related-rows-via-an-anchor") },
  { label: "@exists", kind: "function", detail: tr("ui-test-whether-related-rows-exist-via-an-anchor") },
  { label: "+", kind: "function", detail: tr("ui-decimal-safe-addition") },
  { label: "-", kind: "function", detail: tr("ui-decimal-safe-subtraction") },
  { label: "*", kind: "function", detail: tr("ui-decimal-safe-multiplication") },
  { label: "/", kind: "function", detail: tr("ui-decimal-safe-division") },
  { label: "^", kind: "function", detail: tr("ui-raise-to-a-power") },
  { label: "**", kind: "function", detail: tr("ui-raise-to-a-power") },
  { label: "pow", kind: "function", detail: tr("ui-raise-to-a-power") },
  { label: "sqrt", kind: "function", detail: tr("ui-square-root") },
  { label: ">", kind: "function", detail: tr("ui-greater-than-comparison") },
  { label: "<", kind: "function", detail: tr("ui-less-than-comparison") },
  { label: "=", kind: "function", detail: tr("ui-equality-comparison") },
  { label: ">=", kind: "function", detail: tr("ui-greater-than-or-equal-comparison") },
  { label: "<=", kind: "function", detail: tr("ui-less-than-or-equal-comparison") },
  { label: "min", kind: "function", detail: tr("ui-minimum-value") },
  { label: "max", kind: "function", detail: tr("ui-maximum-value") },
  { label: "abs", kind: "function", detail: tr("ui-absolute-value") },
  { label: "round", kind: "function", detail: tr("ui-round-a-decimal-value") },
  { label: "ln", kind: "function", detail: tr("ui-natural-logarithm") },
  { label: "log", kind: "function", detail: tr("ui-logarithm") },
  { label: "log10", kind: "function", detail: tr("ui-base-10-logarithm") },
  { label: "exp", kind: "function", detail: tr("ui-exponential") },
  { label: "sin", kind: "function", detail: tr("ui-sine") },
  { label: "cos", kind: "function", detail: tr("ui-cosine") },
  { label: "tan", kind: "function", detail: tr("ui-tangent") },
  { label: "#true", kind: "constant", detail: tr("ui-boolean-true") },
  { label: "#false", kind: "constant", detail: tr("ui-boolean-false") },
] as const;

const BUILTIN_LABELS = new Set(BUILTINS.map((item) => item.label));
const AGGREGATES = new Set(["@sum", "@min", "@max", "@count", "@count_distinct", "@any", "@all", "@count_rows", "@exists"]);
const OPEN_TO_CLOSE: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const CLOSE_TO_OPEN: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" };

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\n") starts.push(index + 1);
  }
  return starts;
}

function positionAt(starts: readonly number[], offset: number): SteelPosition {
  let low = 0;
  let high = starts.length;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (starts[middle] <= offset) low = middle;
    else high = middle;
  }
  return { offset, line: low + 1, column: offset - starts[low] + 1 };
}

function span(starts: readonly number[], start: number, end: number): SteelSpan {
  return { start, end, startPosition: positionAt(starts, start), endPosition: positionAt(starts, end) };
}

function isDelimiter(character: string | undefined): boolean {
  return character === undefined || /\s/.test(character) || "()[]{}\"';,".includes(character);
}

function classifyAtom(text: string): SteelTokenKind {
  if (text === "#true" || text === "#false") return "boolean";
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return "number";
  if (BUILTIN_LABELS.has(text)) return "builtin";
  return "identifier";
}

export function tokenizeSteel(source: string): SteelToken[] {
  const starts = lineStarts(source);
  const tokens: SteelToken[] = [];
  const push = (kind: SteelTokenKind, start: number, end: number) => {
    tokens.push({ kind, text: source.slice(start, end), ...span(starts, start, end) });
  };

  let index = 0;
  while (index < source.length) {
    if (/\s/.test(source[index])) {
      index += 1;
      continue;
    }
    const start = index;
    if (source[index] === ";") {
      while (index < source.length && source[index] !== "\n") index += 1;
      push("comment", start, index);
      continue;
    }
    if (source.startsWith("#|", index)) {
      index += 2;
      let depth = 1;
      while (index < source.length && depth > 0) {
        if (source.startsWith("#|", index)) {
          depth += 1;
          index += 2;
        } else if (source.startsWith("|#", index)) {
          depth -= 1;
          index += 2;
        } else {
          index += 1;
        }
      }
      push(depth === 0 ? "comment" : "invalid", start, index);
      continue;
    }
    if (source[index] === "\"") {
      index += 1;
      let terminated = false;
      while (index < source.length) {
        if (source[index] === "\\") {
          index += Math.min(2, source.length - index);
        } else if (source[index] === "\"") {
          index += 1;
          terminated = true;
          break;
        } else if (source[index] === "\n" || source[index] === "\r") {
          break;
        } else {
          index += 1;
        }
      }
      push(terminated ? "string" : "invalid", start, index);
      continue;
    }
    if (OPEN_TO_CLOSE[source[index]] || CLOSE_TO_OPEN[source[index]] || source[index] === "'" || source[index] === ",") {
      index += 1;
      push("punctuation", start, index);
      continue;
    }
    while (!isDelimiter(source[index]) && !source.startsWith("#|", index)) index += 1;
    if (index === start) index += 1;
    const text = source.slice(start, index);
    push(classifyAtom(text), start, index);
  }
  return tokens;
}

function diagnostic(
  starts: readonly number[],
  code: SteelDiagnosticCode,
  message: string,
  start: number,
  end: number,
  severity: "error" | "warning" = "error",
): SteelDiagnostic {
  return { code, message, severity, advisory: true, ...span(starts, start, end) };
}

type FormFrame = {
  open: SteelToken;
  close: string;
  head?: SteelToken;
  args: SteelToken[];
  aggregate?: SteelToken;
};

function validateCompletedForm(frame: FormFrame, close: SteelToken, source: string, starts: readonly number[], output: SteelDiagnostic[]): void {
  const formSpan = { start: frame.open.start, end: close.end };
  if (frame.aggregate) {
    const body = source.slice(frame.open.end, close.start).trim();
    const aggregate = frame.aggregate.text;
    const rowAggregate = aggregate === "@count_rows" || aggregate === "@exists";
    const shape = rowAggregate
      ? /^[-A-Za-z_][\w-]*\s+via\s+[-A-Za-z_][\w-]*$/
      : /^[-A-Za-z_][\w-]*\.[-A-Za-z_][\w-]*\s+via\s+[-A-Za-z_][\w-]*$/;
    if (!shape.test(body)) {
      const expected = rowAggregate ? "table via anchor" : "table.column via anchor";
      output.push(diagnostic(starts, "invalid-aggregate", `${aggregate} expects ${expected}.`, frame.aggregate.start, close.end));
    } else if (!/\s+via\s+/.test(body)) {
      output.push(diagnostic(starts, "invalid-aggregate", `${aggregate} requires a via anchor clause.`, frame.aggregate.start, close.end));
    }
    return;
  }
  if (!frame.head) {
    output.push(diagnostic(starts, "malformed-form", "A Steel form needs an operator or form name after '('.", formSpan.start, formSpan.end));
    return;
  }
  if (frame.head.kind !== "identifier" && frame.head.kind !== "builtin") {
    output.push(diagnostic(starts, "malformed-form", "The first item in a Steel form must be an operator or form name.", frame.head.start, frame.head.end));
    return;
  }

  const head = frame.head.text;
  const count = frame.args.length;
  const arity = (expected: string) => output.push(diagnostic(starts, "invalid-arity", `${head} expects ${expected}.`, formSpan.start, formSpan.end));
  if (head === "steel_get_column") {
    if (count !== 2 || frame.args.some((item) => item.kind !== "string")) {
      output.push(diagnostic(starts, "invalid-column-access", 'steel_get_column expects exactly two string arguments: table and column.', formSpan.start, formSpan.end));
    }
  } else if (head === "if" && count !== 3) arity("a condition, true expression, and false expression");
  else if ((head === "not" || ["sqrt", "abs", "ln", "log10", "exp", "sin", "cos", "tan"].includes(head)) && count !== 1) arity("one argument");
  else if (["^", "**", "pow"].includes(head) && count !== 2) arity("two arguments");
  else if (head === "define" && count < 2) arity("a name and a value");
  else if ((head === "let" || head === "lambda") && count < 2) arity("bindings or parameters followed by an expression");
}

export function diagnoseSteel(source: string, suppliedTokens: readonly SteelToken[] = tokenizeSteel(source)): SteelDiagnostic[] {
  const starts = lineStarts(source);
  const output: SteelDiagnostic[] = [];
  const significant = suppliedTokens.filter((token) => token.kind !== "comment");
  if (source.trim().length === 0) {
    return [diagnostic(starts, "empty-document", "Enter a Steel expression.", 0, 0)];
  }
  const first = significant[0];
  if (!first || first.text !== "(") {
    output.push(diagnostic(starts, "expected-expression", "A persisted Steel script must start with '('.", first?.start ?? 0, first?.end ?? 0));
  }
  for (const token of suppliedTokens) {
    if (token.kind !== "invalid") continue;
    const isComment = token.text.startsWith("#|");
    output.push(diagnostic(
      starts,
      isComment ? "unterminated-comment" : "unterminated-string",
      isComment ? "Block comment is not terminated with |#." : "String is not terminated before the end of the line.",
      token.start,
      token.end,
    ));
  }

  const stack: FormFrame[] = [];
  let previous: SteelToken | undefined;
  let completedTopLevel = 0;
  const topLevelTail: SteelToken[] = [];
  for (const token of significant) {
    if (token.kind === "invalid") continue;
    if (OPEN_TO_CLOSE[token.text]) {
      const aggregate = previous && AGGREGATES.has(previous.text) && previous.end === token.start ? previous : undefined;
      if (stack.length > 0 && !aggregate) {
        const parent = stack[stack.length - 1];
        const marker = { ...token, kind: "identifier" as const, text: "<form>" };
        if (!parent.head) parent.head = marker;
        else parent.args.push(marker);
      }
      stack.push({ open: token, close: OPEN_TO_CLOSE[token.text], args: [], aggregate });
    } else if (CLOSE_TO_OPEN[token.text]) {
      const frame = stack.pop();
      if (!frame || frame.close !== token.text) {
        output.push(diagnostic(starts, "unexpected-close", `Unexpected '${token.text}'.`, token.start, token.end));
        if (frame) stack.push(frame);
      } else {
        validateCompletedForm(frame, token, source, starts, output);
        if (stack.length === 0) completedTopLevel += 1;
      }
    } else if (stack.length > 0 && !(previous && AGGREGATES.has(previous.text) && token.text === "(")) {
      const frame = stack[stack.length - 1];
      if (!frame.head) frame.head = token;
      else if (token !== frame.aggregate) frame.args.push(token);
    } else if (completedTopLevel > 0) {
      topLevelTail.push(token);
    }
    previous = token;
  }
  for (const frame of stack) {
    output.push(diagnostic(starts, "unclosed-list", `Missing '${frame.close}' for '${frame.open.text}'.`, frame.open.start, frame.open.end));
  }
  if (completedTopLevel > 1) {
    const last = significant[significant.length - 1];
    output.push(diagnostic(starts, "malformed-form", "Use one top-level Steel expression per script.", first?.start ?? 0, last?.end ?? source.length));
  }
  if (topLevelTail.length > 0) {
    output.push(diagnostic(
      starts,
      "malformed-form",
      "Use one top-level Steel expression per script.",
      topLevelTail[0].start,
      topLevelTail[topLevelTail.length - 1].end,
    ));
  }
  return output.sort((left, right) => left.start - right.start || left.end - right.end || left.code.localeCompare(right.code));
}

function replacementAt(source: string, cursor: number): SteelRange {
  let start = cursor;
  let end = cursor;
  while (start > 0 && /[^\s()[\]{}\"';,]/.test(source[start - 1])) start -= 1;
  while (end < source.length && /[^\s()[\]{}\"';,]/.test(source[end])) end += 1;
  return { start, end };
}

function normalizedColumns(columns: SteelEditorContext["columns"]): SteelColumn[] {
  const unique = new Map<string, SteelColumn>();
  for (const value of columns ?? []) {
    const column = typeof value === "string" ? { name: value } : value;
    const name = column.name.trim();
    if (name && !unique.has(name)) unique.set(name, { name, type: column.type });
  }
  return [...unique.values()].sort((left, right) => left.name.localeCompare(right.name));
}

export function completeSteel(source: string, cursorPosition: number, context: SteelEditorContext = {}): SteelCompletionItem[] {
  const cursor = Math.max(0, Math.min(source.length, cursorPosition));
  const tokens = tokenizeSteel(source);
  const containing = tokens.find((token) => token.start <= cursor && cursor <= token.end);
  if (containing?.kind === "comment") return [];
  const columns = normalizedColumns(context.columns);
  const stringToken = containing?.kind === "string" || containing?.kind === "invalid" ? containing : undefined;
  if (stringToken && stringToken.text.startsWith('"')) {
    const contentStart = stringToken.start + 1;
    const hasClosingQuote = stringToken.kind === "string" && stringToken.text.endsWith('"');
    const contentEnd = hasClosingQuote ? stringToken.end - 1 : stringToken.end;
    const beforeString = source.slice(0, stringToken.start);
    const isColumnArgument = /\(\s*steel_get_column\s+"(?:\\.|[^"\\])*"\s+$/.test(beforeString);
    if (isColumnArgument && cursor >= contentStart && cursor <= contentEnd) {
      const prefix = source.slice(contentStart, cursor);
      const replacement = { start: contentStart, end: contentEnd };
      return columns
        .filter((column) => column.name.toLowerCase().startsWith(prefix.toLowerCase()))
        .map((column) => ({ label: column.name, kind: "column", detail: column.type ? `Current table column · ${column.type}` : "Current table column", insertText: column.name, replacement }));
    }
  }
  if (stringToken) {
    return [];
  }
  const before = source.slice(0, cursor);
  const secondColumnString = /\(\s*steel_get_column\s+"(?:\\.|[^"\\])*"\s+"([^"\\]*)$/.exec(before);
  if (secondColumnString) {
    const prefix = secondColumnString[1];
    const replacement = { start: cursor - prefix.length, end: cursor };
    return columns
      .filter((column) => column.name.toLowerCase().startsWith(prefix.toLowerCase()))
      .map((column) => ({ label: column.name, kind: "column", detail: column.type ? `Current table column · ${column.type}` : "Current table column", insertText: column.name, replacement }));
  }

  const replacement = replacementAt(source, cursor);
  const prefix = source.slice(replacement.start, cursor).toLowerCase();
  const items: SteelCompletionItem[] = BUILTINS
    .filter((item) => item.label.toLowerCase().startsWith(prefix))
    .map((item) => ({ ...item, insertText: item.insertText ?? item.label, replacement }));

  for (const column of columns) {
    if (!column.name.toLowerCase().includes(prefix)) continue;
    const quotedTable = JSON.stringify(context.currentTable ?? "table_name");
    const quotedColumn = JSON.stringify(column.name);
    items.push({
      label: column.name,
      kind: "column",
      detail: column.type ? `Current table column · ${column.type}` : "Current table column",
      insertText: `(steel_get_column ${quotedTable} ${quotedColumn})`,
      replacement,
    });
  }
  return items;
}

export function analyzeSteelDocument(source: string, cursorPosition: number, context: SteelEditorContext = {}): SteelDocumentAnalysis {
  const tokens = tokenizeSteel(source);
  return {
    tokens,
    diagnostics: diagnoseSteel(source, tokens),
    completions: completeSteel(source, cursorPosition, context),
    validationAuthority: "server",
  };
}

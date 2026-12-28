import type { RowRevision } from "@/records/lib/rowRevision";
import type { CarryForwardAllocation } from "./accounting.ts";
import { amountOf } from "../../../shared/utils/money.ts";

/** One stored carry-forward line, as the record API returns it. */
export type CarryLineRow = {
  id: string;
  revision: RowRevision;
  transferId: string;
  label: string;
  kind: string;
  groupBy: string;
  take: string;
  takeAmount: string;
  takeQuantity: string;
  whenSign: string;
  targetMode: string;
  targetAccountId: string;
  /** Number of the target account; empty when it is not known. */
  targetNumber: string;
  counterAccountId: string;
  counterNumber: string;
  rewriteFrom: string;
};

export type CarryConditionRow = {
  id: string;
  revision: RowRevision;
  lineId: string;
  attribute: string;
  operator: string;
  value: string;
};

export type CarrySign = "any" | "positive" | "negative";

/** Which accounts of the previous year a stream reads. */
export type CarrySource =
  | { kind: "balance-sheet" }
  | { kind: "income" }
  | { kind: "accounts"; accounts: string[] };

export type CarryTarget = { kind: "account"; number: string } | { kind: "same" };

/** A line the stream screen edits: accounts into one target. */
export type SimpleLine = { kind: "simple"; source: CarrySource; except: string[]; sign: CarrySign; target: CarryTarget; counterAccount?: string };
/** An amount typed from the balance sheet into one account. */
export type TypedLine = { kind: "typed"; amount: string; target: string; counterAccount?: string };
/** Anything else; it is edited in the records. */
export type OtherLine = { kind: "other" };
export type CarryLineShape = SimpleLine | TypedLine | OtherLine;

export type CarryLine = { row: CarryLineRow; conditions: CarryConditionRow[]; shape: CarryLineShape };

export type CarryCondition = { attribute: string; operator: string; value: string };

const BALANCE_SHEET = ["A", "P"];
const INCOME = ["N", "V"];

function sameSet(values: string[], wanted: string[]): boolean {
  return values.length === wanted.length && wanted.every((value) => values.includes(value));
}

/** How the stream screen can show a line; lines it cannot edit are "other". */
export function lineShape(row: CarryLineRow, conditions: CarryConditionRow[]): CarryLineShape {
  const other: OtherLine = { kind: "other" };
  const counter = row.counterNumber ? { counterAccount: row.counterNumber } : {};
  if (row.counterAccountId && !row.counterNumber) return other;
  if (row.rewriteFrom.trim() || row.takeQuantity.trim()) return other;
  if (row.kind === "manual") {
    if (row.take !== "fixed" || row.groupBy !== "total" || row.whenSign !== "any" || row.targetMode !== "fixed" || conditions.length > 0) return other;
    if (!row.targetNumber || !row.takeAmount.trim()) return other;
    return { kind: "typed", amount: row.takeAmount.trim(), target: row.targetNumber, ...counter };
  }
  if (row.kind !== "query" || row.takeAmount.trim()) return other;
  const sign = row.whenSign as CarrySign;
  if (sign === "any" ? row.take !== "rest" : (sign !== "positive" && sign !== "negative") || row.take !== "all") return other;
  let target: CarryTarget;
  if (row.targetMode === "same" && !row.targetAccountId) target = { kind: "same" };
  else if (row.targetMode === "fixed" && row.targetNumber) target = { kind: "account", number: row.targetNumber };
  else return other;
  const accounts: string[] = [];
  const except: string[] = [];
  const classes: string[] = [];
  for (const condition of conditions) {
    const value = condition.value.trim();
    if (condition.attribute === "account" && condition.operator === "under") accounts.push(value);
    else if (condition.attribute === "account" && condition.operator === "not") except.push(value);
    else if (condition.attribute === "class" && condition.operator === "is") classes.push(value.toUpperCase());
    else return other;
  }
  let source: CarrySource;
  if (classes.length === 0) source = { kind: "accounts", accounts };
  else if (accounts.length > 0) return other;
  else if (sameSet(classes, BALANCE_SHEET)) source = { kind: "balance-sheet" };
  else if (sameSet(classes, INCOME)) source = { kind: "income" };
  else return other;
  return { kind: "simple", source, except, sign, target, ...counter };
}

/** The condition rows a simple line is stored as. */
export function lineConditions(line: SimpleLine): CarryCondition[] {
  const sources = line.source.kind === "balance-sheet" ? BALANCE_SHEET.map((value) => ({ attribute: "class", operator: "is", value }))
    : line.source.kind === "income" ? INCOME.map((value) => ({ attribute: "class", operator: "is", value }))
    : line.source.accounts.map((value) => ({ attribute: "account", operator: "under", value }));
  return [...sources, ...line.except.map((value) => ({ attribute: "account", operator: "not", value }))];
}

/** The line record of a shape. A stream without a sign takes what the more
 *  precise streams leave; one with a sign takes its accounts whole, and the
 *  accounts it skips stay for the others. */
export function lineRecord(transferId: string, line: SimpleLine | TypedLine, targetAccountId: string, counterAccountId = ""): Record<string, string> {
  const common = { counter_account: counterAccountId, transfer_id: transferId, label: "", take_quantity: "", rewrite_from: "" };
  if (line.kind === "typed") {
    return { ...common, kind: "manual", group_by: "total", take: "fixed", take_amount: line.amount, when_sign: "any", target_mode: "fixed", target_account: targetAccountId };
  }
  return {
    ...common, kind: "query", group_by: "account", take: line.sign === "any" ? "rest" : "all", take_amount: "", when_sign: line.sign,
    target_mode: line.target.kind === "same" ? "same" : "fixed", target_account: line.target.kind === "same" ? "" : targetAccountId,
  };
}

function conditionKey(condition: CarryCondition): string {
  const value = condition.attribute === "class" ? condition.value.trim().toUpperCase() : condition.value.trim();
  return `${condition.attribute}|${condition.operator}|${value}`;
}

/** Condition rows to add and to delete so a line holds `wanted`. */
export function conditionChanges(existing: CarryConditionRow[], wanted: CarryCondition[]): { create: CarryCondition[]; remove: CarryConditionRow[] } {
  const keep = new Set<string>();
  const remove: CarryConditionRow[] = [];
  const wantedKeys = new Set(wanted.map(conditionKey));
  for (const row of existing) {
    const key = conditionKey(row);
    if (wantedKeys.has(key) && !keep.has(key)) keep.add(key);
    else remove.push(row);
  }
  const create = wanted.filter((condition, index) => !keep.has(conditionKey(condition))
    && wanted.findIndex((other) => conditionKey(other) === conditionKey(condition)) === index);
  return { create, remove };
}

/** One part of what flows into a target account. */
export type StreamEntry = { source: string; amount: string; lineId: string; quantity: string; denomination: string; isCounter: boolean };

/** Everything that flows into one target account. */
export type Stream = { target: string; entries: StreamEntry[]; lines: CarryLine[] };

export type StreamsView = {
  streams: Stream[];
  /** Accounts carried to the same account, where nothing else flows in. */
  unchanged: { lines: CarryLine[]; entries: StreamEntry[] };
  /** Lines with many targets that the screen does not edit, such as rewrites. */
  others: CarryLine[];
};

const byNumber = (left: string, right: string) => left.localeCompare(right, undefined, { numeric: true });

function entry(allocation: CarryForwardAllocation): StreamEntry {
  return {
    source: allocation.source_account, amount: amountOf(allocation.amount), lineId: allocation.line_id,
    quantity: amountOf(allocation.quantity), denomination: allocation.denomination_currency, isCounter: allocation.is_counter,
  };
}

/** One stream per target account of a transfer, built from its lines and
 *  what they carry. */
export function buildStreams(lines: CarryLine[], allocations: CarryForwardAllocation[]): StreamsView {
  const streams = new Map<string, Stream>();
  const stream = (target: string) => {
    let found = streams.get(target);
    if (!found) { found = { target, entries: [], lines: [] }; streams.set(target, found); }
    return found;
  };
  const byId = new Map(lines.map((line) => [line.row.id, line]));
  const unchanged: StreamsView["unchanged"] = { lines: [], entries: [] };
  const others: CarryLine[] = [];
  for (const line of lines) {
    if (line.row.targetMode === "fixed" && line.row.targetNumber) stream(line.row.targetNumber).lines.push(line);
    else if (line.row.targetMode === "same") unchanged.lines.push(line);
    else others.push(line);
  }
  const same = (allocation: CarryForwardAllocation) => !allocation.is_counter && byId.get(allocation.line_id)?.row.targetMode === "same";
  for (const allocation of allocations) if (!same(allocation)) stream(allocation.target_account).entries.push(entry(allocation));
  for (const allocation of allocations) {
    if (!same(allocation)) continue;
    const found = streams.get(allocation.target_account);
    (found ? found.entries : unchanged.entries).push(entry(allocation));
  }
  for (const found of streams.values()) found.entries.sort((left, right) => byNumber(left.source, right.source));
  unchanged.entries.sort((left, right) => byNumber(left.source, right.source));
  return { streams: [...streams.values()].sort((left, right) => byNumber(left.target, right.target)), unchanged, others };
}

/** Where a left-behind account goes: added to the plain stream into `target`
 *  when there is one, otherwise a new stream. `target` equal to the account
 *  carries it to the same account. */
export function assignAccount(lines: CarryLine[], account: string, target: string): { line?: CarryLine; shape: SimpleLine } {
  const wanted: CarryTarget = target === account ? { kind: "same" } : { kind: "account", number: target };
  const line = lines.find((candidate) => {
    const shape = candidate.shape;
    if (shape.kind !== "simple" || shape.sign !== "any" || shape.source.kind !== "accounts") return false;
    return wanted.kind === "same" ? shape.target.kind === "same" : shape.target.kind === "account" && shape.target.number === wanted.number;
  });
  if (line && line.shape.kind === "simple" && line.shape.source.kind === "accounts") {
    const accounts = line.shape.source.accounts.includes(account) ? line.shape.source.accounts : [...line.shape.source.accounts, account];
    return { line, shape: { ...line.shape, source: { kind: "accounts", accounts }, except: line.shape.except.filter((value) => value !== account) } };
  }
  return { shape: { kind: "simple", source: { kind: "accounts", accounts: [account] }, except: [], sign: "any", target: wanted } };
}

export function carryLineChanged(initial: SimpleLine | TypedLine, line: SimpleLine | TypedLine) {
  function values(value: SimpleLine | TypedLine) {
    return value.kind === "typed"
      ? [value.kind, value.amount, value.target, value.counterAccount || ""]
      : [value.kind, value.source.kind, value.source.kind === "accounts" ? value.source.accounts : [],
        value.except, value.sign, value.target.kind, value.target.kind === "account" ? value.target.number : "", value.counterAccount || ""];
  }
  return JSON.stringify(values(line)) !== JSON.stringify(values(initial));
}

/** Where an editor is open: a line of a stream, a new line of a stream, or a new stream. */
export type LineSelection = {
  key: string;
  draft: { line: SimpleLine | TypedLine; existing?: CarryLine };
  targetEditable: boolean;
};

export type LineDraft = LineSelection["draft"] & { onDirty: (dirty: boolean) => void };
export type CarryEditor =
  | (LineSelection & { draft: LineDraft; dirty: boolean })
  | { key: string; initial: string; target: string }
  | null;

export function carryEditorDirty(editor: CarryEditor) {
  return !!editor && ("draft" in editor ? editor.dirty : editor.target !== editor.initial);
}

export function afterCarryWrite(current: CarryEditor, submitted: CarryEditor, result: "balance-sheet" | void) {
  return result === "balance-sheet" || current !== submitted ? current : null;
}

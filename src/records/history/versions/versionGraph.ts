import type { MoneyRounding } from "../../../shared/utils/protocolEnums.ts";
import type { OverrideSource } from "../../lib/computedScripts.ts";
import type { DuplicateMovement } from "../../lib/recordDuplicate.ts";
import type { Movement } from "../LedgerMovements.tsx";
import { sameCell, type RecordCell, type RecordFieldKind } from "../../lib/recordCell.ts";

export type VersionField = {
  key: string;
  name: string;
  label?: string | null;
  fieldType: RecordFieldKind;
  value: RecordCell | null;
};

// Names can be reused after a drop. Only the server's column identity survives renames.
function compareFields(left: VersionField[], right: VersionField[]) {
  const before = new Map(left.map((field) => [field.key, field]));
  const after = new Map(right.map((field) => [field.key, field]));
  return [...new Set([...before.keys(), ...after.keys()])].map((key) => {
    const first = before.get(key);
    const second = after.get(key);
    const changed = !first || !second || !sameCell(first.value, second.value) ||
      first.name !== second.name || first.label !== second.label ||
      first.fieldType !== second.fieldType;
    return { key, first, second, changed };
  });
}

export type VersionInfo = {
  snapshotId: string; rootTable: string; rootId: string; number: string;
  name: string; actor: string; createdAt: string;
};

export function versionTitle(info: VersionInfo) {
  return `${info.rootTable} #${info.rootId} · #${info.number} · ${info.name}`;
}
export type VersionList = { versions: VersionInfo[]; buttons: string[]; manual: boolean };
export type VersionTarget = { profile: string; table: string; id?: string };
export type VersionTable = {
  tableId: string; table: string; tableVersionId: string; number: string; rowCount: string;
};
export type VersionRow = { tableVersionId: string; rowId: string; relationPath: number[] };
export type VersionRelation = { tableVersionId?: string; rowId?: string; key: string | null; column: string; incoming: boolean; baseline: boolean; capturedAt: string | null; index: number };

export type VersionMember = {
  table: string;
  id: string;
  movements: Movement[];
  tableId: string;
  tableVersionId?: string;
  deferred?: boolean;
  relationPath?: number[];
  revision: string;
  label: string[];
  baseline: boolean;
  capturedAt: string | null;
  fields: VersionField[];
  postings: DuplicateMovement[];
  metadata: Record<string, { currency: string | null; rounding: MoneyRounding }>;
  relations: VersionRelation[];
  calculations: { key: string | null; column: string; formula: string; inputs: number[] }[];
  overrides: {
    column: string; source: typeof OverrideSource[keyof typeof OverrideSource];
    expected: string; actual: string; at: string; by: string | null;
  }[];
};

export function tableTitle(table: VersionTable) {
  return `${table.table} · V${table.number}`;
}

export function memberTitle(row: VersionMember, tables?: VersionTable[]) {
  const table = !row.baseline && tables?.find(item =>
    item.tableId === row.tableId && item.tableVersionId === row.tableVersionId);
  return `${table ? tableTitle(table) : row.table} #${row.id}`;
}

// A held copy can have the same table and row as another copy. Its path
// always starts at the active row that opened the first limited overview.
export function deferredRow(target: VersionMember, selected: VersionMember, origin?: VersionRow): VersionRow | undefined {
  if (!target.deferred || !target.relationPath?.length) return;
  if (origin) return { ...origin, relationPath: target.relationPath };
  if (!selected.tableVersionId || selected.baseline) return;
  return { tableVersionId: selected.tableVersionId, rowId: selected.id, relationPath: target.relationPath };
}

export function versionActions(list: VersionList | undefined, revision: string | undefined, token: string | undefined) {
  if (!revision || revision === "0" || !token || !list) return { manual: false, buttons: [] };
  return { manual: list.manual, buttons: list.buttons };
}

export type Selection = [number | undefined, number | undefined];

type Participant = { index?: number; members: VersionMember[] };

// Two snapshots opened from the same participant can contain different copies
// of that record. Only pair them automatically when both sides agree.
export function participantSelection(first: Participant, second?: Participant): Selection {
  const index = first.index ?? 0;
  const left = first.members[index];
  const right = second?.members[second.index ?? 0];
  if (!second || !left || !right || matchMember(left, second.members) !== (second.index ?? 0)
    || matchMember(right, first.members) !== index) {
    return [index, undefined];
  }
  return [index, second.index ?? 0];
}

function sameRecord(a: VersionMember, b: VersionMember) {
  return !a.deferred && !b.deferred && a.tableId === b.tableId && a.id === b.id && a.baseline === b.baseline;
}

// One SKU can appear as today's row and as several separately accepted copies.
// Pair only the same record, preferring the same link on the other parent.
export function matchMember(
  selected: VersionMember, other: VersionMember[], parent?: VersionMember, via?: VersionRelation,
): number | undefined {
  if (via) {
    if (!parent) return;
    const matches = parent.relations.filter((edge) =>
      edge.key === via.key && (via.key !== null || edge.column === via.column)
        && edge.incoming === via.incoming && edge.baseline === via.baseline
        && sameRecord(selected, other[edge.index]));
    return matches.length === 1 ? matches[0].index : undefined;
  }
  const matches = other.flatMap((item, index) => sameRecord(item, selected) ? [index] : []);
  if (matches.length === 1) return matches[0];
  const exact = matches.filter((index) => other[index].revision === selected.revision
    && other[index].capturedAt === selected.capturedAt);
  return exact.length === 1 ? exact[0] : undefined;
}

export function compareMembers(left?: VersionMember, right?: VersionMember) {
  return compareFields(left?.fields ?? [], right?.fields ?? []).map((pair) => {
    const a = left?.metadata[pair.key], b = right?.metadata[pair.key];
    const first = left?.overrides.find((item) => item.column === pair.first?.name);
    const second = right?.overrides.find((item) => item.column === pair.second?.name);
    const before = left?.calculations.find((item) => item.key === pair.key);
    const after = right?.calculations.find((item) => item.key === pair.key);
    const changed = pair.changed || a?.currency !== b?.currency || a?.rounding !== b?.rounding
      || first?.source !== second?.source || first?.expected !== second?.expected || first?.actual !== second?.actual
      || before?.formula !== after?.formula;
    return { ...pair, changed };
  });
}

import type { MoneyRounding } from "../../../shared/utils/protocolEnums.ts";
import type { OverrideSource } from "../../lib/computedScripts.ts";
import type { DuplicateMovement } from "../../lib/recordDuplicate.ts";
import type { LedgerPosition } from "../LedgerMovements.tsx";
import { compareFields, type TimelineField } from "../timelineFields.ts";

export type VersionInfo = { number: string; name: string; actor: string; createdAt: string };
export type VersionList = { versions: VersionInfo[]; buttons: string[]; manual: boolean };
export type VersionTarget = { profile: string; table: string; id: string };
export type VersionRelation = { column: string; incoming: boolean; baseline: boolean; index: number };

export type VersionMember = Pick<LedgerPosition, "table" | "id" | "version" | "movements"> & {
  tableId: string;
  revision: string;
  label: string[];
  baseline: boolean;
  capturedAt: string | null;
  fields: TimelineField[];
  postings: DuplicateMovement[];
  metadata: Record<string, { currency: string | null; rounding: MoneyRounding }>;
  relations: VersionRelation[];
  calculations: { column: string; formula: string; inputs: number[] }[];
  overrides: {
    column: string; source: typeof OverrideSource[keyof typeof OverrideSource];
    expected: string; actual: string; at: string; by: string | null;
  }[];
};

export function versionActions(list: VersionList | undefined, revision: string | undefined) {
  if (!revision || revision === "0" || !list) return { manual: false, buttons: [] };
  return { manual: list.manual, buttons: list.buttons };
}

export type Selection = [number | undefined, number | undefined];

function sameRecord(a: VersionMember, b: VersionMember) {
  return a.tableId === b.tableId && a.id === b.id && a.baseline === b.baseline;
}

// One SKU can appear as today's row and as several separately accepted copies.
// Pair only the same record, preferring the same link on the other parent.
export function matchMember(
  selected: VersionMember, other: VersionMember[], parent?: VersionMember, via?: VersionRelation,
): number | undefined {
  if (parent && via) {
    const matches = parent.relations.filter((edge) =>
      edge.column === via.column && edge.incoming === via.incoming && edge.baseline === via.baseline
        && sameRecord(selected, other[edge.index]));
    if (matches.length === 1) return matches[0].index;
  }
  const matches = other.flatMap((item, index) => sameRecord(item, selected) ? [index] : []);
  if (matches.length === 1) return matches[0];
  const exact = matches.filter((index) => other[index].revision === selected.revision
    && other[index].version === selected.version && other[index].capturedAt === selected.capturedAt);
  return exact.length === 1 ? exact[0] : undefined;
}

export function compareMembers(left?: VersionMember, right?: VersionMember) {
  return compareFields(left?.fields ?? [], right?.fields ?? []).map((pair) => {
    const a = left?.metadata[pair.key], b = right?.metadata[pair.key];
    return { ...pair, changed: pair.changed || a?.currency !== b?.currency || a?.rounding !== b?.rounding };
  });
}

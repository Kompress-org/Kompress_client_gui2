import type { CompanySource } from "./companies.ts";
import type { ResolvedLink } from "./linkVersions.ts";

export const CheckOutcome = { Changed: 1, Terminated: 2, NotFound: 3, Unavailable: 4 } as const;
export const ApplyOutcome = { Applied: 1, Stale: 2, NotFound: 3, Unavailable: 4, Rejected: 5, Kept: 6 } as const;
export type CompanyTarget = { profile_name: string; table_name: string; link_column: string };
export type CompanyChange = {
  rowId: string;
  source: CompanySource;
  outcome: typeof CheckOutcome[keyof typeof CheckOutcome];
  link: ResolvedLink;
  proposal: string | null;
};
export type CompanyUpdatePage = { updates: CompanyChange[]; next: string };
export type CompanyApproval = { proposal: string; keep_current: boolean; expected_affected_profiles: string[] };
export type CompanyResult = { rowId: string; outcome: typeof ApplyOutcome[keyof typeof ApplyOutcome]; error: string };
export type CompanyGroup = { target: CompanyTarget; labels: Record<string, string>; rows: CompanyChange[] };

export function canApprove(row: CompanyChange) {
  const { status, saved, newer } = row.link;
  return Boolean(row.proposal && (status === 1 || status === "SUPERSEDED") && saved && newer
    && typeof saved.version === "string" && typeof newer.version === "string"
    && /^[1-9]\d*$/.test(saved.version) && /^[1-9]\d*$/.test(newer.version)
    && BigInt(newer.version) > BigInt(saved.version)
    && Array.isArray(newer.changed_fields) && newer.changed_fields.every(column =>
      Object.hasOwn(saved.data, column) && Object.hasOwn(newer.data, column))
    && (row.outcome === CheckOutcome.Changed || row.outcome === CheckOutcome.Terminated));
}

export async function collectCompanyChanges(
  read: (cursor: string) => Promise<CompanyUpdatePage>,
  current: () => boolean,
): Promise<CompanyChange[]> {
  const rows: CompanyChange[] = [];
  let cursor = "0";
  while (current()) {
    const { updates, next } = await read(cursor);
    rows.push(...updates);
    if (next === "0") break;
    if (BigInt(next) <= BigInt(cursor)) throw new Error("Invalid company update cursor");
    cursor = next;
  }
  return rows;
}

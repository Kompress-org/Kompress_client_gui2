import type { CompanyDetails, CompanySource } from "./companies.ts";

export const CheckOutcome = { Changed: 1, Terminated: 2, NotFound: 3, Unavailable: 4 } as const;
export const ApplyOutcome = { Applied: 1, Stale: 2, NotFound: 3, Unavailable: 4, Rejected: 5, Kept: 6 } as const;
export type CompanyTarget = { profile_name: string; table_name: string; link_column: string };
export type CompanyChange = {
  rowId: string;
  source: CompanySource;
  outcome: typeof CheckOutcome[keyof typeof CheckOutcome];
  current: CompanyDetails;
  proposed: CompanyDetails | null;
  changedFields: number[];
  proposal: string | null;
  acceptedVersion: string | null;
  proposedVersion: string | null;
};
export type CompanyUpdatePage = { updates: CompanyChange[]; next: string };
export type CompanyApproval = { proposal: string; keep_current: boolean; expected_affected_profiles: string[] };
export type CompanyResult = { rowId: string; outcome: typeof ApplyOutcome[keyof typeof ApplyOutcome]; error: string };
export type CompanyGroup = { target: CompanyTarget; labels: Record<string, string>; rows: CompanyChange[] };

// CompanyField values in companies.proto. The wire order differs from the snapshot hash order.
const fields: Record<number, keyof CompanyDetails> = {
  1: "name", 2: "registration_number", 3: "country_code", 4: "address", 5: "street",
  6: "postal_code", 7: "city", 8: "vat_id", 9: "legal_form", 10: "status",
  11: "established_on", 12: "terminated_on", 13: "headquarters_address",
  14: "registration_authority", 15: "tax_id",
};

export function changedCompanyFields(row: CompanyChange) {
  return row.changedFields.map(id => fields[id]).filter(Boolean);
}

export function canApprove(row: CompanyChange) {
  return Boolean(row.proposal && row.proposed && row.changedFields.length
    && row.acceptedVersion && row.proposedVersion
    && /^[1-9]\d*$/.test(row.acceptedVersion) && /^[1-9]\d*$/.test(row.proposedVersion)
    && BigInt(row.proposedVersion) > BigInt(row.acceptedVersion)
    && row.changedFields.every(id => fields[id])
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
    if (BigInt(next) <= BigInt(cursor)) throw new Error("Invalid registry cursor");
    cursor = next;
  }
  return rows;
}

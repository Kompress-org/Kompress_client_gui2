import type { CompanySource } from "./companies.ts";
import type { ResolvedLink } from "./linkVersions.ts";
import type { RecordChangePreview } from "./recordChanges.ts";

export const CheckOutcome = { Changed: 1, Terminated: 2, NotFound: 3, Unavailable: 4 } as const;
export const ApplyOutcome = { Applied: 1, Stale: 2, NotFound: 3, Unavailable: 4, Rejected: 5, Kept: 6 } as const;
export type CompanyTarget = { profile_name: string; table_name: string; link_column: string };
export type CompanyChange = {
  rowId: string;
  source: CompanySource;
  outcome: typeof CheckOutcome[keyof typeof CheckOutcome];
  link: ResolvedLink;
  proposal: string | null;
  requiresImpactReview: boolean;
};
export type CompanyUpdatePage = { updates: CompanyChange[]; next: string };
export type CompanyApproval = { proposal: string; keep_current: boolean; expected_affected_profiles: string[]; preview_token: string };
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

type CompanyImpact = RecordChangePreview & { id: string; owner: null };

/** Finish all confirmations before the first write. Each token belongs to one exact proposal. */
export async function prepareCompanyApprovals(rows: readonly CompanyChange[], keepCurrent: boolean, review: {
  current: () => boolean;
  profiles: (rowId: string) => Promise<string[]>;
  confirmProfiles: (profiles: string[]) => Promise<boolean>;
  preview: (proposal: string, profiles: string[]) => Promise<RecordChangePreview>;
  confirmImpacts: (previews: CompanyImpact[]) => Promise<boolean>;
}): Promise<CompanyApproval[] | null> {
  if (!review.current() || !rows.length || !rows.every(canApprove)) return null;
  const approvals = await Promise.all(rows.map(async row => ({
    proposal: row.proposal!, keep_current: keepCurrent, preview_token: "",
    expected_affected_profiles: keepCurrent ? [] : await review.profiles(row.rowId),
  })));
  const profiles = [...new Set(approvals.flatMap(a => a.expected_affected_profiles))];
  if (!review.current() || (profiles.length && !await review.confirmProfiles(profiles))) return null;
  const previews: CompanyImpact[] = [];
  for (const [index, row] of rows.entries()) {
    if (keepCurrent || !row.requiresImpactReview) continue;
    if (!review.current()) return null;
    const approval = approvals[index];
    const preview = await review.preview(approval.proposal, approval.expected_affected_profiles);
    previews.push({ ...preview, id: row.rowId, owner: null });
    approval.preview_token = preview.preview_token;
  }
  if (!review.current() || (previews.length && !await review.confirmImpacts(previews))) return null;
  return review.current() ? approvals : null;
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

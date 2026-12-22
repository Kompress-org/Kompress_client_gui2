import { permissionsPermit, type Permission } from "../../auth/authz.ts";
import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";
import { rateRatio, type AcceptedRate } from "./rateReview.ts";

/** A rate the saved record keeps although picking it again now gives another one. */
export type ChangedRate = {
  rate_column: string;
  used: AcceptedRate;
  current: AcceptedRate;
  refreshable: boolean;
};

export function canViewChangedRates(profile: string, table: string, id: string, permissions: Permission[]) {
  return !!profile.trim() && profile !== "global" && !!table.trim() && normalizeRecordId(id) === id
    && permissionsPermit(permissions, `exchange-rates:${profile}`, "read")
    && !permissionsPermit(permissions, `exchange-rates:${profile}`, "deny_read");
}

/** The same number published for another day differs only in its date, so the date is shown. */
export function changedRatios({ used, current }: ChangedRate, date: (value: string) => string) {
  const before = rateRatio(used);
  const after = rateRatio(current);
  return before === after
    ? { used: `${before} (${date(used.rate_date)})`, current: `${after} (${date(current.rate_date)})` }
    : { used: before, current: after };
}

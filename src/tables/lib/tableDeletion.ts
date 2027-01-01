import type { TableDeletionPlan, TableDeletionReview } from "../api.ts";

type DeletionApi = {
  getTableDeletionPlan: (profile: string, table: string) => Promise<TableDeletionPlan>;
  deleteTable: (profile: string, table: string, review: TableDeletionReview) => Promise<{ success: boolean; message: string }>;
};

export type DeletionOutcome =
  | { kind: "deleted" }
  /** `plan` is what a new review starts from, and `planError` why there is none. */
  | { kind: "refused"; error: unknown; plan: TableDeletionPlan | null; planError?: unknown };

/**
 * Deletes the table of the plan the person confirmed, with what that plan showed. When it is
 * refused, the next plan is only read. It is another review, so nothing is deleted with it here.
 */
export async function deleteReviewedTable(
  profile: string, table: string, reviewed: TableDeletionPlan, api: DeletionApi,
): Promise<DeletionOutcome> {
  let error: unknown;
  try {
    const { tableId, reviewToken } = reviewed;
    const result = await api.deleteTable(profile, table, { tableId, reviewToken });
    if (result.success) return { kind: "deleted" };
    error = result.message;
  } catch (cause) {
    error = cause;
  }
  try {
    return { kind: "refused", error, plan: await api.getTableDeletionPlan(profile, table) };
  } catch (planError) {
    return { kind: "refused", error, plan: null, planError };
  }
}

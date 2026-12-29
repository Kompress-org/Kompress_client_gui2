import { invoke } from "@/shared/api/transport";
import type { Answer } from "../../answers/model";
import type { ProviderApproval } from "../../postman/model";
import type { Checklist, Item, Link } from "./model";

/** A received document and the year whose tables are offered for what is missing. */
export type ChecklistTarget = { profile_name: string; channel: string; id: string; year: string };
/** `tellSupplier` goes out once with the decision and is never repeated by itself. */
export type DecisionRequest = { approval: ProviderApproval; note: string; withOpenItems: boolean; tellSupplier: Answer | null };

export const checklistApi = {
  read: (target: ChecklistTarget) => invoke<Checklist>("einvoicing_get_checklist", { target }),
  setNeeded: (target: ChecklistTarget, { kind, row }: Pick<Item, "kind" | "row">, needed: boolean) =>
    invoke<Checklist>("einvoicing_set_item_needed", { target, kind, row, needed }),
  createMissing: (target: ChecklistTarget) => invoke<{ checklist: Checklist; created: Link[] }>("einvoicing_create_missing", { target }),
  /** Saved with us first. The answer does not wait for iPoštár. */
  decide: (target: ChecklistTarget, request: DecisionRequest) => invoke<Checklist>("einvoicing_decide", { target, ...request }),
};

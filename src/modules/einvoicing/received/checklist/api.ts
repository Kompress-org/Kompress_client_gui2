import { invoke } from "@/shared/api/transport";
import type { Deciding } from "../../answers/decisions";
import type { Checklist, Item, Link } from "./model";

/** A received document and the year whose tables are offered for what is missing. */
export type ChecklistTarget = { profile_name: string; channel: string; id: string; year: string };

export const checklistApi = {
  read: (target: ChecklistTarget) => invoke<Checklist>("einvoicing_get_checklist", { target }),
  setNeeded: (target: ChecklistTarget, { kind, row }: Pick<Item, "kind" | "row">, needed: boolean) =>
    invoke<Checklist>("einvoicing_set_item_needed", { target, kind, row, needed }),
  createMissing: (target: ChecklistTarget) => invoke<{ checklist: Checklist; created: Link[] }>("einvoicing_create_missing", { target }),
  /** Saved with us first, the answer does not wait for iPoštár. With `withOpenItems` the person knows that something is still open. */
  decide: (target: ChecklistTarget, request: Deciding & { withOpenItems: boolean }) => invoke<Checklist>("einvoicing_decide", { target, ...request }),
};

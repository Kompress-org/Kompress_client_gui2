import { invoke } from "@/shared/api/transport";
import type { PricingChoice } from "@/modules/pricing/lib/pricing";
import type { RecordStatus } from "../lib/lifecycle";
import type { OwnerMovePreview } from "../lib/ownerMoves";
import type { ValueOverride } from "../api";
import type { RowRevision } from "../lib/rowRevision";
import type { Confirmation, Edit, ProtectedRecord, Review } from "./model";

export type Written = { success: boolean; message?: string; inserted_id?: string; updated_id?: string;
  row_revision?: RowRevision; value_overrides?: ValueOverride[] };

export const protectionApi = {
  status: (record: ProtectedRecord) => invoke<RecordStatus>("record_status", record),
  review: (record: ProtectedRecord, revision: string, columns: string[], newLine: boolean) =>
    invoke<Review>("review_record_protection", { record, revision, columns, newLine }),
  copy: (record: ProtectedRecord, revision: string, confirmation: Confirmation) =>
    invoke<{ id: string; revision: string; omitted: { table: string; count: number }[] }>(
      "copy_issued_invoice", { record, revision, confirmation }, "editor"),
  changes: (profile: string, table: string, pricingChoices: PricingChoice[] | null) => ({
    apply: (edit: Edit, confirmation: Confirmation, reviewToken: string | null) =>
      invoke<Written>("protected_change", { profile, table, edit, confirmation, pricingChoices, reviewToken }, "editor"),
    preview: (edit: Edit, confirmation: Confirmation) =>
      invoke<OwnerMovePreview>("protected_change", { profile, table, edit, confirmation, pricingChoices, reviewToken: "" }, "editor"),
  }),
};

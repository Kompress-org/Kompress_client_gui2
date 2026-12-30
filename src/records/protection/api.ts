import { invoke } from "@/shared/api/transport";
import type { RecordStatus } from "../lib/lifecycle";
import type { Confirmation, ProtectedRecord, Review } from "./model";

export const protectionApi = {
  status: (record: ProtectedRecord) => invoke<RecordStatus>("record_status", record),
  review: (record: ProtectedRecord, revision: string, columns: string[], newLine: boolean) =>
    invoke<Review>("review_record_protection", { record, revision, columns, newLine }),
  copy: (record: ProtectedRecord, revision: string, confirmation: Confirmation) =>
    invoke<{ id: string; revision: string; omitted: { table: string; count: number }[] }>(
      "copy_issued_invoice", { record, revision, confirmation }),
};

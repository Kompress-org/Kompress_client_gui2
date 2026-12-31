import { invoke } from "@/shared/api/transport";
import type { RecordStatus } from "../lib/lifecycle";
import type { Confirmation, ProtectedRecord, Review } from "./model";

export const protectionApi = {
  status: (record: ProtectedRecord) => invoke<RecordStatus>("record_status", record),
  review: (record: ProtectedRecord, revision: string) =>
    invoke<Review>("review_record_protection", { record, revision }),
  unlock: (record: ProtectedRecord, revision: string, confirmation: Confirmation) =>
    invoke<RecordStatus>("unlock_record", { record, revision, confirmation }),
  relock: (record: ProtectedRecord, unlockId: string) => invoke<void>("relock_record", { record, unlockId }),
  copy: (record: ProtectedRecord, revision: string, confirmation: Confirmation) =>
    invoke<{ id: string; revision: string; omitted: { table: string; count: number }[] }>(
      "copy_issued_invoice", { record, revision, confirmation }),
};

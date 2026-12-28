import { recordHeading } from "@/modules/connect_tables/review/sourceState";
import { RecordButton } from "@/modules/connect_tables/review/RecordButton";
import { rowLabel } from "@/modules/connect_tables/review/values";
import type { Taken } from "./state";

/** The first record this document became in the person's own tables, for a sentence that says it stays there. */
export function ownRecord(taken?: Taken) {
  if (taken?.state.kind !== "done" && taken?.state.kind !== "partial") return undefined;
  const [record] = taken.state.records;
  if (!record) return undefined;
  const { profile, groups } = taken.connection;
  return <RecordButton profile={profile} table={record.table} row={record.row} label={`${recordHeading(groups, record.table)} ${rowLabel(record.display, record.row)}`} />;
}

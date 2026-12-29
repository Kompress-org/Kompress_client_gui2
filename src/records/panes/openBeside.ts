import { exactRecordTarget } from "../lib/openExactRecord.ts";
import type { RecordPaneTarget } from "./workspace.ts";

type BesideKey = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

export function isBesideKey(event: BesideKey): boolean {
  return event.altKey && event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

/** Search, links and the row list all address a specific record, never a row position. */
export function besideRecord(profile: string, table: string, id: unknown, version?: unknown): RecordPaneTarget | null {
  const target = exactRecordTarget(profile, table, id, version);
  return target ? { kind: "record", ...target } : null;
}

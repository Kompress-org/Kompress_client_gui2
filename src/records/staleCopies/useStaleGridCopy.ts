import { useEffect, useState } from "react";
import { isStaleCopy, type CopiedField, type CopiedPreview } from "@/records/lib/copiedFields";
import { invoke } from "@/shared/api/transport";

/** Moving through the cells asks only about the one the cursor rests on. */
const REST_DELAY = 250;

/** A saved row of the grid. */
export type GridCopyRow = { profile: string; table: string; id: string; revision: string };

/**
 * The copy in `column` of the row when it differs from its source. The rows of the grid carry no source values,
 * so they are read once for the row, and again after records have changed. Null asks nothing.
 */
export function useStaleGridCopy(row: GridCopyRow | null, column: string | undefined, dataRevision: number): CopiedField | undefined {
  const key = row ? JSON.stringify([row.profile, row.table, row.id, row.revision, dataRevision]) : "";
  const [read, setRead] = useState<{ key: string; fields: CopiedField[] }>({ key: "", fields: [] });
  const known = read.key === key;
  useEffect(() => {
    if (!key || known) return;
    let active = true;
    const [profile, table, id, revision] = JSON.parse(key) as string[];
    const timer = window.setTimeout(() => {
      invoke<CopiedPreview>("copied_fields", { profile, table, id, revision, selections: [], confirmation: null })
        .then((result) => { if (active) setRead({ key, fields: result.fields }); })
        // Without the right to read the source there is nothing to offer. The dialog names the reason when it is opened.
        .catch(() => { if (active) setRead({ key, fields: [] }); });
    }, REST_DELAY);
    return () => { active = false; window.clearTimeout(timer); };
  }, [key, known]);
  return known && key ? read.fields.find((field) => field.column === column && isStaleCopy(field)) : undefined;
}

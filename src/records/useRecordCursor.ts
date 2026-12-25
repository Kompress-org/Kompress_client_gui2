import { useCallback, useState } from "react";

type Cursor = {
  row: string;
  active: number;
  visitedFields: ReadonlySet<number>;
  /** After the row was started over, the field left first does not count as visited. */
  fresh: boolean;
};

const noFields: ReadonlySet<number> = new Set();

/** The active field, and the fields the cursor has left on this row. Only those show their problems.
    Both change in one update, so moving the cursor draws the record once. */
export function useRecordCursor(row: string) {
  const [cursor, setCursor] = useState<Cursor>({ row, active: 0, visitedFields: noFields, fresh: false });
  if (cursor.row !== row) setCursor({ ...cursor, row, visitedFields: noFields, fresh: false });

  const setActive = useCallback((active: number) => setCursor((at) => at.active === active ? at : {
    ...at, active, fresh: false,
    visitedFields: at.fresh || at.visitedFields.has(at.active) ? at.visitedFields : new Set(at.visitedFields).add(at.active),
  }), []);
  const forgetVisitedFields = useCallback(() => setCursor((at) => ({ ...at, visitedFields: noFields, fresh: true })), []);
  const visitFields = useCallback((count: number) => setCursor((at) => ({ ...at, visitedFields: new Set(Array(count).keys()) })), []);

  return { active: cursor.active, visitedFields: cursor.row === row ? cursor.visitedFields : noFields, setActive, forgetVisitedFields, visitFields };
}

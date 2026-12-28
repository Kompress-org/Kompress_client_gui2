import assert from "node:assert/strict";
import test from "node:test";
import { clearedInventorySettings } from "./mappingReset.ts";

test("inventory resets count only other configured fields lost by a change", () => {
  const blank = { source_table_id: "", date_column_id: "", unit_numerator: "1", name: "" };
  const draft = { ...blank, source_table_id: "one", name: "Sales" };
  const patch = { source_table_id: "two", date_column_id: "", unit_numerator: "1" };
  assert.equal(clearedInventorySettings(draft, patch, blank, "source_table_id"), 0);
  assert.equal(clearedInventorySettings({ ...draft, date_column_id: "A", unit_numerator: "4" }, patch, blank, "source_table_id"), 2);
  assert.equal(clearedInventorySettings({ ...draft, date_column_id: "A" }, { date_column_id: "" }, blank, null), 1);
});

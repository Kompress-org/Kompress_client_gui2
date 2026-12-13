import test from "node:test";
import assert from "node:assert/strict";
import { confirmWarnings } from "./confirmWarnings.ts";
import type { TriggeredWarning } from "../../interactions/types.ts";

const WARNING_A: TriggeredWarning = {
  rule_name: "zero price",
  title: "Price is 0.00",
  body: "Save anyway?",
  tone: "warning",
  focus_column: "PC",
};

const WARNING_B: TriggeredWarning = {
  rule_name: "empty note",
  title: "Missing note",
  body: "",
  tone: "info",
};

test("proceeds immediately when there are no warnings", async () => {
  let called = 0;
  const result = await confirmWarnings([], async () => {
    called += 1;
    return true;
  });
  assert.deepEqual(result, { status: "proceed" });
  assert.equal(called, 0);
});

test("asks each warning in order and proceeds when all are confirmed", async () => {
  const seen: string[] = [];
  const result = await confirmWarnings([WARNING_A, WARNING_B], async (warning, rowLabel) => {
    seen.push(`${rowLabel}:${warning.rule_name}`);
    return true;
  }, "Row 1");
  assert.deepEqual(result, { status: "proceed" });
  assert.deepEqual(seen, ["Row 1:zero price", "Row 1:empty note"]);
});

test("stops on the first cancelled warning and returns its focus column", async () => {
  const seen: string[] = [];
  const result = await confirmWarnings([WARNING_A, WARNING_B], async (warning) => {
    seen.push(warning.rule_name);
    return false;
  });
  assert.deepEqual(result, { status: "cancel", focusColumn: "PC" });
  assert.deepEqual(seen, ["zero price"]);
});

test("returns null focusColumn when cancelled warning has none", async () => {
  const result = await confirmWarnings([WARNING_A, WARNING_B], async (warning) => warning.rule_name === "zero price");
  assert.deepEqual(result, { status: "cancel", focusColumn: null });
});

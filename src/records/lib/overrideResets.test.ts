import assert from "node:assert/strict";
import test from "node:test";
import { copiedResets, multipleResets, resetFields } from "./overrideResets.ts";

test("bulk override review counts only existing manual values returning to automatic mode", () => {
  const changes = [
    { column: "price", before: "manual", after: "copied" },
    { column: "rate", before: "manual", after: "calculated" },
    { column: "fee", before: "calculated", after: "manual" },
  ] as const;
  assert.deepEqual(resetFields("Orders", "", changes), []);
  assert.deepEqual(multipleResets(resetFields("Orders", "42", changes.slice(1))), []);
  assert.deepEqual(multipleResets(resetFields("Orders", "42", changes)), ["Orders #42 · price", "Orders #42 · rate"]);
});

test("copied field review excludes refreshes that keep the manual value", () => {
  const selections = [
    { column: "price", action: "reset_override" },
    { column: "fee", action: "refresh" },
    { column: "rate", action: "refresh_replace_override" },
  ] as const;
  assert.deepEqual(copiedResets(selections.slice(0, 2)), []);
  assert.deepEqual(copiedResets(selections), ["price", "rate"]);
});

test("keeping copied values as manual replaces no manual value", () => {
  assert.deepEqual(copiedResets([
    { column: "price", action: "keep_as_manual" }, { column: "fee", action: "keep_as_manual" }, { column: "rate", action: "reset_override" },
  ]), []);
});

import assert from "node:assert/strict";
import test from "node:test";
import { builderTarget } from "./builderTarget.ts";

test("a new table goes to the selected profile or to the shared tables, never to another profile", () => {
  assert.deepEqual(builderTarget("2026", "2026"), { profile: "2026", global: false });
  assert.deepEqual(builderTarget("global", "2026"), { profile: "", global: true });
  assert.deepEqual(builderTarget("2025", "2026"), { profile: "2026", global: false });
  assert.deepEqual(builderTarget("2025", "global"), { profile: "", global: true });
});

test("without a request a new table goes to the selected profile", () => {
  assert.deepEqual(builderTarget(undefined, "2026"), { profile: "2026", global: false });
  assert.deepEqual(builderTarget("", "global"), { profile: "", global: true });
  assert.deepEqual(builderTarget(undefined, ""), { profile: "", global: false });
});

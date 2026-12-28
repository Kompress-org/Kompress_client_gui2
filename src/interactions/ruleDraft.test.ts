import assert from "node:assert/strict";
import test from "node:test";
import { changedRules, configuredRule } from "./ruleDraft.ts";
import type { TableInteractionRule } from "./types.ts";

const blank: TableInteractionRule = {
  name: "rule", position: 0, enabled: true, description: "", condition_script: "#true",
  title: "Warning", tone: "warning", body: "", only_when_changed_columns: [],
};

test("rule removal skips a fresh placeholder and protects saved or edited rules", () => {
  assert.equal(configuredRule({ ...blank, position: 2 }, blank, []), false);
  assert.equal(configuredRule(blank, blank, [blank]), true);
  assert.equal(configuredRule({ ...blank, body: "Are you sure?" }, blank, []), true);
});

test("warning rule navigation sees reorder and deletion but ignores reverted edits", () => {
  const other = { ...blank, name: "second", position: 1 };
  const saved = [blank, other];
  assert.equal(changedRules([other, blank], saved), true);
  assert.equal(changedRules([blank], saved), true);
  assert.equal(changedRules([{ ...blank, focus_column: "", only_when_changed_columns: undefined }, other], saved), false);
});

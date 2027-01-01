import assert from "node:assert/strict";
import test from "node:test";
import { executionSource, isPublished, type Definition } from "./contracts.ts";

const definition: Definition = { schema_version: 1, content: { Dataset: { title: "Sales", description: "", sql: "SELECT 1", parameters: [], columns: [], max_rows: 10 } } };

test("a report runs the version on screen, or the unsaved definition of a preview", () => {
  const asset = { definition, version: "9007199254740993" };
  // The version before it is the same number in JavaScript.
  assert.equal(Number(asset.version), Number("9007199254740992"));
  assert.deepEqual(executionSource(asset, false), { PublishedVersion: "9007199254740993" });
  assert.deepEqual(executionSource(asset, true), { InlineDefinition: definition });
});

test("version zero means that nothing is published yet", () => {
  assert.equal(isPublished({ published_version: "0" }), false);
  assert.equal(isPublished({ published_version: "1" }), true);
});

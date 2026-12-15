import assert from "node:assert/strict";
import test from "node:test";
import { findNodeAtLocation } from "jsonc-parser";
import { draftContent, draftTree, fieldText, type DraftChange } from "./documentDraft.ts";

test("draft edits preserve the exact values of untouched fields and nested line items", () => {
  const source = '{"id":9007199254740993,"items":[{"x.y":"001"},{"x.y":"002"}],"paid":true,"note":null,"n":1.20}';
  const root = draftTree(source)!;
  const changes = new Map<number, DraftChange>();
  const edit = (path: (string | number)[], value: string) => {
    const field = findNodeAtLocation(root, path)!;
    changes.set(field.offset, { field, value });
  };
  assert.equal(fieldText(source, findNodeAtLocation(root, ["id"])!), "9007199254740993");
  edit(["n"], "-");
  assert.equal(draftContent(source, changes), null);
  edit(["n"], "12.30");
  edit(["paid"], "false");
  edit(["items", 1, "x.y"], 'a"b\nc');
  assert.equal(draftContent(source, changes),
    '{"id":9007199254740993,"items":[{"x.y":"001"},{"x.y":"a\\"b\\nc"}],"paid":false,"note":null,"n":12.30}');
  assert.equal(draftContent(source, new Map()), source);
});

test("incomplete or non-object snapshots cannot be edited", () => {
  for (const source of ["[]", "null", '{"value":', '{"a":1,}', '{"a":3} garbage']) {
    assert.equal(draftTree(source), null);
  }
});

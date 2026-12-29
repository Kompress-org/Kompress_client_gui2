import assert from "node:assert/strict";
import test from "node:test";
import { besideRecord, isBesideKey } from "./openBeside.ts";

test("open beside preserves the exact owner, record and saved version from a result", () => {
  const id = "9223372036854775807";
  assert.deepEqual(besideRecord("global", "adresar", id, "23"), {
    kind: "record", profile: "global", table: "adresar", id, version: "23",
  });
  assert.deepEqual(besideRecord("shop", "Zakazka", "12"), {
    kind: "record", profile: "shop", table: "Zakazka", id: "12",
  });
  assert.equal(besideRecord("shop", "Zakazka", "12", "0"), null);
  assert.equal(besideRecord("shop", "Zakazka", ""), null);
  assert.equal(besideRecord("shop", "", "42"), null);
});

test("only Alt Enter opens a pick beside without taking Enter or Paste", () => {
  const key = { key: "Enter", altKey: true, ctrlKey: false, metaKey: false, shiftKey: false };
  assert.equal(isBesideKey(key), true);
  assert.equal(isBesideKey({ ...key, altKey: false }), false);
  assert.equal(isBesideKey({ ...key, altKey: false, ctrlKey: true, key: "v" }), false);
  for (const modifier of ["ctrlKey", "metaKey", "shiftKey"]) {
    assert.equal(isBesideKey({ ...key, [modifier]: true }), false);
  }
});

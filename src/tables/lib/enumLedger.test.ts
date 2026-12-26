import assert from "node:assert/strict";
import test from "node:test";
import { readEnumOptions, writeEnumOptions } from "./enumLedger.ts";

test("options are read with their final mark and written back", () => {
  const options = readEnumOptions(" e,k , fs !,");
  assert.deepEqual(options, [
    { name: "e", final: false },
    { name: "k", final: false },
    { name: "fs", final: true },
  ]);
  assert.equal(writeEnumOptions(options), "e, k, fs!");
  assert.deepEqual(readEnumOptions(""), []);
});

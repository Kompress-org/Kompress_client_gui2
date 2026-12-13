import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { completeInteractionSteel } from "./interactionSteelCompletions.ts";

const context = {
  columns: ["PC", "NC", "Note"],
  dialogIds: ["zero-price", "confirm-discount"],
};

describe("completeInteractionSteel", () => {
  it("completes dialog IDs inside dialog calls", () => {
    const src = '(show-dialog "zero';
    const res = completeInteractionSteel(src, src.length, context);
    assert.ok(res);
    assert.deepEqual(res.options.map((o) => o.label), ["zero-price"]);
    assert.equal(res.from, src.indexOf("zero"));
  });

  it("completes columns inside blank?, cancel, and set-field", () => {
    for (const src of ['(blank? "P', '(cancel "P', '(set-field "P']) {
      const res = completeInteractionSteel(src, src.length, context);
      assert.ok(res, src);
      assert.deepEqual(res.options.map((o) => o.label), ["PC"]);
    }
  });

  it("completes apply-fields continuation mode", () => {
    const src = '(apply-fields (list (set-field "PC" @NC)) "stay';
    const res = completeInteractionSteel(src, src.length, context);
    assert.ok(res);
    assert.deepEqual(res.options.map((o) => o.label), ["stay_on_form"]);
  });

  it("completes interaction builtins by prefix and on explicit request", () => {
    const typed = "(apply-";
    const prefixRes = completeInteractionSteel(typed, typed.length, context);
    assert.ok(prefixRes);
    assert.deepEqual(prefixRes.options.map((o) => o.label), ["apply-fields"]);

    const open = "(";
    const explicitRes = completeInteractionSteel(open, open.length, context, true);
    assert.ok(explicitRes);
    assert.ok(explicitRes.options.some((o) => o.label === "proceed"));
    assert.ok(explicitRes.options.some((o) => o.label === "dialog-choice"));
  });
});

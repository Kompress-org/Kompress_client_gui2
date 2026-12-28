import assert from "node:assert/strict";
import test from "node:test";
import { hasUnsavedCodes, markCodesSaved, noteCodesCopied } from "./recoveryCopies.ts";

test("only saving or copying the complete recovery batch suppresses its dismissal warning", () => {
  const codes = ["first", "second"];
  assert.equal(hasUnsavedCodes([]), false);
  assert.equal(hasUnsavedCodes(codes), true);
  noteCodesCopied(codes, "first");
  assert.equal(hasUnsavedCodes(codes), true);
  noteCodesCopied(codes, "first\r\nsecond\r\n");
  assert.equal(hasUnsavedCodes(codes), false);
  const replacement = [...codes];
  assert.equal(hasUnsavedCodes(replacement), true);
  markCodesSaved(replacement);
  assert.equal(hasUnsavedCodes(replacement), false);
});

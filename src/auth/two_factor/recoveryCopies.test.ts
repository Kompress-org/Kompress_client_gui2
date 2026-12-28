import assert from "node:assert/strict";
import test from "node:test";
import { hasUnsavedCodes, markCodesSaved, noteCodesCopied, reviewSignOut, signOutDescription } from "./recoveryCopies.ts";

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

test("sign-out combines unsaved work and pending recovery codes in one accessible warning", async () => {
  const codes = ["one", "two"];
  const warning = (count: number) => "Lose " + count + " codes.";
  assert.equal(signOutDescription(codes, "", warning), "Lose 2 codes.");
  assert.equal(signOutDescription(codes, "Lose work.", warning), "Lose work. Lose 2 codes.");
  let prompts = 0;
  const unexpected = async () => assert.fail("duplicate confirmation");
  assert.equal(await reviewSignOut(codes, () => true, () => true, unexpected, async work => {
    assert.ok(work);
    prompts++;
    return false;
  }), false);
  assert.equal(prompts, 1);
  markCodesSaved(codes);
  assert.ok(await reviewSignOut(codes, () => true, () => true, async () => true, unexpected));
});

test("sign-out cannot discard a replacement recovery batch or newly edited work", async () => {
  const codes = ["one"];
  const unexpected = async () => assert.fail("unexpected ordinary work prompt");
  let batch = codes;
  assert.equal(await reviewSignOut(codes, () => batch === codes, () => false, unexpected, async () => {
    batch = [...codes];
    return true;
  }), false);
  let dirty = false;
  assert.equal(await reviewSignOut(codes, () => true, () => dirty, unexpected, async () => {
    dirty = true;
    return true;
  }), false);
});

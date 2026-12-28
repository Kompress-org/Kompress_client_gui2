import assert from "node:assert/strict";
import test from "node:test";
import { markCodesSaved } from "../auth/two_factor/recoveryCopies.ts";
import { lockSignOutReview, sameLockReview } from "./lockSignOut.ts";

test("locked sign-out protects unsaved page work, chat input and unretained codes only", () => {
  const codes = ["one"];
  assert.equal(lockSignOutReview("waiting", 1, [], false, false), undefined);
  assert.ok(lockSignOutReview("waiting", 1, [], true, false));
  assert.ok(lockSignOutReview("sign-in", 1, [], false, true));
  const pending = lockSignOutReview("sign-in", 1, codes, false, false);
  assert.ok(pending);
  assert.ok(sameLockReview(pending, "sign-in", 1, codes));
  assert.equal(sameLockReview(pending, "none", 1, codes), false);
  assert.equal(sameLockReview(pending, "sign-in", 2, codes), false);
  assert.equal(sameLockReview(pending, "sign-in", 1, [...codes]), false);
  markCodesSaved(codes);
  assert.equal(lockSignOutReview("sign-in", 1, codes, false, false), undefined);
});

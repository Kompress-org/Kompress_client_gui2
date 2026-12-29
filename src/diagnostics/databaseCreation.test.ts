import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "../shared/utils/confirmService.ts";
import { runGuardedAction } from "../shared/utils/guardedAction.ts";
import { databaseCreationReview } from "./databaseCreation.ts";

const t = (key: string, args?: object) => [key, ...Object.values(args ?? {})].join(" ");
afterEach(() => registerInteractionDialogHandler(null));

test("database creation rejects reserved names and requires explicit approval for the named database", async () => {
  for (const invalid of ["", "postgres", "template0", "template1", "two words", "books_archive", "a".repeat(56)]) {
    assert.equal(databaseCreationReview(t, invalid), null);
  }
  assert.ok(databaseCreationReview(t, "a".repeat(55)));
  const review = databaseCreationReview(t, "books_2026");
  assert.ok(review);
  const writes: string[] = [];
  for (const result of [null, "cancel", "confirm"]) {
    registerInteractionDialogHandler(async dialog => {
      assert.equal(dialog.description, "impact-database books_2026");
      assert.deepEqual(writes, []);
      return result;
    });
    await runGuardedAction(() => true, review, () => writes.push("books_2026"));
  }
  assert.deepEqual(writes, ["books_2026"]);
});

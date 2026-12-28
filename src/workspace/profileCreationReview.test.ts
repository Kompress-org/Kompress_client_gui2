import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "../shared/utils/confirmService.ts";
import { runGuardedAction } from "../shared/utils/guardedAction.ts";
import { profileCreationReview } from "./profileCreationReview.ts";

const t = (key: string, args?: object) => [key, ...Object.values(args ?? {})].join(" ");
afterEach(() => registerInteractionDialogHandler(null));

test("profile and table creation disclose locked currency and combine draft loss before creating anything", async () => {
  assert.equal(profileCreationReview(t, "books", "", false), null);
  const admin = profileCreationReview(t, "books", "EUR", true);
  const builder = profileCreationReview(t, "books", "CZK", false, "invoices");
  assert.equal(admin?.description, "impact-currency books EUR impact-create-discard");
  assert.equal(builder?.description, "impact-currency books CZK");
  assert.equal(builder?.title, "impact-create-table invoices");
  let decisions = 0;
  registerInteractionDialogHandler(async () => { decisions++; return null; });
  for (const review of [admin, builder]) {
    assert.equal(await runGuardedAction({ current: false }, () => true, review, () => assert.fail()), false);
  }
  assert.equal(decisions, 2);
});

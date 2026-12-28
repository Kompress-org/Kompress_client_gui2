import assert from "node:assert/strict";
import test from "node:test";
import { reviewRecordSave } from "./saveReview.ts";
import { runGuardedAction } from "../../shared/utils/guardedAction.ts";

const outside = { outside: [0], period_start: "2025-01-01", period_end: "2025-12-31" };
const unexpected = async () => assert.fail("unexpected dialog or save");

test("switching tabs during a valid date lookup lets the original mounted buffer finish saving", async () => {
  let visible = true;
  let saves = 0;
  const approved = await runGuardedAction(() => true, current => reviewRecordSave(current, () => visible, false,
    async () => { visible = false; return null; }, unexpected), () => { saves++; });
  assert.equal(approved, true);
  assert.equal(saves, 1);
});

test("stale date lookups cannot open dialogs and inactive reviews leave an explicit save error", async () => {
  let current = true;
  assert.equal(await runGuardedAction(() => current, active => reviewRecordSave(active, () => true, false,
    async () => { current = false; return outside; }, unexpected), unexpected), false);
  await assert.rejects(reviewRecordSave(() => true, () => false, false, async () => outside, unexpected),
    { i18n_key: "record-review-inactive" });
  await assert.rejects(reviewRecordSave(() => true, () => false, true, async () => null, unexpected),
    { i18n_key: "record-review-inactive" });
});

test("a record change during the combined date and override prompt cancels the save", async () => {
  let current = true;
  let prompts = 0;
  assert.equal(await reviewRecordSave(() => current, () => true, true, async () => outside, async answer => {
    assert.equal(answer, outside);
    prompts++;
    current = false;
    return true;
  }), false);
  assert.equal(prompts, 1);
});

import test from "node:test";
import assert from "node:assert/strict";
import { saveWithReview, type OwnerMovePreview } from "../lib/ownerMoves.ts";
import { line, order, unlock, status } from "./fixtures.ts";
import type { Prompt } from "./questions.ts";
import { refusedSave, sendSave } from "./retry.ts";
import { RecordViews } from "./views.ts";

const save = { ...line, intent: { kind: "update" as const, columns: ["price"] } };
const added = { profile: line.profile, table: line.table, intent: { kind: "insert" as const } };
const refused = { kind: "record-protected", record: line };
const views = () => new RecordViews(async () => assert.fail(), error => assert.fail(String(error)));
const yes = async () => true;

test("a refused save goes again unchanged after the right code and keeps its owner review", async () => {
  const values = { price: "15.00" };
  const sent: { values: typeof values; token: string | null }[] = [];
  const result = await saveWithReview({
    save: token => sendSave(save, async () => {
      sent.push({ values, token });
      if (sent.length === 1 || sent.length === 3) throw refused;
      if (!token) throw { kind: "review-required" };
      return "saved";
    }, views(), yes),
    preview: async () => ({ preview_token: "reviewed" } as OwnerMovePreview),
    confirm: async () => true,
  });
  assert.equal(result, "saved");
  assert.deepEqual(sent.map(row => row.token), [null, null, "reviewed", "reviewed"]);
  assert.ok(sent.every(row => row.values === values));
});

test("a changed record is the ordinary conflict and never a question about protection", async () => {
  const ask = async () => assert.fail();
  for (const error of [{ kind: "row-stale" }, { kind: "grpc" }]) {
    await assert.rejects(sendSave(save, async () => { throw error; }, views(), ask), error);
  }
  const errors = [refused, { kind: "row-stale" }];
  await assert.rejects(sendSave(save, async () => { throw errors.shift(); }, views(), yes), { kind: "row-stale" });
});

test("a cancelled question and a second refusal both show the refusal", async () => {
  for (const [ask, expected] of [[async () => false, 1], [yes, 2]] as const) {
    let calls = 0;
    await assert.rejects(sendSave(save, async () => { calls++; throw refused; }, views(), ask), refused);
    assert.equal(calls, expected);
  }
});

test("a saved line is asked about with its own columns, whatever record the refusal names", () => {
  assert.deepEqual(refusedSave({ ...refused, record: order }, save),
    { record: line, intent: save.intent, refused: true, owner: order });
  assert.equal(refusedSave(refused, save)?.owner, undefined);
});

test("a new line is asked about at the record that would own it", () => {
  const prompt = refusedSave(JSON.stringify({ ...refused, record: { ...order, profile: "global" } }), added);
  assert.deepEqual(prompt?.record, order);
  assert.deepEqual(prompt?.intent, added.intent);
  assert.equal(prompt?.owner, undefined);
});

test("a record that no view shows stays unlocked until the save went through", async () => {
  const locked: string[] = [];
  const shown = new RecordViews(async () => { locked.push("locked"); return status(); }, error => assert.fail(String(error)));
  let sent = 0;
  await sendSave(added, async () => {
    if (++sent === 1) throw { ...refused, record: order };
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(locked, []);
  }, shown, async ({ record }: Prompt) => {
    shown.unlocked(record, status({ unlock }));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(locked, []);
    return true;
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(locked, ["locked"]);
});

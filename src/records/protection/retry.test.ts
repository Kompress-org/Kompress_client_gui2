import test from "node:test";
import assert from "node:assert/strict";
import { saveWithReview, type OwnerMovePreview } from "../lib/ownerMoves.ts";
import { line, order, reason, status, unlock } from "./fixtures.ts";
import { retryRefusal } from "./retry.ts";
import type { Prompt } from "./questions.ts";

const save = { ...line, intent: { kind: "update" as const, columns: ["price"] } };
const locked = status({ state: "locked", protections: [reason()] });
const refused = { kind: "record-protected", record: line };
const answer = async ({ record }: Prompt) => ({ record, status: status({ unlock }) });

test("a refused save goes again unchanged with a fresh owner review", async () => {
  const values = { price: "15.00" };
  const sent: { values: typeof values; token: string | null }[] = [];
  const send = () => saveWithReview({
    save: async token => {
      sent.push({ values, token });
      if (sent.length === 1) throw refused;
      if (!token) throw { kind: "review-required" };
      return "saved";
    },
    preview: async () => ({ preview_token: "new review" } as OwnerMovePreview),
    confirm: async () => true,
  });
  assert.equal(await send().catch(error => retryRefusal(error, save, send, answer)), "saved");
  assert.deepEqual(sent.map(row => row.token), [null, null, "new review"]);
  assert.ok(sent.every(row => row.values === values));
});

test("a changed record is the ordinary conflict and never a question about protection", async () => {
  for (const error of [{ kind: "row-stale" }, { kind: "grpc" }]) {
    await assert.rejects(retryRefusal(error, save, async () => assert.fail(), async () => assert.fail()), error);
  }
  const stale = { kind: "row-stale" };
  await assert.rejects(retryRefusal(refused, save, async () => { throw stale; }, answer), stale);
});

test("a shared table named global uses the submitting year and its exact id", async () => {
  await retryRefusal(JSON.stringify({ ...refused, record: { ...order, profile: "global" } }),
    { ...save, ...order }, async () => "saved", async prompt => {
      assert.deepEqual(prompt.record, order);
      return answer(prompt);
    });
});

test("a cancelled question never sends the save again", async () => {
  for (const result of [null, { record: line, status: locked }]) {
    assert.equal(await retryRefusal(refused, save, async () => assert.fail(), async () => result), null);
  }
});

test("a second refusal ends the save", async () => {
  let calls = 0;
  await assert.rejects(retryRefusal(refused, save, async () => { calls++; throw refused; }, answer), refused);
  assert.equal(calls, 1);
});

import test from "node:test";
import assert from "node:assert/strict";
import { saveWithReview, type OwnerMovePreview } from "../lib/ownerMoves.ts";
import type { RowRevision } from "../lib/rowRevision.ts";
import { line, order, reason, status, unlock } from "./fixtures.ts";
import { retryRefusal } from "./retry.ts";
import type { Prompt } from "./questions.ts";

const save = { ...line, revision: "5" as const, intent: { kind: "update" as const, columns: ["price"] } };
const locked = status({ state: "locked", revision: "6", protections: [reason()] });
const opened = status({ revision: "7", unlock });
const refused = { kind: "record-protected", record: line };
const recovery = {
  baseline: () => status({ unlock }),
  status: async () => locked,
  ask: async ({ record }: Prompt) => ({ record, before: locked, status: opened }),
};

test("a timeout retries the ordinary save with the same typed price and a fresh owner review", async () => {
  const values = { price: "15.00" };
  const choices = [{ binding_id: "1", reason: "Agreed price" }];
  const sent: { revision: RowRevision; values: typeof values; choices: typeof choices; token: string | null }[] = [];
  const send = (revision: RowRevision) => saveWithReview({
    save: async token => {
      sent.push({ revision, values, choices, token });
      if (sent.length === 1) throw refused;
      if (!token) throw { kind: "review-required" };
      return "saved";
    },
    preview: async () => ({ preview_token: "new review" } as OwnerMovePreview),
    confirm: async () => true,
  });
  assert.equal(await send(save.revision).catch(error => retryRefusal(error, save, send, recovery)), "saved");
  assert.deepEqual(sent.map(row => [row.revision, row.token]), [["5", null], ["7", null], ["7", "new review"]]);
  assert.ok(sent.every(row => row.values === values && row.choices === choices));
});

test("a relock that hits the revision guard first also retries after unlocking", async () => {
  const result = await retryRefusal({ kind: "row-stale" }, save, async revision => revision, recovery);
  assert.equal(result, "7");
});

test("a changed row before or after unlocking goes to conflict review without resending", async () => {
  for (const answer of [
    { before: { ...locked, revision: "7" }, status: { ...opened, revision: "8" } },
    { before: locked, status: { ...opened, revision: "8" } },
    { before: { ...locked, state: "open" as const }, status: opened },
  ]) {
    await assert.rejects(retryRefusal(refused, save, async () => assert.fail(), {
      ...recovery, ask: async () => ({ record: line, ...answer }),
    }), { kind: "row-stale" });
  }
});

test("a shared table named global uses the submitting year and its exact id", async () => {
  const result = await retryRefusal(JSON.stringify({ ...refused, record: { ...order, profile: "global" } }),
    { ...save, ...order }, async revision => revision, {
      ...recovery, ask: async prompt => {
        assert.deepEqual(prompt.record, order);
        return recovery.ask(prompt);
      },
    });
  assert.equal(result, "7");
});

test("a new line reviews its refused owner and a different row never lends its revision", async () => {
  const refusal = { ...refused, record: order };
  const sent: RowRevision[] = [];
  for (const attempt of [save, { ...save, id: "", revision: "0" as const, intent: { kind: "insert" as const } }]) {
    await retryRefusal(refusal, attempt, async revision => sent.push(revision), {
      ...recovery, ask: async prompt => {
        assert.deepEqual(prompt.record, order);
        assert.equal(prompt.intent.kind, attempt.intent.kind);
        return recovery.ask(prompt);
      },
    });
  }
  assert.deepEqual(sent, ["5", "0"]);
});

test("a cancelled question, another person's unlock and remaining locks never retry", async () => {
  for (const answer of [null, { record: line, before: locked, status: locked },
    { record: line, before: locked, status: status({ unlock: { ...unlock, byYou: false } }) }]) {
    assert.equal(await retryRefusal(refused, save, async () => assert.fail(), {
      ...recovery, ask: async () => answer,
    }), null);
  }
});

test("unrelated errors and a second refusal are never replayed", async () => {
  let calls = 0;
  const send = async () => { calls++; throw refused; };
  for (const error of [refused, { kind: "row-stale" }, { kind: "grpc" }]) {
    await assert.rejects(retryRefusal(error, save, send, { ...recovery, baseline: () => undefined,
      ask: async () => ({ record: line, before: status(), status: status({ unlock }) }) }), error);
  }
  assert.equal(calls, 1);
});

test("someone locking an ordinary open row during typing leads to the same question", async () => {
  const result = await retryRefusal({ kind: "row-stale" }, save, async revision => revision, {
    ...recovery, baseline: () => status(),
  });
  assert.equal(result, "7");
});

test("an ordinary version conflict never asks about protection", async () => {
  const error = { kind: "row-stale" };
  await assert.rejects(retryRefusal(error, save, async () => assert.fail(), {
    baseline: () => status(), status: async () => status({ revision: "6" }), ask: async () => assert.fail(),
  }), error);
});

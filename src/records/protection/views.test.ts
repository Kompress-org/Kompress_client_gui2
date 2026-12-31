import test from "node:test";
import assert from "node:assert/strict";
import { line, order, reason, status, unlock } from "./fixtures.ts";
import { lineOwner, Outcome, type Intent } from "./model.ts";
import { protectedFor, RecordViews } from "./views.ts";

const field: Intent = { kind: "update", columns: ["note"] };
const noop = () => {};
const view = (record = order) => ({ record, update: noop, refresh: noop });

test("unknown and open status accept every keystroke synchronously without a question", () => {
  const views = new RecordViews();
  views.show(view());
  for (const row of [undefined, status(), status({ protections: [reason({ columns: ["price"] })] })]) {
    if (row) views.receive(order, row);
    let value = "";
    for (const key of "abc") {
      if (!views.intercept({ record: order, intent: field }, async () => assert.fail(), () => assert.fail())) value += key;
    }
    assert.equal(value, "abc");
  }
});

test("refresh replaces the status of only the record in that year", () => {
  const views = new RecordViews();
  views.show(view());
  views.receive(order, status({ protections: [reason()] }));
  assert.ok(protectedFor(views.status(order), field));
  assert.ok(!protectedFor(views.status({ ...order, profile: "2025" }), field));
  views.receive(order, status());
  assert.ok(!protectedFor(views.status(order), field));
});

test("new lines follow the declared owner and only reasons covering lines", () => {
  const fields = [{ dataKey: "order", linkTargetTable: order.table }, { dataKey: "item", linkTargetTable: "Items" }];
  assert.deepEqual(lineOwner(order.profile, "order", fields, { order: order.id, item: "1" }), order);
  assert.equal(lineOwner(order.profile, "order", fields, { item: "1" }), null);
  for (const coversLines of [true, false]) {
    const row = status({ protections: [reason({ columns: ["state"], coversLines })] });
    assert.equal(protectedFor(row, { kind: "insert" }), coversLines);
  }
});

test("unlock continues the field, add or delete once with the returned revision", async () => {
  for (const intent of [field, { kind: "insert" }, { kind: "delete" }] as const) {
    const views = new RecordViews();
    views.show(view());
    views.receive(order, status({ protections: [reason()] }));
    const calls: string[] = [];
    assert.ok(views.intercept({ record: order, intent }, async () => {
      const row = status({ unlock, revision: "6" });
      views.receive(order, row, "5");
      return { record: order, before: "5", status: row };
    }, () => calls.push(views.status(order)!.revision)));
    await Promise.resolve();
    assert.deepEqual(calls, ["6"]);
  }
});

test("another person's unlock protects the whole tree and remaining column rules still apply", () => {
  const other = status({ unlock: { ...unlock, byYou: false } });
  for (const intent of [field, { kind: "insert" }, { kind: "delete" }] as const) assert.ok(protectedFor(other, intent));
  const own = status({ unlock, protections: [reason({ outcome: Outcome.ResolveFirst, columns: ["bank"] })] });
  assert.equal(protectedFor(own, field), false);
  assert.equal(protectedFor(own, { kind: "update", columns: ["bank"] }), true);
});

test("cancelling or leaving a line during the question never resumes its edit", async () => {
  const views = new RecordViews();
  views.show(view(line));
  views.receive(line, status({ protections: [reason()] }));
  const controller = new AbortController();
  const prompt = { record: line, intent: field, signal: controller.signal };
  views.intercept(prompt, async () => null, () => assert.fail());
  views.intercept(prompt, async () => ({ record: line, before: "5", status: status({ unlock }) }), () => assert.fail());
  controller.abort();
  await Promise.resolve();
});

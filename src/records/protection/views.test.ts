import test from "node:test";
import assert from "node:assert/strict";
import { line, order, reason, status, unlock } from "./fixtures.ts";
import { lineOwner, Outcome, type Intent } from "./model.ts";
import { protectedFor, RecordViews } from "./views.ts";

const field: Intent = { kind: "update", columns: ["note"] };
const noop = () => {};
const view = (record = order) => ({ record, update: noop, refresh: noop });

test("unknown and open status accept every keystroke synchronously without a question", () => {
  const views = new RecordViews(async () => assert.fail(), error => assert.fail(String(error)));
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
  const views = new RecordViews(async () => assert.fail(), error => assert.fail(String(error)));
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
    const views = new RecordViews(async () => assert.fail(), error => assert.fail(String(error)));
    views.show(view());
    views.receive(order, status({ protections: [reason()] }));
    const calls: string[] = [];
    assert.ok(views.intercept({ record: order, intent }, async () => {
      const row = status({ unlock, revision: "6" });
      views.receive(order, row, "5");
      return { record: order, before: status(), status: row };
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
  const views = new RecordViews(async () => assert.fail(), error => assert.fail(String(error)));
  views.show(view(line));
  views.receive(line, status({ protections: [reason()] }));
  const controller = new AbortController();
  const prompt = { record: line, intent: field, signal: controller.signal };
  views.intercept(prompt, async () => null, () => assert.fail());
  views.intercept(prompt, async () => ({ record: line, before: status(), status: status({ unlock }) }), () => assert.fail());
  controller.abort();
  await Promise.resolve();
});

function windowViews() {
  const locked: typeof order[] = [];
  const views = new RecordViews(async record => {
    locked.push(record);
    return status({ protections: [reason()] });
  }, error => assert.fail(String(error)));
  return { views, locked };
}

test("two tabs, a pane and a nested grid keep the same unlock until the last view leaves", async () => {
  const { views, locked } = windowViews();
  const closeFirst = views.show(view());
  const closeSecond = views.show(view());
  const closePane = views.show(view(line));
  const child = { ...line, table: "Taxes" };
  const closeGrid = views.show(view(child));
  views.unlocked(order, status({ unlock }), "5");
  views.receive(line, status({ unlock }));
  views.receive(child, status({ unlock }));
  closeFirst();
  closeSecond();
  closePane();
  await Promise.resolve();
  assert.deepEqual(locked, []);
  closeGrid();
  await Promise.resolve();
  assert.deepEqual(locked, [order]);
});

test("going from order to line and back waits for ownership, a kept draft is not a view", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view());
  views.unlocked(order, status({ unlock }), "5");
  close();
  const closeLine = views.show({ ...view(line), loading: true });
  await Promise.resolve();
  assert.deepEqual(locked, []);
  views.receive(line, status({ unlock }));
  closeLine();
  const back = views.show({ ...view(), loading: true });
  views.receive(order, status({ unlock }));
  await Promise.resolve();
  assert.deepEqual(locked, []);
  back();
  views.show({ ...view({ ...order, profile: "2027" }), loading: true });
  await Promise.resolve();
  assert.deepEqual(locked, [order]);
});

test("leaving waits for a running save and locks only records unlocked here", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view(line));
  views.unlocked(line, status({ unlock }), "5");
  const elsewhere = { ...order, id: "5" };
  const other = views.show(view(elsewhere));
  views.receive(elsewhere, status({ unlock: { ...unlock, record: elsewhere } }));
  let finish!: () => void;
  const saving = views.during(new Promise<void>(resolve => { finish = resolve; }));
  close();
  other();
  await Promise.resolve();
  assert.deepEqual(locked, []);
  finish();
  await saving;
  assert.deepEqual(locked, [order]);
});

test("sign out drains saves and relocks a shared root once even with open tabs", async () => {
  const { views, locked } = windowViews();
  const root = { ...order, profile: "global" };
  const close = views.show(view());
  views.unlocked(order, status({ unlock: { ...unlock, record: root } }), "5");
  let finish!: () => void;
  void views.during(new Promise<void>(resolve => { finish = resolve; }));
  const leaving = views.leaveAll();
  await Promise.resolve();
  assert.deepEqual(locked, []);
  finish();
  await leaving;
  close();
  await Promise.resolve();
  assert.deepEqual(locked, [root]);
});

test("an undisclosed root can be locked again through the reviewed line", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view(line));
  views.unlocked(line, status({ unlock: { ...unlock, record: null } }), "5");
  close();
  await Promise.resolve();
  assert.deepEqual(locked, [line]);
});

test("the grid can hand its record to a loading form without a gap", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view(line));
  views.unlocked(line, status({ unlock }), "5");
  const ready = views.transition();
  close();
  await Promise.resolve();
  const leave = views.show(view());
  views.receive(order, status({ unlock }));
  ready();
  await Promise.resolve();
  assert.deepEqual(locked, []);
  leave();
  await Promise.resolve();
  assert.deepEqual(locked, [order]);
});

test("refreshed lock state preserves the baseline of a draft until the next unlock", () => {
  const { views } = windowViews();
  let adopted: string | undefined;
  views.show({ ...view(), revision: "5", update: (_, previous) => { adopted = previous; } });
  views.receive(order, status({ unlock }));
  views.receive(order, status({ revision: "6", state: "locked", protections: [reason()] }));
  assert.equal(views.baseline(order, "5")?.unlock, unlock);
  views.unlocked(order, status({ unlock, revision: "7" }), "6");
  assert.equal(adopted, "5");
});

test("a replacement unlock by someone else is never closed by this window", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view());
  views.unlocked(order, status({ unlock }), "5");
  views.receive(order, status({ unlock: { ...unlock, byYou: false, unlockedBy: "Ivan" } }));
  close();
  await Promise.resolve();
  assert.deepEqual(locked, []);
});

test("Lock again on a line refreshes every view of the same tree", async () => {
  const { views, locked } = windowViews();
  let refreshed = 0;
  views.show(view());
  views.show({ ...view(line), refresh: () => { refreshed++; } });
  views.unlocked(line, status({ unlock }), "5");
  views.receive(order, status({ unlock }));
  await views.lock(unlock, line);
  assert.deepEqual(locked, [order]);
  assert.equal(views.status(order)?.unlock, null);
  assert.equal(refreshed, 1);
});

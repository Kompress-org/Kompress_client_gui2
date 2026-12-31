import test from "node:test";
import assert from "node:assert/strict";
import { line, order, reason, status, unlock } from "./fixtures.ts";
import { intentOf, Outcome, targetOf, type Intent } from "./model.ts";
import { RecordDelivery } from "../lib/lifecycle.ts";
import { isStale, protectedFor, RecordViews } from "./views.ts";

const field: Intent = { kind: "update", columns: ["note"] };
const noop = () => {};
const view = (record = order) => ({ record, loading: false, update: noop, refresh: noop });

test("unknown and open status accept every keystroke synchronously without a question", () => {
  const views = new RecordViews(async () => assert.fail());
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
  const views = new RecordViews(async () => assert.fail());
  views.show(view());
  views.receive(order, status({ protections: [reason()] }));
  assert.ok(protectedFor(views.status(order), field));
  assert.ok(!protectedFor(views.status({ ...order, profile: "2025" }), field));
  views.receive(order, status());
  assert.ok(!protectedFor(views.status(order), field));
});

test("a new line belongs to its declared owner and only reasons covering lines apply", () => {
  const fields = [{ dataKey: "order", linkTargetTable: order.table }, { dataKey: "item", linkTargetTable: "Items" }];
  const target = (values: Record<string, string> | string[], id = "") => targetOf(order.profile, line.table, id, "order", fields, values);
  const added = target({ order: order.id, item: "1" });
  assert.deepEqual(added, { record: order, ownerColumn: "order" });
  assert.deepEqual(target([order.id, "1"]), added);
  assert.equal(target({ item: "1" }), null);
  assert.equal(targetOf(order.profile, line.table, "", undefined, fields, { order: order.id }), null);
  assert.deepEqual(target({ order: order.id }, line.id), { record: line });
  for (const coversLines of [true, false]) {
    const row = status({ protections: [reason({ columns: ["state"], coversLines })] });
    assert.equal(protectedFor(row, { kind: "insert" }), coversLines);
  }
});

test("a new line may still choose another owner, everything else changes the owner's lines", () => {
  const added = { record: order, ownerColumn: "order" };
  assert.equal(intentOf(added, ["order"]), null);
  assert.deepEqual(intentOf(added, ["item"]), { kind: "insert" });
  assert.deepEqual(intentOf({ record: line }, ["order"]), { kind: "update", columns: ["order"] });
});

test("only a lock on the whole record asks before deleting", () => {
  assert.ok(protectedFor(status({ protections: [reason()] }), { kind: "delete" }));
  assert.ok(!protectedFor(status({ protections: [reason({ columns: ["bank"] })] }), { kind: "delete" }));
});

test("unlock continues the field, add or delete once", async () => {
  for (const intent of [field, { kind: "insert" }, { kind: "delete" }] as const) {
    const views = new RecordViews(async () => assert.fail());
    views.show(view());
    views.receive(order, status({ protections: [reason()] }));
    let calls = 0;
    assert.ok(views.intercept({ record: order, intent }, async () => {
      views.receive(order, status({ unlock }));
      return true;
    }, () => calls++));
    await Promise.resolve();
    assert.equal(calls, 1);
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
  const views = new RecordViews(async () => assert.fail());
  views.show(view(line));
  views.receive(line, status({ protections: [reason()] }));
  const controller = new AbortController();
  const prompt = { record: line, intent: field, signal: controller.signal };
  views.intercept(prompt, async () => false, () => assert.fail());
  views.intercept(prompt, async () => true, () => assert.fail());
  controller.abort();
  await Promise.resolve();
});

test("record actions wait while the status and the form show different revisions", () => {
  assert.ok(isStale(status({ revision: "6" }), "5"));
  assert.ok(isStale(status({ revision: "6", state: "locked" }), "5"));
  assert.ok(!isStale(status(), "5"));
  assert.ok(!isStale(status(), "0"));
  assert.ok(!isStale(undefined, "5"));
  assert.ok(!isStale(status({ revision: "6", state: "locked", deliveryState: RecordDelivery.Waiting }), "5"));
});

function windowViews() {
  const locked: [string, typeof order][] = [];
  const views = new RecordViews(async (record, id) => { locked.push([id, record]); });
  return { views, locked };
}
const settled = () => new Promise(resolve => setTimeout(resolve, 0));

test("two tabs, a pane and a nested grid keep the same unlock until the last view leaves", async () => {
  const { views, locked } = windowViews();
  const closeFirst = views.show(view());
  const closeSecond = views.show(view());
  const closePane = views.show(view(line));
  const child = { ...line, table: "Taxes" };
  const closeGrid = views.show(view(child));
  views.unlocked(order, status({ unlock }));
  views.receive(line, status({ unlock }));
  views.receive(child, status({ unlock }));
  closeFirst();
  closeSecond();
  closePane();
  await settled();
  assert.deepEqual(locked, []);
  closeGrid();
  await settled();
  assert.deepEqual(locked, [[unlock.id, order]]);
});

test("going from order to line and back waits for ownership", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view());
  views.unlocked(order, status({ unlock }));
  close();
  const closeLine = views.show({ ...view(line), loading: true });
  await settled();
  assert.deepEqual(locked, []);
  views.receive(line, status({ unlock }));
  closeLine();
  const back = views.show({ ...view(), loading: true });
  views.receive(order, status({ unlock }));
  await settled();
  assert.deepEqual(locked, []);
  back();
  views.show({ ...view({ ...order, profile: "2027" }), loading: true });
  await settled();
  assert.deepEqual(locked, [[unlock.id, order]]);
});

test("leaving waits for a running save and locks only what this window unlocked", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view(line));
  views.unlocked(line, status({ unlock }));
  // A colleague, or the same person in another window.
  const elsewhere = { ...order, id: "5" };
  const other = views.show(view(elsewhere));
  views.receive(elsewhere, status({ unlock: { ...unlock, id: "72", record: elsewhere } }));
  let finish!: () => void;
  const saving = views.during(new Promise<void>(resolve => { finish = resolve; }));
  close();
  other();
  await settled();
  assert.deepEqual(locked, []);
  finish();
  await saving;
  await settled();
  assert.deepEqual(locked, [[unlock.id, order]]);
});

test("a later unlock of the same record is left to whoever made it", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view());
  views.unlocked(order, status({ unlock }));
  views.receive(order, status({ unlock: { ...unlock, id: "72" } }));
  close();
  await settled();
  assert.deepEqual(locked, [[unlock.id, order]]);
});

test("leaving asks once, also for a deleted record and when the request fails", async () => {
  let asked = 0;
  const views = new RecordViews(async () => { asked++; throw { kind: "grpc" }; });
  const close = views.show(view());
  views.unlocked(order, status({ unlock }));
  close();
  await settled();
  for (const id of ["8", "9"]) {
    const next = views.show(view({ ...order, id }));
    views.receive({ ...order, id }, status());
    next();
    await settled();
  }
  await views.leaveAll();
  assert.equal(asked, 1);
});

test("a deleted line leaves through the record that owned it", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view(line));
  views.unlocked(line, status({ unlock }));
  close();
  await settled();
  assert.deepEqual(locked, [[unlock.id, order]]);
});

test("signing out finishes the running request and locks each record once, open tabs included", async () => {
  const { views, locked } = windowViews();
  const root = { ...order, profile: "global" };
  const close = views.show(view());
  views.unlocked(order, status({ unlock: { ...unlock, record: root } }));
  let finish!: () => void;
  void views.during(new Promise<void>(resolve => { finish = resolve; }));
  const leaving = views.leaveAll();
  await settled();
  assert.deepEqual(locked, []);
  finish();
  await leaving;
  close();
  await settled();
  assert.deepEqual(locked, [[unlock.id, root]]);
});

test("signing out never waits for a question", async () => {
  const { views, locked } = windowViews();
  views.show(view());
  views.unlocked(order, status({ unlock }));
  views.hold();
  await views.leaveAll();
  assert.deepEqual(locked, [[unlock.id, order]]);
});

test("an undisclosed owner can be locked again through the reviewed line", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view(line));
  views.unlocked(line, status({ unlock: { ...unlock, record: null } }));
  close();
  await settled();
  assert.deepEqual(locked, [[unlock.id, line]]);
});

test("a view can hand its record to a loading one without a gap", async () => {
  const { views, locked } = windowViews();
  const close = views.show(view(line));
  views.unlocked(line, status({ unlock }));
  const ready = views.hold();
  close();
  await settled();
  const leave = views.show(view());
  views.receive(order, status({ unlock }));
  ready();
  await settled();
  assert.deepEqual(locked, []);
  leave();
  await settled();
  assert.deepEqual(locked, [[unlock.id, order]]);
});

test("Lock again refreshes every view of the same tree and reports its failure", async () => {
  const { views, locked } = windowViews();
  let refreshed = 0;
  const refresh = () => { refreshed++; };
  views.show({ ...view(), refresh });
  views.show({ ...view(line), refresh });
  views.receive(order, status({ unlock }));
  views.receive(line, status({ unlock }));
  await views.lock(unlock.id, order);
  assert.deepEqual(locked, [[unlock.id, order]]);
  assert.equal(refreshed, 2);
  const failing = new RecordViews(async () => { throw { kind: "grpc" }; });
  await assert.rejects(failing.lock(unlock.id, order), { kind: "grpc" });
});

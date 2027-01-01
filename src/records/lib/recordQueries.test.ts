import assert from "node:assert/strict";
import test, { afterEach, type TestContext } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { AdjacentAnchor, AdjacentDirection, AdjacentScope } from "./recordQueries.ts";

const { adjacentRecord, holdRecord, linkedRecord, newShownRecords } = loadSource("records/lib/recordQueries") as typeof import("./recordQueries");
const { freshAnswer, queryClient } = loadSource("shared/api/queryClient") as typeof import("../../shared/api/queryClient");
const { createWorkspaceCache } = loadSource("workspace/workspaceCache") as typeof import("../../workspace/workspaceCache");
const { recordsApi } = loadSource("records/api") as typeof import("../api");

const shown = newShownRecords();
const scope: AdjacentScope = { shown, profile: "default", table: "invoices", navigationMode: "id", dataRevision: 1 };
const anchor: AdjacentAnchor = { id: "5", position: 5 };
const links = { shown, profile: "default", dataRevision: 1, schemaRevision: 1 };

afterEach(() => queryClient.clear());

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, refuse) => { resolve = accept; reject = refuse; });
  return { promise, resolve, reject };
}

function signIn() {
  const cache = createWorkspaceCache({} as Parameters<typeof createWorkspaceCache>[0]);
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  return { cache, session: cache.getSession()! };
}

/** Every requested neighbour, answered by `answer` with the number of the request. */
function neighbours(t: TestContext, answer: (call: number) => Promise<unknown>) {
  const requests: unknown[][] = [];
  t.mock.method(recordsApi, "getAdjacentRecord", (...args: unknown[]) => { requests.push(args); return answer(requests.length); });
  return requests;
}

test("a neighbour on its way is asked for once and awaited, and once arrived it is ready", async (t) => {
  const response = deferred<string>();
  const requests = neighbours(t, () => response.promise);
  const { session } = signIn();
  const next = adjacentRecord(session, scope, anchor, 1);
  const release = holdRecord(next);
  assert.equal(freshAnswer(next), undefined);
  const step = session.read(adjacentRecord(session, scope, anchor, 1));
  response.resolve("row 6");
  assert.equal(await step, "row 6");
  assert.equal(freshAnswer(next), "row 6");
  assert.deepEqual(requests, [["default", "invoices", "5", 1, "id", 5]]);
  release();
});

test("each direction, anchor, table, mode and data revision is its own row", async (t) => {
  neighbours(t, async (call) => `row ${call}`);
  const { session } = signIn();
  const ready = (changed: Partial<AdjacentScope>, from = anchor, direction: AdjacentDirection = 1) =>
    freshAnswer(adjacentRecord(session, { ...scope, ...changed }, from, direction));
  await session.read(adjacentRecord(session, scope, anchor, 1));
  assert.equal(ready({}), "row 1");
  assert.equal(ready({}, anchor, -1), undefined);
  assert.equal(ready({}, { id: "5", position: 7 }), undefined);
  assert.equal(ready({}, { id: "6", position: 5 }), undefined);
  for (const changed of [{ profile: "other" }, { table: "orders" }, { navigationMode: "position" as const }, { dataRevision: 2 }]) {
    assert.equal(ready(changed), undefined, JSON.stringify(changed));
  }
});

test("a failed neighbour is never kept, so the next step asks again", async (t) => {
  neighbours(t, async (call) => { if (call === 1) throw new Error("offline"); return "row 6"; });
  const { session } = signIn();
  const next = adjacentRecord(session, scope, anchor, 1);
  await assert.rejects(session.read(next), /offline/);
  assert.equal(freshAnswer(next), undefined);
  assert.equal(await session.read(next), "row 6");
});

test("a held neighbour outlasts any time spent on the shown row, and is forgotten after leaving it", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const requests = neighbours(t, async () => "row 6");
  const { session } = signIn();
  const next = adjacentRecord(session, scope, anchor, 1);
  const release = holdRecord(next);
  await session.read(next);
  t.mock.timers.tick(3_600_000);
  assert.equal(freshAnswer(next), "row 6");
  release();
  t.mock.timers.tick(30_000);
  assert.equal(freshAnswer(next), undefined);
  assert.equal(requests.length, 1);
});

test("a step waiting for a neighbour whose read ahead fails asks for it once itself", async (t) => {
  const guess = deferred<string>();
  const requests = neighbours(t, (call) => call === 1 ? guess.promise : Promise.resolve("row 6"));
  const { session } = signIn();
  const next = adjacentRecord(session, scope, anchor, 1);
  const release = holdRecord(next);
  const step = session.read(next);
  const abandoned = session.read(next, () => false);
  guess.reject(new Error("guess failed"));
  const [row] = await Promise.all([step, assert.rejects(abandoned, /guess failed/)]);
  assert.equal(row, "row 6");
  assert.equal(requests.length, 2);
  release();
});

test("after a write or in a newly opened editor no earlier row is shown, and a request on its way answers its caller only", async (t) => {
  const old = deferred<string>();
  const requests = neighbours(t, (call) => call === 1 ? old.promise : Promise.resolve("new row 6"));
  let customers = 0;
  t.mock.method(recordsApi, "getRecord", async () => `customer ${++customers}`);
  const { session } = signIn();
  await session.read(linkedRecord(session, links, "customers", "1"));
  const step = session.read(adjacentRecord(session, scope, anchor, 1));

  const after = { shown: newShownRecords() };
  const next = adjacentRecord(session, { ...scope, ...after }, anchor, 1);
  assert.equal(freshAnswer(linkedRecord(session, { ...links, ...after }, "customers", "1")), undefined);
  assert.equal(await session.read(linkedRecord(session, { ...links, ...after }, "customers", "1")), "customer 2");
  assert.equal(await session.read(next), "new row 6");
  old.resolve("old row 6");
  assert.equal(await step, "old row 6");
  assert.equal(freshAnswer(next), "new row 6");
  assert.equal(requests.length, 2);
});

test("links to the same record share one request until something changes, and a failure is asked again", async (t) => {
  let calls = 0;
  t.mock.method(recordsApi, "getRecord", async (profile: string, table: string, id: string) => {
    calls += 1;
    if (id === "9" && calls === 2) throw new Error("offline");
    return `${profile}/${table}/${id} ${calls}`;
  });
  const { session } = signIn();
  const customer = () => session.read(linkedRecord(session, links, "customers", "1"));
  assert.deepEqual(await Promise.all([customer(), customer()]), Array(2).fill("default/customers/1 1"));
  assert.equal(await customer(), "default/customers/1 1");
  const other = linkedRecord(session, links, "customers", "9");
  await assert.rejects(session.read(other), /offline/);
  assert.equal(await session.read(other), "default/customers/9 3");
  for (const [index, changed] of [{ profile: "purchases" }, { dataRevision: 2 }, { schemaRevision: 2 }].entries()) {
    const profile = changed.profile ?? "default";
    assert.equal(await session.read(linkedRecord(session, { ...links, ...changed }, "customers", "1")), `${profile}/customers/1 ${index + 4}`);
  }
});

test("another session neither sees nor receives the records of the one before", async (t) => {
  const old = deferred<string>();
  neighbours(t, () => old.promise);
  const { cache, session: alice } = signIn();
  const step = alice.read(adjacentRecord(alice, scope, anchor, 1));
  cache.resetWorkspaceCacheIfScopeChanged("bob");
  await assert.rejects(step, /Workspace session changed/);
  old.resolve("row 6");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(freshAnswer(adjacentRecord(cache.getSession()!, scope, anchor, 1)), undefined);
  assert.equal(freshAnswer(adjacentRecord(alice, scope, anchor, 1)), undefined);
});

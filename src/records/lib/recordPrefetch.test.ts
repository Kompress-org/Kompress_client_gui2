import assert from "node:assert/strict";
import test, { afterEach, type TestContext } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const prefetch = loadSource("records/lib/recordPrefetch") as typeof import("./recordPrefetch");
const { queryClient } = loadSource("shared/api/queryClient") as typeof import("../../shared/api/queryClient");
const { createWorkspaceCache } = loadSource("workspace/workspaceCache") as typeof import("../../workspace/workspaceCache");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../../workspace/store");
const { recordsApi } = loadSource("records/api") as typeof import("../api");
const { tablesApi } = loadSource("tables/api") as typeof import("../../tables/api");
const { scriptsApi } = loadSource("scripts/api") as typeof import("../../scripts/api");
const { validationApi } = loadSource("validation/api") as typeof import("../../validation/api");
const { interactionsApi } = loadSource("interactions/api") as typeof import("../../interactions/api");

afterEach(() => queryClient.clear());

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, refuse) => { resolve = accept; reject = refuse; });
  return { promise, resolve, reject };
}

const row = (id: string) => ({ row: { id, data: { id } } });
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A server with empty tables. `last` answers the last row of a table, with the number of that request. `rows.most` of them ran at once. */
function world(t: TestContext, last: (call: number) => Promise<unknown> = async (call) => row(String(call))) {
  const calls = { last: [] as string[], structure: 0, mode: 0 };
  const rows = { running: 0, most: 0 };
  t.mock.method(tablesApi, "getTableStructure", async () => { calls.structure += 1; return { columns: [] }; });
  t.mock.method(tablesApi, "getTableColumnInfo", async () => []);
  t.mock.method(tablesApi, "getCarryRules", async () => ({ effective: [], defaults_changed: false }));
  t.mock.method(tablesApi, "getRecordNavigation", async () => { calls.mode += 1; return { effective: "id" }; });
  t.mock.method(scriptsApi, "getTableScripts", async () => ({ scripts: [] }));
  t.mock.method(validationApi, "getTableValidation", async () => ({ fields: [] }));
  t.mock.method(interactionsApi, "getTableInteractions", async () => ({ rules: [] }));
  t.mock.method(recordsApi, "getLastRecord", async (_profile: string, table: string) => {
    calls.last.push(table);
    rows.most = Math.max(rows.most, ++rows.running);
    try { return await last(calls.last.length); } finally { rows.running -= 1; }
  });
  const details = { asked: 0 };
  const cache = createWorkspaceCache({ getProfileDetails: async () => { details.asked += 1; return { tables: [] }; } } as unknown as Parameters<typeof createWorkspaceCache>[0]);
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  const session = cache.getSession()!;
  const revisions = () => { const { recordDataRevision, schemaRevision } = useWorkspace.getState(); return [recordDataRevision, schemaRevision] as const; };
  return {
    calls, rows, details, cache, session,
    point: (table: string) => prefetch.prefetchTableOpen(session, "sales", "sales", table),
    open: (table: string, options: { force?: boolean; wanted?: () => boolean } = {}) =>
      prefetch.loadOrJoinTableOpen(session, ...revisions(), "sales", "sales", table, undefined, options),
    peek: (table: string) => prefetch.peekPrefetchedTableOpen(session, ...revisions(), "sales", "sales", table),
    metadata: (force = false) => prefetch.fetchTableMetadata(session, revisions()[1], "sales", "sales", "orders", { force }),
    peekMetadata: () => prefetch.peekTableMetadata(session, revisions()[1], "sales", "sales", "orders"),
  };
}

test("opening a table joins the read started by pointing at it, and shows it at once when it arrived", async (t) => {
  const response = deferred<unknown>();
  const { calls, point, open, peek } = world(t, () => response.promise);
  point("orders");
  await settle();
  assert.equal(peek("orders"), undefined);
  const opened = open("orders");
  response.resolve(row("7"));
  const { loaded, navigationMode, metadata } = await opened;
  assert.deepEqual([loaded, navigationMode, metadata.complete], [row("7"), "id", true]);
  assert.equal(peek("orders")?.loaded, loaded);
  assert.deepEqual(calls, { last: ["orders"], structure: 1, mode: 1 });
});

test("an opened table is kept for 15 seconds, its metadata and navigation mode for a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const { calls, open, peek, peekMetadata } = world(t);
  await open("orders");
  t.mock.timers.tick(14_999);
  assert.ok(peek("orders"));
  t.mock.timers.tick(1);
  assert.equal(peek("orders"), undefined);
  assert.ok(peekMetadata());
  await open("orders");
  assert.deepEqual(calls, { last: ["orders", "orders"], structure: 1, mode: 1 });
  t.mock.timers.tick(45_000);
  assert.equal(peekMetadata(), undefined);
});

test("pointing at many tables reads only three ahead, and opening another one is not held back", async (t) => {
  const response = deferred<unknown>();
  const { calls, point, open } = world(t, (call) => call <= 3 ? response.promise : Promise.resolve(row("1")));
  for (const table of ["orders", "invoices", "items", "stock"]) point(table);
  await settle();
  assert.deepEqual(calls.last, ["orders", "invoices", "items"]);
  await open("stock");
  assert.deepEqual(calls.last, ["orders", "invoices", "items", "stock"]);
  response.resolve(row("1"));
  await settle();
  point("customers");
  await settle();
  assert.equal(calls.last.at(-1), "customers");
});

test("rows saved while a table opens do not hold it up, and the next opening reads it again", async (t) => {
  const response = deferred<unknown>();
  const { calls, open, peek } = world(t, (call) => call === 1 ? response.promise : Promise.resolve(row("8")));
  const opened = open("orders");
  await settle();
  prefetch.invalidateRecordNavigation();
  prefetch.invalidateRecordNavigation();
  response.resolve(row("7"));
  assert.deepEqual((await opened).loaded, row("7"));
  assert.equal(calls.last.length, 1);
  assert.equal(peek("orders"), undefined);
  assert.deepEqual((await open("orders")).loaded, row("8"));
  assert.equal(calls.mode, 2);
});

test("a new data or schema revision reads the table again", async (t) => {
  const initial = useWorkspace.getState();
  t.after(() => useWorkspace.setState(initial, true));
  const { calls, open, peek, peekMetadata } = world(t);
  await open("orders");
  useWorkspace.getState().bumpRecordDataRevision();
  assert.equal(peek("orders"), undefined);
  assert.ok(peekMetadata());
  await open("orders");
  assert.equal(calls.structure, 1);
  useWorkspace.getState().bumpSchemaRevision();
  assert.equal(peek("orders"), undefined);
  assert.equal(peekMetadata(), undefined);
});

test("a forced read replaces the one on its way, and both callers get its answer", async (t) => {
  const old = deferred<unknown>();
  const { calls, open, peek } = world(t, (call) => call === 1 ? old.promise : Promise.resolve(row("8")));
  const waiting = open("orders");
  await settle();
  const forced = open("orders", { force: true });
  assert.deepEqual((await Promise.all([waiting, forced])).map(({ loaded }) => loaded), [row("8"), row("8")]);
  old.resolve(row("7"));
  await settle();
  assert.deepEqual(peek("orders")?.loaded, row("8"));
  assert.equal(calls.last.length, 2);
});

test("incomplete metadata reaches its caller and is asked for again", async (t) => {
  const { metadata, peekMetadata } = world(t);
  const structure = t.mock.method(tablesApi, "getTableStructure", async () => {
    if (structure.mock.callCount() === 0) throw new Error("offline");
    return { columns: [] };
  });
  assert.equal((await metadata()).complete, false);
  assert.equal(peekMetadata(), undefined);
  const complete = await metadata();
  assert.equal(complete.complete, true);
  assert.equal(peekMetadata(), complete);
});

test("a table that failed to open is asked for once, and again when it is opened again", async (t) => {
  const { calls, point, open, peek } = world(t, async (call) => { if (call < 3) throw new Error("record unavailable"); return row("7"); });
  point("orders");
  await settle();
  assert.equal(calls.last.length, 1);
  await assert.rejects(open("orders"), /record unavailable/);
  assert.equal(calls.last.length, 2);
  assert.equal(peek("orders"), undefined);
  assert.deepEqual((await open("orders")).loaded, row("7"));
});

/** Points at a table, whose last row is then answered by `guess`. Later requests are answered by `then`. */
async function pointed(t: TestContext, then: () => Promise<unknown>, prepare = () => {}) {
  const guess = deferred<unknown>();
  const server = world(t, (call) => call === 1 ? guess.promise : then());
  prepare();
  server.point("orders");
  await settle();
  return { ...server, guess };
}

test("opening a table whose read ahead fails reads it once for everybody who opened it", async (t) => {
  const { calls, rows, guess, open, peek } = await pointed(t, async () => row("7"));
  const opened = [open("orders"), open("orders")];
  guess.reject(new Error("guess failed"));
  for (const { loaded } of await Promise.all(opened)) assert.deepEqual(loaded, row("7"));
  assert.deepEqual(calls, { last: ["orders", "orders"], structure: 1, mode: 1 });
  assert.equal(rows.most, 1);
  assert.deepEqual(peek("orders")?.loaded, row("7"));
});

test("the failure of the person's own read is shown and not asked again", async (t) => {
  const { calls, guess, open } = await pointed(t, async () => { throw new Error("record unavailable"); });
  const opened = open("orders");
  guess.reject(new Error("guess failed"));
  await assert.rejects(opened, /record unavailable/);
  await settle();
  assert.equal(calls.last.length, 2);
});

test("a read ahead without all metadata is not handed to the person opening the table", async (t) => {
  const { calls, guess, open } = await pointed(t, async () => row("7"), () => {
    const scripts = t.mock.method(scriptsApi, "getTableScripts", async () => {
      if (scripts.mock.callCount() === 0) throw new Error("offline");
      return { scripts: [] };
    });
  });
  const opened = open("orders");
  guess.resolve(row("6"));
  const { loaded, metadata } = await opened;
  assert.equal(metadata.complete, true);
  assert.deepEqual(loaded, row("7"));
  assert.equal(calls.structure, 2);
});

test("metadata whose read ahead fails is read again for the person who needs it", async (t) => {
  const { session, metadata } = world(t);
  const rules = deferred<unknown>();
  const carry = t.mock.method(tablesApi, "getCarryRules", () => carry.mock.callCount() === 0 ? rules.promise : Promise.resolve({ effective: [], defaults_changed: false }));
  prefetch.prefetchTableMetadata(session, "sales", "sales", "orders");
  const needed = metadata();
  rules.reject(new Error("guess failed"));
  assert.equal((await needed).complete, true);
  assert.equal(carry.mock.callCount(), 2);
});

test("a forced metadata read stays forced while somebody else waits for the read ahead it replaces", async (t) => {
  const { session, details, metadata } = world(t);
  const rules = deferred<unknown>();
  const carry = t.mock.method(tablesApi, "getCarryRules", () => carry.mock.callCount() === 0 ? rules.promise : Promise.resolve({ effective: [], defaults_changed: false }));
  prefetch.prefetchTableMetadata(session, "sales", "sales", "orders");
  await settle();
  assert.equal(details.asked, 1);
  const waiting = metadata();
  const forced = metadata(true);
  assert.equal(await waiting, await forced);
  assert.equal(details.asked, 2);
  assert.equal(carry.mock.callCount(), 2);
  rules.reject(new Error("guess failed"));
  await settle();
});

test("the person's own read starts only when nothing of the failed read ahead still runs", async (t) => {
  const structure = deferred<unknown>();
  const { calls, rows, point, open } = world(t, async (call) => { if (call === 1) throw new Error("guess failed"); return row("7"); });
  const asked = t.mock.method(tablesApi, "getTableStructure", () => structure.promise);
  point("orders");
  const opened = open("orders");
  await settle();
  assert.equal(calls.last.length, 1);
  structure.resolve({ columns: [] });
  assert.deepEqual((await opened).loaded, row("7"));
  assert.equal(asked.mock.callCount(), 1);
  assert.equal(rows.most, 1);
});

test("a table the person no longer waits for is not read again after its read ahead failed", async (t) => {
  const { calls, guess, open } = await pointed(t, async () => row("7"));
  let waiting = true;
  const opened = open("orders", { wanted: () => waiting });
  waiting = false;
  guess.reject(new Error("guess failed"));
  await assert.rejects(opened, /guess failed/);
  await settle();
  assert.equal(calls.last.length, 1);
});

test("a table is not read again when the session changes while it waits for the read ahead", async (t) => {
  const { calls, cache, guess, open } = await pointed(t, async () => row("7"));
  const opened = open("orders");
  cache.resetWorkspaceCacheIfScopeChanged("bob");
  await assert.rejects(opened, /Workspace session changed/);
  guess.reject(new Error("guess failed"));
  await settle();
  assert.equal(calls.last.length, 1);
});

test("a forced read that replaces a read ahead answers everybody, also when it fails", async (t) => {
  const own = deferred<unknown>();
  const { calls, guess, open } = await pointed(t, () => own.promise);
  const opened = open("orders");
  const forced = open("orders", { force: true });
  await settle();
  own.reject(new Error("record unavailable"));
  await Promise.all([opened, forced].map((caller) => assert.rejects(caller, /record unavailable/)));
  guess.resolve(row("6"));
  await settle();
  assert.equal(calls.last.length, 2);
});

test("leaving the session ends a table on its way and forgets every opened one", async (t) => {
  const response = deferred<unknown>();
  const { cache, session, open, peek, point } = world(t, (call) => call === 1 ? Promise.resolve(row("7")) : response.promise);
  await open("orders");
  const waiting = open("invoices");
  await settle();
  cache.resetWorkspaceCacheIfScopeChanged("bob");
  await assert.rejects(waiting, /Workspace session changed/);
  assert.equal(peek("orders"), undefined);
  point("items");
  response.resolve(row("8"));
  await settle();
  assert.deepEqual(queryClient.getQueryCache().findAll({ queryKey: session.queryKey }), []);
});

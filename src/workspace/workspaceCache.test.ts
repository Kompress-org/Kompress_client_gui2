import assert from "node:assert/strict";
import test, { afterEach } from "node:test";

import { queryClient } from "../shared/api/queryClient.ts";
import { createWorkspaceCache } from "./workspaceCache.ts";

type Api = Parameters<typeof createWorkspaceCache>[0];

afterEach(() => queryClient.clear());

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, refuse) => { resolve = accept; reject = refuse; });
  return { promise, resolve, reject };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function cacheOf(api: Partial<Api>) {
  return createWorkspaceCache({
    getProfileTree: async () => ({}),
    getTableCatalog: async () => [],
    getProfileDetails: async () => ({}),
    getTableStructure: async () => ({ columns: [] }),
    getTableSample: async () => [],
    listColumnTypes: async () => ({}),
    getRecordCount: async () => 0,
    ...api,
  });
}

function signedIn(api: Partial<Api>) {
  const cache = cacheOf(api);
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  const session = cache.getSession();
  assert.ok(session);
  return session;
}

test("concurrent callers share one request and a fresh answer needs none", async () => {
  const response = deferred<number>();
  let calls = 0;
  const count = signedIn({ getRecordCount: () => { calls += 1; return response.promise; } }).recordCount("sales", "orders");

  const first = count.fetch();
  const forced = count.fetch({ force: true });
  assert.equal(count.get(), undefined);
  response.resolve(0);
  assert.deepEqual(await Promise.all([first, forced]), [0, 0]);
  assert.equal(count.get(), 0);
  assert.equal(await count.fetch(), 0);
  assert.equal(calls, 1);
});

test("an outdated answer stays readable until the next one arrives", async ({ mock }) => {
  mock.timers.enable({ apis: ["Date"], now: 0 });
  let calls = 0;
  const count = signedIn({ getRecordCount: async () => ++calls }).recordCount("sales", "orders");
  await count.fetch();
  mock.timers.tick(9_999);
  assert.equal(await count.fetch(), 1);
  mock.timers.tick(1);
  const refresh = count.fetch();
  assert.equal(count.get(), 1);
  assert.equal(await refresh, 2);
  assert.equal(count.get(), 2);
});

test("a failed refresh is left to the transport to repeat, keeps the last answer and can be asked again", async () => {
  let calls = 0;
  const count = signedIn({ getRecordCount: async () => {
    calls += 1;
    if (calls === 2) throw new Error("offline");
    return calls;
  } }).recordCount("sales", "orders");
  await count.fetch();
  await assert.rejects(count.fetch({ force: true }), /offline/);
  assert.equal(calls, 2);
  assert.equal(count.get(), 1);
  assert.equal(await count.fetch(), 3);
  assert.equal(count.get(), 3);
});

test("an invalidation drops the request on its way, and its caller gets the answer after the change", async () => {
  const old = deferred<string[]>();
  let calls = 0;
  const catalog = signedIn({ getTableCatalog: () => ++calls === 1 ? old.promise : Promise.resolve(["orders", "invoices"]) }).tableCatalog("sales");

  const waiting = catalog.fetch();
  catalog.invalidate();
  assert.deepEqual(await waiting, [{ name: "orders" }, { name: "invoices" }]);
  old.resolve(["orders"]);
  await settle();
  assert.deepEqual(catalog.get(), [{ name: "orders" }, { name: "invoices" }]);
  assert.equal(calls, 2);
});

test("a direct update outlives a request on its way", async () => {
  const old = deferred<number>();
  const count = signedIn({ getRecordCount: () => old.promise }).recordCount("sales", "orders");
  const waiting = count.fetch();
  count.set(5);
  assert.equal(await waiting, 5);
  old.resolve(3);
  await settle();
  assert.equal(count.get(), 5);
});

test("workspace metadata is shared within a session and gone after switching or logout", async () => {
  const oldTree = deferred<{ profiles: { name: string }[] }>();
  let treeCalls = 0;
  let typeCalls = 0;
  const cache = cacheOf({
    getProfileTree: () => ++treeCalls === 1 ? oldTree.promise : Promise.resolve({ profiles: [{ name: "office" }] }),
    getTableCatalog: async (profile) => ({ tables: [{ name: profile, table_kind: 1 }] }),
    getProfileDetails: async (profile) => ({ tables: [{ name: profile }] }),
    listColumnTypes: async () => { typeCalls += 1; return { currency_codes: ["EUR"] }; },
  });
  const scope = JSON.stringify(["server", "alice", "endpoint"]);
  cache.resetWorkspaceCacheIfScopeChanged(scope);
  const alice = cache.getSession();
  assert.ok(alice);
  const initial = alice.profileTree.fetch();
  cache.resetWorkspaceCacheIfScopeChanged(scope);
  assert.equal(cache.getSession(), alice);
  const joined = alice.profileTree.fetch();
  assert.equal(treeCalls, 1);

  assert.deepEqual(await alice.tableCatalog("sales").fetch(), [{ name: "sales", table_kind: 1 }]);
  assert.equal(alice.tableCatalog("office").get(), undefined);
  assert.deepEqual(await alice.profileDetails("sales").fetch(), { tables: [{ name: "sales" }] });
  assert.equal(await alice.recordCount("sales", "orders").fetch(), 0);
  assert.equal(alice.recordCount("office", "orders").get(), undefined);
  await alice.columnTypes.fetch();
  await alice.columnTypes.fetch();
  assert.equal(typeCalls, 1);

  cache.resetWorkspaceCacheIfScopeChanged(JSON.stringify(["server", "bob", "endpoint"]));
  await Promise.all([initial, joined].map((waiting) => assert.rejects(waiting, /Workspace session changed/)));
  const bob = cache.getSession();
  assert.ok(bob);
  assert.equal(bob.tableCatalog("sales").get(), undefined);
  assert.equal(bob.profileDetails("sales").get(), undefined);
  assert.equal(bob.recordCount("sales", "orders").get(), undefined);
  assert.equal(bob.columnTypes.get(), undefined);
  assert.deepEqual(await bob.profileTree.fetch(), { profiles: [{ name: "office" }] });

  oldTree.resolve({ profiles: [{ name: "sales" }] });
  await settle();
  assert.equal(alice.profileTree.get(), undefined);
  assert.deepEqual(bob.profileTree.get(), { profiles: [{ name: "office" }] });
  assert.deepEqual(queryClient.getQueryCache().findAll({ queryKey: alice.queryKey }), []);

  cache.resetWorkspaceCacheIfScopeChanged(null);
  assert.equal(cache.getSession(), null);
  assert.equal(bob.profileTree.get(), undefined);
  await assert.rejects(bob.profileTree.fetch(), /Workspace session changed/);
  cache.resetWorkspaceCacheIfScopeChanged(scope);
  assert.notEqual(cache.getSession(), alice);
  assert.equal(cache.getSession()?.tableCatalog("sales").get(), undefined);
});

test("global and named catalogs have separate keys and loaders", async () => {
  const calls: (string | undefined)[] = [];
  const session = signedIn({ getTableCatalog: async (profile) => {
    calls.push(profile);
    return { tables: [profile ?? "shared"] };
  } });

  const global = session.tableCatalog(undefined);
  const named = session.tableCatalog("__global__");
  const pending = [global.fetch(), session.tableCatalog().fetch(), named.fetch()];
  assert.deepEqual(calls, [undefined, "__global__"]);
  assert.deepEqual(await Promise.all(pending), [[{ name: "shared" }], [{ name: "shared" }], [{ name: "__global__" }]]);

  session.invalidateProfile("__global__");
  await global.fetch();
  await named.fetch();
  assert.deepEqual(calls, [undefined, "__global__", "__global__"]);
});

test("invalidating a profile asks again for its tables only, and invalidating all asks for everything", async () => {
  const calls: string[] = [];
  const session = signedIn({
    getProfileTree: async () => { calls.push("tree"); return {}; },
    getTableCatalog: async (profile) => { calls.push(`catalog ${profile}`); return []; },
    getProfileDetails: async (profile) => { calls.push(`details ${profile}`); return { tables: [{ name: `${profile}:${calls.length}` }] }; },
    getTableStructure: async (profile, table) => { calls.push(`structure ${profile}/${table}`); return { columns: [] }; },
    listColumnTypes: async () => { calls.push("types"); return {}; },
    getRecordCount: async () => { calls.push("count"); return 1; },
  });
  const read = async () => {
    calls.length = 0;
    await Promise.all([session.profileTree, session.columnTypes, session.recordCount("sales", "orders"), ...["sales", "office"].flatMap((profile) =>
      [session.tableCatalog(profile), session.profileDetails(profile), session.tableStructure(profile, "orders")])]
      .map((resource) => resource.fetch()));
    return [...calls].sort();
  };
  const all = ["catalog office", "catalog sales", "count", "details office", "details sales", "structure office/orders", "structure sales/orders", "tree", "types"];
  assert.deepEqual(await read(), all);
  assert.deepEqual(await read(), []);

  const first = session.profileDetails("sales").get();
  assert.ok(first);
  session.invalidateProfile("sales");
  assert.equal(session.profileDetails("sales").get(), first);
  assert.deepEqual(await read(), ["catalog sales", "details sales", "structure sales/orders", "tree"]);

  session.invalidateAll();
  assert.equal(session.recordCount("sales", "orders").get(), 1);
  assert.deepEqual(await read(), all);
});

test("the structure of a table stays the same until it is invalidated, also when it was asked for long ago", async ({ mock }) => {
  mock.timers.enable({ apis: ["Date"], now: 0 });
  const calls: string[] = [];
  const session = signedIn({ getTableStructure: async (profile, table) => { calls.push(`${profile}/${table}`); return { columns: [] }; } });
  const structure = session.tableStructure("sales", "orders");
  const first = await structure.fetch();
  mock.timers.tick(3_600_000);
  assert.equal(await structure.fetch(), first);
  await session.tableStructure("office", "orders").fetch();
  session.invalidateStructures("sales");
  assert.notEqual(await structure.fetch(), first);
  await session.tableStructure("office", "orders").fetch();
  assert.deepEqual(calls, ["sales/orders", "office/orders", "sales/orders"]);
});

test("answers are kept as received, so callers can tell whether theirs is still the cached one", async () => {
  const tree = signedIn({ getProfileTree: async () => ({ profiles: [{ name: "sales" }] }) }).profileTree;
  const first = await tree.fetch();
  assert.equal(tree.get(), first);
  const second = await tree.fetch({ force: true });
  assert.deepEqual(second, first);
  assert.notEqual(second, first);
  assert.equal(tree.get(), second);
});

test("saved rows outdate every count and leave other metadata cached", async () => {
  const calls = { tree: 0, count: 0 };
  const session = signedIn({
    getProfileTree: async () => { calls.tree += 1; return {}; },
    getRecordCount: async () => ++calls.count,
  });
  const orders = session.recordCount("sales", "orders");
  const invoices = session.recordCount("office", "invoices");
  await Promise.all([session.profileTree.fetch(), orders.fetch(), invoices.fetch()]);
  session.invalidateCounts();
  assert.equal(orders.get(), 1);
  assert.equal(await orders.fetch(), 3);
  assert.equal(await invoices.fetch(), 4);
  await session.profileTree.fetch();
  assert.deepEqual(calls, { tree: 1, count: 4 });
});

/** Counts answered by hand, one deferred answer for each request. */
function countsByHand() {
  const requests: ReturnType<typeof deferred<number>>[] = [];
  const session = signedIn({ getRecordCount: () => {
    const request = deferred<number>();
    requests.push(request);
    return request.promise;
  } });
  return { requests, session, count: session.recordCount("sales", "orders") };
}

for (const save of ["every count", "this count"] as const) test(`a count on its way while rows are saved answers its caller but is never fresh, outdating ${save}`, async () => {
  const { requests, session, count } = countsByHand();
  const waiting = count.fetch();
  if (save === "every count") session.invalidateCounts();
  else count.invalidate();
  requests[0].resolve(40);
  assert.equal(await waiting, 40);
  assert.equal(count.get(), 40);
  assert.equal(requests.length, 1);

  const next = count.fetch();
  assert.equal(requests.length, 2);
  requests[1].resolve(41);
  assert.equal(await next, 41);
  assert.equal(await count.fetch(), 41);
  assert.equal(requests.length, 2);
});

test("an import that saves without a pause lets every count arrive and never has two requests for it", async () => {
  const { requests, session, count } = countsByHand();
  const first = count.fetch();
  const save = () => Array.from({ length: 20 }, (_, index) => {
    session.invalidateCounts();
    return count.fetch({ force: index % 2 === 0 });
  });
  const during = save();
  await settle();
  assert.equal(requests.length, 1);
  requests[0].resolve(1);
  assert.equal(await first, 1);
  await settle();
  assert.equal(requests.length, 2);

  const later = save();
  await settle();
  assert.equal(requests.length, 2);
  requests[1].resolve(2);
  assert.deepEqual(await Promise.all(during), Array(20).fill(2));
  assert.equal(count.get(), 2);
  await settle();
  assert.equal(requests.length, 3);
  requests[2].resolve(3);
  assert.deepEqual(await Promise.all(later), Array(20).fill(3));
  assert.equal(await count.fetch(), 3);
  assert.equal(requests.length, 3);
});

test("a count that fails while rows are saved fails for its caller only", async () => {
  const { requests, session, count } = countsByHand();
  const waiting = count.fetch();
  session.invalidateCounts();
  const after = count.fetch();
  requests[0].reject(new Error("offline"));
  await assert.rejects(waiting, /offline/);
  await settle();
  assert.equal(requests.length, 2);
  requests[1].resolve(7);
  assert.equal(await after, 7);
});

test("nobody waiting for an outdated count asks again after the session changed", async () => {
  let calls = 0;
  const slow = deferred<number>();
  const cache = cacheOf({ getRecordCount: () => { calls += 1; return slow.promise; } });
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  const session = cache.getSession()!;
  const count = session.recordCount("sales", "orders");
  const waiting = [count.fetch()];
  session.invalidateCounts();
  waiting.push(count.fetch());
  cache.resetWorkspaceCacheIfScopeChanged("bob");
  await Promise.all(waiting.map((caller) => assert.rejects(caller, /Workspace session changed/)));
  slow.resolve(40);
  await settle();
  assert.equal(calls, 1);
  assert.equal(cache.getSession()!.recordCount("sales", "orders").get(), undefined);
});

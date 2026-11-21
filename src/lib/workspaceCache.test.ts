import assert from "node:assert/strict";
import test from "node:test";

import { createWorkspaceCache, ResourceCache } from "./workspaceCache.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((accept) => { resolve = accept; });
  return { promise, resolve };
}

test("concurrent callers share one request and fresh values skip the loader", async () => {
  const cache = new ResourceCache<number>();
  const response = deferred<number>();
  let calls = 0;
  const load = () => { calls += 1; return response.promise; };

  const first = cache.fetch("orders", load);
  assert.equal(cache.fetch("orders", load, { force: true }), first);
  assert.equal(cache.get("orders"), undefined);
  response.resolve(0);
  assert.equal(await first, 0);
  assert.equal(cache.get("orders"), 0);
  assert.equal(await cache.fetch("orders", load), 0);
  assert.equal(calls, 1);
});

test("stale values stay readable until refresh and subscribers are notified by key", async () => {
  const cache = new ResourceCache<number>();
  const seen: (number | undefined)[] = [];
  const unsubscribe = cache.subscribe("orders", () => seen.push(cache.get("orders")));
  cache.set("invoices", 1);
  cache.set("orders", 5);

  const response = deferred<number>();
  const refresh = cache.fetch("orders", () => response.promise, { maxAgeMs: 0 });
  assert.equal(cache.get("orders"), 5);
  assert.deepEqual(seen, [5]);
  response.resolve(6);
  await refresh;
  assert.deepEqual(seen, [5, 6]);

  unsubscribe();
  cache.clear();
  assert.deepEqual(seen, [5, 6]);
});

test("a failed forced refresh keeps the last value and can be retried", async () => {
  const cache = new ResourceCache<number>();
  cache.set("orders", 4);
  await assert.rejects(cache.fetch("orders", async () => { throw new Error("offline"); }, { force: true }), /offline/);
  assert.equal(cache.get("orders"), 4);
  assert.equal(await cache.fetch("orders", async () => 7, { force: true }), 7);
  assert.equal(cache.get("orders"), 7);
});

test("invalidation keeps matching values visible and detaches older requests", async () => {
  const cache = new ResourceCache<number>();
  cache.set("catalog:sales", 4);
  cache.set("catalog:office", 5);
  cache.set("count:sales", 6);
  const old = deferred<number>();
  const pending = cache.fetch("catalog:sales", () => old.promise, { force: true });

  cache.invalidate("catalog:");
  assert.equal(cache.get("catalog:sales"), 4);
  assert.equal(await cache.fetch("catalog:sales", async () => 7), 7);
  assert.equal(await cache.fetch("catalog:office", async () => 8), 8);
  assert.equal(await cache.fetch("count:sales", async () => 9), 6);
  cache.invalidate((key) => key === "count:sales");
  assert.equal(await cache.fetch("count:sales", async () => 9), 9);

  old.resolve(10);
  await pending;
  assert.equal(cache.get("catalog:sales"), 7);
});

test("clearing a key's cache state and direct updates prevent pending writes", async () => {
  const cache = new ResourceCache<number>();
  const seen: (number | undefined)[] = [];
  cache.subscribe("orders", () => seen.push(cache.get("orders")));
  cache.set("orders", 2);
  const old = deferred<number>();
  const pending = cache.fetch("orders", () => old.promise, { force: true });

  cache.clear();
  const current = deferred<number>();
  const refresh = cache.fetch("orders", () => current.promise);
  old.resolve(3);
  await pending;
  assert.equal(cache.get("orders"), undefined);
  assert.equal(cache.fetch("orders", async () => 4), refresh);

  cache.set("orders", 5);
  current.resolve(6);
  await refresh;
  assert.equal(cache.get("orders"), 5);
  assert.deepEqual(seen, [2, undefined, 5]);
});

test("workspace metadata shares keys within a session and clears on switching or logout", async () => {
  const oldTree = deferred<{ profiles: { name: string }[] }>();
  let treeCalls = 0;
  let typeCalls = 0;
  const cache = createWorkspaceCache({
    getProfileTree: () => ++treeCalls === 1 ? oldTree.promise : Promise.resolve({ profiles: [{ name: "office" }] }),
    getTableCatalog: async (profile) => ({ tables: [{ name: profile, table_kind: 1 }] }),
    getProfileDetails: async (profile) => ({ tables: [{ name: profile }] }),
    listColumnTypes: async () => { typeCalls += 1; return { currency_codes: ["EUR"] }; },
    getRecordCount: async () => 0,
  });
  const scope = JSON.stringify(["server", "alice", "endpoint"]);
  cache.resetWorkspaceCacheIfScopeChanged(scope);
  const alice = cache.getSession();
  assert.ok(alice);
  const initial = alice.profileTree.fetch();
  await Promise.resolve();
  assert.equal(treeCalls, 1);
  cache.resetWorkspaceCacheIfScopeChanged(scope);
  assert.equal(cache.getSession(), alice);
  assert.equal(alice.profileTree.fetch(), initial);

  const catalog = alice.tableCatalog("sales").fetch();
  assert.equal(alice.tableCatalog("sales").fetch(), catalog);
  assert.deepEqual(await catalog, [{ name: "sales", table_kind: 1 }]);
  assert.equal(alice.tableCatalog("office").get(), undefined);
  assert.deepEqual(await alice.profileDetails("sales").fetch(), { tables: [{ name: "sales" }] });
  assert.equal(await alice.recordCount("sales", "orders").fetch(), 0);
  assert.equal(alice.recordCount("office", "orders").get(), undefined);
  await alice.columnTypes.fetch();
  await alice.columnTypes.fetch();
  assert.equal(typeCalls, 1);

  cache.resetWorkspaceCacheIfScopeChanged(JSON.stringify(["server", "bob", "endpoint"]));
  const bob = cache.getSession();
  assert.ok(bob);
  assert.equal(bob.tableCatalog("sales").get(), undefined);
  assert.equal(bob.profileDetails("sales").get(), undefined);
  assert.equal(bob.recordCount("sales", "orders").get(), undefined);
  assert.equal(bob.columnTypes.get(), undefined);
  assert.deepEqual(await bob.profileTree.fetch(), { profiles: [{ name: "office" }] });

  oldTree.resolve({ profiles: [{ name: "sales" }] });
  await assert.rejects(initial, /Workspace session changed/);
  assert.equal(alice.profileTree.get(), undefined);
  assert.deepEqual(bob.profileTree.get(), { profiles: [{ name: "office" }] });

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
  const cache = createWorkspaceCache({
    getProfileTree: async () => ({}),
    getTableCatalog: async (profile) => {
      calls.push(profile);
      return { tables: [profile ?? "shared"] };
    },
    getProfileDetails: async () => ({}),
    listColumnTypes: async () => ({}),
    getRecordCount: async () => 0,
  });
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  const session = cache.getSession();
  assert.ok(session);

  const global = session.tableCatalog(undefined);
  const named = session.tableCatalog("__global__");
  const pending = global.fetch();
  assert.equal(session.tableCatalog().fetch(), pending);
  assert.notEqual(named.fetch(), pending);
  assert.deepEqual(await named.fetch(), [{ name: "__global__" }]);
  assert.deepEqual(await pending, [{ name: "shared" }]);
  assert.deepEqual(calls, [undefined, "__global__"]);

  session.invalidateProfile("__global__");
  await global.fetch();
  await named.fetch();
  assert.deepEqual(calls, [undefined, "__global__", "__global__"]);
});

test("profile details share requests by owner and child scope and revalidate on invalidation", async () => {
  const response = deferred<{ tables: { name: string }[] }>();
  const detailCalls: [string, string | undefined][] = [];
  const catalogCalls: (string | undefined)[] = [];
  let treeCalls = 0;
  let typeCalls = 0;
  let countCalls = 0;
  const cache = createWorkspaceCache({
    getProfileTree: async () => { treeCalls += 1; return {}; },
    getTableCatalog: async (profile) => { catalogCalls.push(profile); return []; },
    getProfileDetails: async (profile, child) => {
      detailCalls.push([profile, child]);
      if (detailCalls.length === 1) return response.promise;
      return { tables: [{ name: `${profile}/${child ?? profile}` }] };
    },
    listColumnTypes: async () => { typeCalls += 1; return {}; },
    getRecordCount: async () => ++countCalls,
  });
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  const session = cache.getSession();
  assert.ok(session);

  const details = session.profileDetails("sales");
  const otherChild = session.profileDetails("sales", "office");
  const shared = session.profileDetails("shared", "sales");
  const other = session.profileDetails("office");
  const initial = details.fetch();
  assert.equal(session.profileDetails("sales", "sales").fetch({ force: true }), initial);
  assert.equal(details.get(), undefined);
  const first = { tables: [{ name: "orders" }] };
  response.resolve(first);
  assert.equal(await initial, first);
  assert.equal(details.get(), first);
  assert.equal(await details.fetch(), first);
  const otherDetails = await other.fetch();
  assert.deepEqual(await otherChild.fetch(), { tables: [{ name: "sales/office" }] });
  assert.deepEqual(await shared.fetch(), { tables: [{ name: "shared/sales" }] });
  assert.deepEqual(detailCalls, [["sales", undefined], ["office", undefined], ["sales", "office"], ["shared", "sales"]]);
  const salesCatalog = session.tableCatalog("sales");
  const officeCatalog = session.tableCatalog("office");
  await Promise.all([session.profileTree.fetch(), salesCatalog.fetch(), officeCatalog.fetch()]);

  session.invalidateProfile("sales");
  assert.equal(details.get(), first);
  await Promise.all([session.profileTree.fetch(), salesCatalog.fetch(), officeCatalog.fetch()]);
  assert.deepEqual(await details.fetch(), { tables: [{ name: "sales/sales" }] });
  await otherChild.fetch();
  await shared.fetch();
  assert.equal(await other.fetch(), otherDetails);
  assert.deepEqual(detailCalls.slice(4), [["sales", undefined], ["sales", "office"], ["shared", "sales"]]);
  assert.equal(treeCalls, 2);
  assert.deepEqual(catalogCalls, ["sales", "office", "sales"]);

  const count = session.recordCount("sales", "orders");
  await Promise.all([session.columnTypes.fetch(), count.fetch()]);
  session.invalidateAll();
  assert.equal(count.get(), 1);
  await Promise.all([session.profileTree.fetch(), officeCatalog.fetch(), other.fetch(), session.columnTypes.fetch(), count.fetch()]);
  assert.equal(treeCalls, 3);
  assert.deepEqual(catalogCalls, ["sales", "office", "sales", "office"]);
  assert.deepEqual(detailCalls.slice(7), [["office", undefined]]);
  assert.equal(typeCalls, 2);
  assert.equal(count.get(), 2);

  session.clear();
  assert.equal(details.get(), undefined);
  assert.equal(other.get(), undefined);
});

test("count invalidation refetches counts and leaves other metadata cached", async () => {
  let treeCalls = 0;
  let catalogCalls = 0;
  let detailCalls = 0;
  let countCalls = 0;
  const cache = createWorkspaceCache({
    getProfileTree: async () => { treeCalls += 1; return {}; },
    getTableCatalog: async () => { catalogCalls += 1; return []; },
    getProfileDetails: async () => { detailCalls += 1; return {}; },
    listColumnTypes: async () => ({}),
    getRecordCount: async () => ++countCalls,
  });
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  const session = cache.getSession();
  assert.ok(session);

  const orders = session.recordCount("sales", "orders");
  const invoices = session.recordCount("office", "invoices");
  await Promise.all([session.profileTree.fetch(), session.tableCatalog("sales").fetch(), session.profileDetails("sales").fetch(), orders.fetch(), invoices.fetch()]);
  assert.equal(countCalls, 2);

  session.invalidateCounts();
  assert.equal(orders.get(), 1);
  assert.equal(await orders.fetch(), 3);
  assert.equal(await invoices.fetch(), 4);
  await Promise.all([session.profileTree.fetch(), session.tableCatalog("sales").fetch(), session.profileDetails("sales").fetch()]);
  assert.equal(treeCalls, 1);
  assert.equal(catalogCalls, 1);
  assert.equal(detailCalls, 1);
});

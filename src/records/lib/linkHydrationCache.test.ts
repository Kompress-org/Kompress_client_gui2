import assert from "node:assert/strict";
import test from "node:test";
import { LinkHydrationCache } from "./linkHydrationCache.ts";

const scope = { profile: "sales", dataRevision: 1, schemaRevision: 1 };
const scopeKey = JSON.stringify(scope);

test("matching links share a pending request and reuse the resolved value", async () => {
  const cache = new LinkHydrationCache<string>();
  let calls = 0;
  const load = async () => { calls += 1; return "customer"; };
  const first = cache.getOrFetch(scopeKey, "customers", "1", load);
  const second = cache.getOrFetch(scopeKey, "customers", "1", load);
  assert.equal(first, second);
  assert.equal(await first, "customer");
  assert.equal(cache.getOrFetch(scopeKey, "customers", "1", load), "customer");
  assert.equal(calls, 1);
  assert.equal(await cache.getOrFetch(scopeKey, "currencies", "1", async () => "EUR"), "EUR");
  assert.equal(await cache.getOrFetch(scopeKey, "customers", "2", async () => "other customer"), "other customer");
});

test("a change in profile, data revision or schema revision discards the previous scope", async () => {
  for (const change of [{ profile: "purchases" }, { dataRevision: 2 }, { schemaRevision: 2 }]) {
    const cache = new LinkHydrationCache<string>();
    await cache.getOrFetch(scopeKey, "customers", "1", async () => "old");
    assert.equal(await cache.getOrFetch(JSON.stringify({ ...scope, ...change }), "customers", "1", async () => "new"), "new");
    assert.equal(await cache.getOrFetch(scopeKey, "customers", "1", async () => "reloaded"), "reloaded");
  }
});

test("null results and loader errors are forgotten", async () => {
  const cache = new LinkHydrationCache<string>();
  assert.equal(await cache.getOrFetch(scopeKey, "customers", "1", async () => null), null);
  assert.equal(await cache.getOrFetch(scopeKey, "customers", "1", async () => { throw new Error("offline"); }), null);
  assert.equal(await cache.getOrFetch(scopeKey, "customers", "1", () => { throw new Error("offline"); }), null);
  assert.equal(await cache.getOrFetch(scopeKey, "customers", "1", async () => "customer"), "customer");
});

test("the oldest entry is evicted when capacity is exceeded", async () => {
  const cache = new LinkHydrationCache<string>(2);
  const load = async () => "old";
  for (const id of ["1", "2", "3"]) await cache.getOrFetch(scopeKey, "customers", id, load);
  assert.equal(cache.getOrFetch(scopeKey, "customers", "2", load), "old");
  assert.equal(cache.getOrFetch(scopeKey, "customers", "3", load), "old");
  assert.equal(await cache.getOrFetch(scopeKey, "customers", "1", async () => "reloaded"), "reloaded");
});

test("clearing forgets resolved and pending links even if an old request finishes later", async () => {
  const cache = new LinkHydrationCache<string>();
  let resolveOld!: (value: string) => void;
  const response = new Promise<string>((resolve) => { resolveOld = resolve; });
  await cache.getOrFetch(scopeKey, "customers", "1", async () => "old");
  const pending = cache.getOrFetch(scopeKey, "customers", "2", () => response);
  cache.clear();
  assert.equal(await cache.getOrFetch(scopeKey, "customers", "1", async () => "new"), "new");
  await cache.getOrFetch(scopeKey, "customers", "2", async () => "replacement");
  resolveOld("stale");
  assert.equal(await pending, "stale");
  assert.equal(cache.getOrFetch(scopeKey, "customers", "2", async () => "unexpected"), "replacement");
});

import assert from "node:assert/strict";
import test from "node:test";
import { AdjacentPrefetch, type AdjacentScope } from "./adjacentPrefetch.ts";

const scope: AdjacentScope = { profile: "default", table: "invoices", navigationMode: "id", dataRevision: 1 };
const anchor = { id: "5", position: 5 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("a row on its way is fetched once and awaited; once arrived it is ready", async () => {
  const cache = new AdjacentPrefetch<string>();
  const response = deferred<string>();
  let calls = 0;
  const fetch = () => { calls += 1; return response.promise; };
  cache.prefetch(scope, anchor, 1, fetch);
  cache.prefetch(scope, anchor, 1, fetch);
  assert.equal(cache.ready(scope, anchor, 1), undefined);
  const pending = cache.pending(scope, anchor, 1);
  assert.ok(pending);
  response.resolve("row 6");
  assert.equal(await pending, "row 6");
  assert.equal(calls, 1);
  assert.equal(cache.ready(scope, anchor, 1), "row 6");
  assert.equal(cache.pending(scope, anchor, 1), undefined);
});

test("each direction and anchor is its own row", async () => {
  const cache = new AdjacentPrefetch<string>();
  cache.prefetch(scope, anchor, 1, async () => "row 6");
  cache.prefetch(scope, anchor, -1, async () => "row 4");
  await cache.pending(scope, anchor, -1);
  await cache.pending(scope, anchor, 1);
  assert.equal(cache.ready(scope, anchor, 1), "row 6");
  assert.equal(cache.ready(scope, anchor, -1), "row 4");
  assert.equal(cache.ready(scope, { id: "5", position: 7 }, 1), undefined);
  assert.equal(cache.ready(scope, { id: "6", position: 5 }, 1), undefined);
});

test("another profile, table, navigation mode or data revision drops every fetched row", async () => {
  for (const changed of [{ profile: "other" }, { table: "orders" }, { navigationMode: "position" }, { dataRevision: 2 }]) {
    const cache = new AdjacentPrefetch<string>();
    cache.prefetch(scope, anchor, 1, async () => "row 6");
    await cache.pending(scope, anchor, 1);
    assert.equal(cache.ready({ ...scope, ...changed }, anchor, 1), undefined, JSON.stringify(changed));
    assert.equal(cache.ready(scope, anchor, 1), undefined, JSON.stringify(changed));
  }
});

test("a failed fetch is never kept, so the next step asks again", async () => {
  const cache = new AdjacentPrefetch<string>();
  let calls = 0;
  cache.prefetch(scope, anchor, 1, async () => { calls += 1; throw new Error("offline"); });
  assert.equal(await cache.pending(scope, anchor, 1), undefined);
  assert.equal(cache.ready(scope, anchor, 1), undefined);
  assert.equal(cache.pending(scope, anchor, 1), undefined);
  cache.prefetch(scope, anchor, 1, async () => { calls += 1; return "row 6"; });
  await cache.pending(scope, anchor, 1);
  assert.equal(cache.ready(scope, anchor, 1), "row 6");
  assert.equal(calls, 2);
});

test("a fetch that throws at once is dropped too", async () => {
  const cache = new AdjacentPrefetch<string>();
  cache.prefetch(scope, anchor, 1, () => { throw new Error("no connection"); });
  assert.equal(await cache.pending(scope, anchor, 1), undefined);
  assert.equal(cache.ready(scope, anchor, 1), undefined);
});

test("the oldest row gives way past the capacity", async () => {
  const cache = new AdjacentPrefetch<string>(2);
  for (const id of ["1", "2", "3"]) cache.prefetch(scope, { id, position: Number(id) }, 1, async () => `after ${id}`);
  await cache.pending(scope, { id: "2", position: 2 }, 1);
  await cache.pending(scope, { id: "3", position: 3 }, 1);
  assert.equal(cache.ready(scope, { id: "1", position: 1 }, 1), undefined);
  assert.equal(cache.pending(scope, { id: "1", position: 1 }, 1), undefined);
  assert.equal(cache.ready(scope, { id: "2", position: 2 }, 1), "after 2");
  assert.equal(cache.ready(scope, { id: "3", position: 3 }, 1), "after 3");
});

test("clearing forgets rows, and a fetch arriving after it stays forgotten", async () => {
  const cache = new AdjacentPrefetch<string>();
  const response = deferred<string>();
  cache.prefetch(scope, anchor, 1, () => response.promise);
  const pending = cache.pending(scope, anchor, 1);
  cache.clear();
  response.resolve("row 6");
  await pending;
  assert.equal(cache.ready(scope, anchor, 1), undefined);
  assert.equal(cache.pending(scope, anchor, 1), undefined);
});

import assert from "node:assert/strict";
import test from "node:test";
import { TablePrefetchCache } from "./tablePrefetch.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("ready reads are synchronous and expire from the time a prefetch settles", async ({ mock }) => {
  mock.timers.enable({ apis: ["Date"], now: 0 });
  const cache = new TablePrefetchCache<string>({ ttlMs: 20 });
  const response = deferred<string>();
  const pending = cache.prefetch("workspace", "invoices", () => response.promise);
  mock.timers.tick(100);
  assert.equal(cache.peekReady("workspace", "invoices"), undefined);
  response.resolve("row");
  await pending;
  assert.equal(cache.peekReady("workspace", "invoices"), "row");
  mock.timers.tick(20);
  assert.equal(cache.peekReady("workspace", "invoices"), undefined);
});

test("explicit navigation joins an in-flight prefetch", async () => {
  const cache = new TablePrefetchCache<string>();
  const response = deferred<string>();
  let calls = 0;
  const load = () => { calls += 1; return response.promise; };
  const prefetched = cache.prefetch("workspace", "invoices", load);
  const opened = cache.getOrFetch("workspace", "invoices", load);
  response.resolve("row");
  assert.deepEqual(await Promise.all([prefetched, opened]), ["row", "row"]);
  assert.equal(calls, 1);
});

test("failed prefetches are forgotten and explicit navigation retries with its own error", async () => {
  const cache = new TablePrefetchCache<string>();
  const response = deferred<string>();
  const error = new Error("record unavailable");
  const prefetched = cache.prefetch("workspace", "invoices", () => response.promise);
  const opened = cache.getOrFetch("workspace", "invoices", async () => { throw error; });
  response.reject(new Error("prefetch failed"));
  assert.equal(await prefetched, undefined);
  await assert.rejects(opened, (reason) => reason === error);
  assert.equal(cache.peekReady("workspace", "invoices"), undefined);
  assert.equal(await cache.getOrFetch("workspace", "invoices", async () => "row"), "row");
});

test("scope changes drop cached entries and late arrivals stay forgotten", async () => {
  const cache = new TablePrefetchCache<string>();
  cache.set("first", "invoices", "first row");
  const response = deferred<string>();
  const pending = cache.prefetch("first", "orders", () => response.promise);
  assert.equal(cache.peekReady("second", "invoices"), undefined);
  cache.set("second", "orders", "second row");
  response.resolve("late row");
  await pending;
  assert.equal(cache.peekReady("second", "orders"), "second row");
  assert.equal(cache.peekReady("first", "invoices"), undefined);
});

test("reading a ready entry keeps it ahead of less recently used entries", () => {
  const cache = new TablePrefetchCache<string>({ capacity: 2 });
  cache.set("workspace", "invoices", "one");
  cache.set("workspace", "orders", "two");
  assert.equal(cache.peekReady("workspace", "invoices"), "one");
  cache.set("workspace", "items", "three");
  assert.equal(cache.peekReady("workspace", "orders"), undefined);
  assert.equal(cache.peekReady("workspace", "invoices"), "one");
  assert.equal(cache.peekReady("workspace", "items"), "three");
});

test("the background limit skips new prefetches but permits explicit navigation", async () => {
  const cache = new TablePrefetchCache<string>({ maxConcurrentPrefetches: 1 });
  const response = deferred<string>();
  const pending = cache.prefetch("workspace", "invoices", () => response.promise);
  let calls = 0;
  const load = async () => { calls += 1; return "row"; };
  assert.equal(await cache.prefetch("workspace", "orders", load), undefined);
  assert.equal(calls, 0);
  assert.equal(await cache.getOrFetch("workspace", "orders", load), "row");
  assert.equal(calls, 1);
  response.resolve("invoice");
  await pending;
  assert.equal(await cache.prefetch("workspace", "items", load), "row");
});

test("a forced fetch replaces pending work and invalidation prevents late repopulation", async () => {
  const cache = new TablePrefetchCache<string>();
  const response = deferred<string>();
  const pending = cache.prefetch("workspace", "invoices", () => response.promise);
  assert.equal(await cache.getOrFetch("workspace", "invoices", async () => "fresh", { force: true }), "fresh");
  cache.set("workspace", "orders", "order");
  cache.invalidate((key) => key === "invoices");
  response.resolve("old");
  await pending;
  assert.equal(cache.peekReady("workspace", "invoices"), undefined);
  assert.equal(cache.peekReady("workspace", "orders"), "order");
});

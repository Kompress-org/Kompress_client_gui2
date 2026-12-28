import assert from "node:assert/strict";
import test from "node:test";
import type { Workspace } from "./api.ts";
import { runManualSync } from "./manualSync.ts";

function setup(cursor: string, pending: number) {
  const shop: Workspace = {
    enabled: true, credential_configured: true, endpoint: "https://shop.test", instance_id: "one", revision: "4",
    cursor, pending, last_error: "", next_retry_at: "", currency: "EUR", resources: [], bindings: [], tables: [],
    conflicts: [], records: [], rejections: [],
  };
  const pages: number[] = [];
  const api = {
    eshopWorkspace: async () => ({ ...shop }),
    eshopSynchronize: async () => {
      pages.push(pages.length + 1);
      return { workspace: { ...shop, cursor: "1.2" }, received: 10, published: 0, has_more: pages.length < 2 };
    },
  };
  return { shop, pages, api, profile: "sales", current: () => true };
}

test("manual shop sync asks once for all pages only on first import or queued changes", async () => {
  for (const cursor of ["0.0", "7.4"]) {
    for (const pending of [0, 3]) {
      const request = setup(cursor, pending);
      const calls: [boolean, number][] = [];
      const result = await runManualSync({ ...request, confirm: async (first, count) => {
        calls.push([first, count]);
        return true;
      } });
      assert.deepEqual(calls, cursor === "0.0" || pending > 0 ? [[cursor === "0.0", pending]] : []);
      assert.equal(result?.received, 20);
      assert.deepEqual(request.pages, [1, 2]);
    }
  }
});

test("cancelling shop sync or changing the reviewed queue or connection sends nothing", async () => {
  const request = setup("1.2", 3);
  assert.equal(await runManualSync({ ...request, confirm: async () => false }), undefined);
  await assert.rejects(runManualSync({ ...request, confirm: async () => {
    request.shop.pending++;
    return true;
  } }), { i18n_key: "eshop-manual-changed" });
  await assert.rejects(runManualSync({ ...request, expected: { ...request.shop, instance_id: "other" },
    confirm: async () => assert.fail("stale connection") }), { i18n_key: "eshop-manual-changed" });
  let current = true;
  await runManualSync({ ...request, current: () => current, confirm: async () => { current = false; return true; } });
  assert.deepEqual(request.pages, []);
});

test("the shop page and Waiting toast cannot start overlapping manual runs", async () => {
  const request = setup("0.0", 5);
  const first = runManualSync({ ...request, expected: request.shop, confirm: async () => true });
  const second = runManualSync({ ...request, confirm: async () => assert.fail("duplicate approval") });
  assert.equal(await second, undefined);
  assert.equal((await first)?.received, 20);
  assert.deepEqual(request.pages, [1, 2]);
  const switched = setup("1.2", 0);
  let current = true;
  await runManualSync({ ...switched, confirm: async () => true, current: () => current, accept: () => { current = false; } });
  assert.deepEqual(switched.pages, [1]);
});

test("manual shop sync accepts a draining queue but rejects a new cursor or destination", async () => {
  for (const change of [{ pending: 1 }, { pending: 0 }, { cursor: "0.0" }, { endpoint: "https://other.test" }]) {
    const request = setup("7.4", 3);
    const run = runManualSync({ ...request, confirm: async () => { Object.assign(request.shop, change); return true; } });
    if ("pending" in change) {
      assert.equal((await run)?.received, 20);
    } else {
      await assert.rejects(run, { i18n_key: "eshop-manual-changed" });
      assert.deepEqual(request.pages, []);
    }
  }
});

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { Workspace } from "./api";

const { confirmShopAction } = loadSource("modules/eshop/confirmShopAction") as typeof import("./confirmShopAction");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
afterEach(() => registerInteractionDialogHandler(null));

const table = { id: "7", name: "Stock", columns: [] };
const binding = { id: "9", resource: "products", table_id: table.id, enabled: true, field_count: 1 };
const order = { resource: "orders", shop_key: "0008", shop_revision: "v3", label: "Ada", status: "new", shipment_state: "", table_id: "8", row_id: "90" };
const saved: Workspace = {
  enabled: true, endpoint: "https://shop.example", credential_configured: true, instance_id: "abc", cursor: "c", revision: "4",
  resources: [{ name: "products", keys: [], create: true, delete: false, fields: [
    { name: "sku", kind: 1, nullable: false, required_on_create: true, writable: true, reference: "" },
  ] }], bindings: [binding], tables: [table], conflicts: [], records: [order],
  pending: 173, last_error: "", next_retry_at: "", rejections: [], currency: "EUR",
};
const publish = { kind: "publish", binding, table } as const;

test("shop publishing names all eligible unsent rows and never uses the pending queue as their count", async () => {
  for (const answer of ["cancel", null, "confirm"]) {
    let reads = 0;
    registerInteractionDialogHandler(async dialog => {
      assert.match(String(dialog.description), /queues all eligible unsent records.*Stock.*products.*https:\/\/shop.example/);
      assert.doesNotMatch(String(dialog.description), /173/);
      return answer;
    });
    const accepted = await confirmShopAction(saved, publish, () => true, async () => { reads++; return saved; });
    assert.equal(accepted, answer === "confirm");
    assert.equal(reads, answer === "confirm" ? 1 : 0);
  }
});

test("all five shop commands identify the order and saved destination and reject stale targets", async () => {
  const labels = ["Mark paid", "Mark shipped", "Mark delivered", "Cancel order", "Send to carrier"];
  for (const operation of [1, 2, 3, 4, 5] as const) {
    const action = { kind: "order", order, operation } as const;
    registerInteractionDialogHandler(async dialog => {
      assert.deepEqual(dialog.buttons.map(b => b.label), [operation === 4 ? "Keep order" : "Cancel", labels[operation - 1]]);
      assert.match(String(dialog.description), /Ada · #0008/);
      assert.ok(String(dialog.description).includes(saved.endpoint));
      if (operation === 5) assert.match(String(dialog.description), /carrier/);
      return "confirm";
    });
    assert.equal(await confirmShopAction(saved, action, () => true, async () => saved), true);
    await assert.rejects(confirmShopAction(saved, action, () => true, async () =>
      ({ ...saved, records: [{ ...order, shop_revision: "v4" }] })), /changed/);
    registerInteractionDialogHandler(async () => null);
    assert.equal(await confirmShopAction(saved, action, () => true, async () => assert.fail()), false);
  }
  registerInteractionDialogHandler(async () => "confirm");
  for (const changes of [{ endpoint: "https://elsewhere.example" }, { instance_id: "xyz" }, { revision: "5" },
    { enabled: false }, { credential_configured: false }, { bindings: [] }, { tables: [] }, { resources: [] }]) {
    await assert.rejects(confirmShopAction(saved, publish, () => true, async () => ({ ...saved, ...changes })), /changed/);
  }
  let current = true;
  assert.equal(await confirmShopAction(saved, publish, () => current, async () => { current = false; return saved; }), false);
});

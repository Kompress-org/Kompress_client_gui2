import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { shopConnectionConfirmation } = loadSource("modules/eshop/connectionConfirmation") as typeof import("./connectionConfirmation");

test("shop token replacement prompts even on the same host and never echoes URL secrets", () => {
  const endpoint = "https://shop.invalid";
  const saved = { credential_configured: true, endpoint };
  assert.equal(shopConnectionConfirmation("Books", { endpoint: "", credential_configured: false }, endpoint, "EUR"), null);
  for (const address of [endpoint, "https://private-pass@shop.invalid/private-path?private-key#private-fragment", "private-invalid", "https:private-secret"]) {
    const review = shopConnectionConfirmation("Books", saved, address, "EUR");
    assert.ok(review);
    assert.match(String(review.title), /Books/);
    assert.match(String(review.description), /token.*EUR/);
    assert.doesNotMatch(JSON.stringify(review), /private-/);
  }
});

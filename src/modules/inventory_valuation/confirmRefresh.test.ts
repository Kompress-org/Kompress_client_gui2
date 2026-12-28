import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { confirmInventoryRefresh } = loadSource("modules/inventory_valuation/confirmRefresh") as typeof import("./confirmRefresh");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
afterEach(() => registerInteractionDialogHandler(null));

test("inventory refresh covers every pool and rejects dismissal or a changed profile", async () => {
  for (const answer of ["cancel", null, "confirm"]) {
    registerInteractionDialogHandler(async dialog => {
      assert.match(String(dialog.description), /Books.*create, replace or void.*recalculate.*all item pools.*17/);
      assert.deepEqual(dialog.buttons.map(button => button.label), ["Cancel", "Refresh inventory"]);
      return answer;
    });
    assert.equal(await confirmInventoryRefresh("Books", 17, () => true), answer === "confirm");
    assert.equal(await confirmInventoryRefresh("Books", 17, () => false), false);
  }
});

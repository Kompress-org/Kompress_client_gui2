import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";

const { requestGridDiscard } = loadSource("records/components/grid/discard") as typeof import("./discard");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../../shared/utils/confirmService");

afterEach(() => registerInteractionDialogHandler(null));

test("grid discard only clears the edits confirmed for the current table", async () => {
  let prompts = 0;
  let discarded = 0;
  const discard = () => { discarded++; };
  for (const answer of ["cancel", null, "confirm"]) {
    registerInteractionDialogHandler(async dialog => {
      prompts++;
      assert.match(String(dialog.description), /Year.*Orders.*2 modified/);
      assert.deepEqual(dialog.buttons.map(button => button.label), ["Cancel", "Discard"]);
      return answer;
    });
    await requestGridDiscard("Year", "Orders", 2, () => true, discard);
    assert.equal(discarded, answer === "confirm" ? 1 : 0);
  }
  await requestGridDiscard("Year", "Orders", 0, () => true, discard);
  assert.equal(prompts, 3);
  let current = true;
  registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
  await requestGridDiscard("Year", "Orders", 2, () => current, discard);
  assert.equal(discarded, 1);
});

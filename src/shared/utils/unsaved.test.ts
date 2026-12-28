import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../test/loadSource.ts";

const { confirmDiscardUnsavedChanges, confirmLeaveWorkspace, registerUnsavedDiscardHandler } =
  loadSource("shared/utils/unsaved") as typeof import("./unsaved");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("./confirmService");

test("page navigation discards only the named draft that was confirmed", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  const template = { dataset: { unsavedDescription: "Unsaved invoice template" } };
  let marker = template;
  let discards = 0;
  const unregister = registerUnsavedDiscardHandler(() => { discards++; });
  Object.defineProperty(globalThis, "document", {
    configurable: true, value: { querySelectorAll: () => [marker], querySelector: () => marker },
  });
  try {
    for (const answer of ["cancel", null, "stale", "confirm"]) {
      marker = template;
      registerInteractionDialogHandler(async dialog => {
        assert.equal(dialog.description, template.dataset.unsavedDescription);
        if (answer === "stale") marker = { dataset: { unsavedDescription: "Changed template" } };
        return answer === "stale" ? "confirm" : answer;
      });
      assert.equal(await confirmDiscardUnsavedChanges(), answer === "confirm");
      assert.equal(discards, answer === "confirm" ? 1 : 0);
    }
    assert.equal(await confirmLeaveWorkspace(), true);
    assert.equal(discards, 1);
  } finally {
    unregister();
    registerInteractionDialogHandler(null);
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

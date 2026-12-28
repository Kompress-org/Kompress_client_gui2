import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "../../shared/utils/confirmService.ts";
import { ScriptEnforcement } from "./scriptEnforcement.ts";
import { reviewScriptReplacement } from "./scriptReplacement.ts";

const script = { id: 8, script: "(+ 1 1)", description: "", displayEquation: "", enforcement: ScriptEnforcement.Strict };
const request = { title: "Replace", confirmLabel: "Replace" };
afterEach(() => registerInteractionDialogHandler(null));

test("an unchanged new script saves silently but a newly occupied target stops the save", async () => {
  registerInteractionDialogHandler(async () => assert.fail());
  assert.equal(await reviewScriptReplacement(undefined, async () => undefined, request, () => true), "save");
  assert.equal(await reviewScriptReplacement(undefined, async () => script, request, () => true), "stale");
});

test("replacing active logic needs approval for the still-current version", async () => {
  registerInteractionDialogHandler(async () => null);
  assert.equal(await reviewScriptReplacement(script, async () => assert.fail(), request, () => true), "cancel");
  registerInteractionDialogHandler(async () => "confirm");
  assert.equal(await reviewScriptReplacement(script, async () => ({ ...script, script: "0" }), request, () => true), "stale");
  assert.equal(await reviewScriptReplacement(script, async () => script, request, () => true), "save");
});

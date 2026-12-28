import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../shared/test/loadSource.ts";
import { registerInteractionDialogHandler } from "../shared/utils/confirmService.ts";
import { runGuardedAction } from "../shared/utils/guardedAction.ts";

const { authenticatorChange, roleAssignment, passwordReset } = loadSource("auth/accountConfirmations") as typeof import("./accountConfirmations");
afterEach(() => registerInteractionDialogHandler(null));

test("authenticator and code replacement reviews leave verification fields intact on cancellation", async () => {
  for (const action of ["disable", "replace"] as const) {
    const request = authenticatorChange("Alex", 4, action);
    const fields = { password: "private-password", code: "private-code" };
    registerInteractionDialogHandler(async dialog => {
      assert.match(String(dialog.description), /Alex.*4.*other sessions/);
      assert.doesNotMatch(JSON.stringify(dialog), /private-/);
      assert.equal(dialog.buttons[1].label, action === "disable" ? "Disable authenticator" : "Replace recovery codes");
      return action === "disable" ? "cancel" : null;
    });
    const ran = await runGuardedAction(() => true, request, () => {
      fields.password = "";
      fields.code = "";
    });
    assert.equal(ran, false);
    assert.deepEqual(fields, { password: "private-password", code: "private-code" });
  }
});

test("role and password reviews name the account and disclose session termination", () => {
  const role = roleAssignment("Alex", "Viewer", "Manager");
  assert.match(String(role.description), /Alex.*Viewer.*Manager.*sessions will end/);
  const reset = passwordReset("Chris");
  assert.match(String(reset.description), /Chris.*sessions will end.*old password/);
  assert.notEqual(role.confirmLabel, reset.confirmLabel);
});

test("the first role assignment names the user and role and preserves the draft on dismissal", async () => {
  const request = roleAssignment("Alex", undefined, "Manager");
  const drafts = { Alex: "Manager", Chris: "Viewer" };
  registerInteractionDialogHandler(async dialog => {
    assert.match(String(dialog.description), /Alex.*no role.*Manager.*sessions will end/);
    return null;
  });
  assert.equal(await runGuardedAction(() => true, request, () => { drafts.Alex = ""; }), false);
  assert.deepEqual(drafts, { Alex: "Manager", Chris: "Viewer" });
});

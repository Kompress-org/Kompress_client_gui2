import assert from "node:assert/strict";
import test from "node:test";
import { checkActions, RowFreezeState, Severity } from "./validation.ts";
import { OfficialLayer } from "./local_validation/report.ts";

const draft = {
  freeze_state: RowFreezeState.Open, can_send: false, already_sent: false, requires_provider_validation: true,
};
const issue = {
  severity: Severity.Error, layer: OfficialLayer.Peppol, rule_id: "PEPPOL-EN16931-R003",
  location: "/Invoice", message: "Missing reference",
};

test("a failed local check leaves the draft editable without a provider prompt", () => {
  const invalid = { ...draft, official_validation: { version: "3.0.22", issues: [issue] }, issues: [] };
  const unavailable = { ...draft, official_validation: null, issues: [{ severity: Severity.Error, message: "No report" }] };
  for (const result of [invalid, unavailable, { ...draft, can_send: true }]) {
    assert.deepEqual(checkActions(result, true), { canSend: false, showProviderCheck: false, editableDraft: true });
  }
});

test("only a server-approved locked or sealed document can be sent", () => {
  const blocked = { canSend: false, showProviderCheck: false, editableDraft: false };
  assert.deepEqual(checkActions(null, true), blocked);
  for (const freeze_state of [RowFreezeState.Frozen, RowFreezeState.Sealed]) {
    const checked = { ...draft, freeze_state, can_send: true, official_validation: {
      version: "3.0.22", issues: [{ ...issue, severity: Severity.Warning }],
    } };
    assert.deepEqual(checkActions(checked, true), { canSend: true, showProviderCheck: true, editableDraft: false });
    assert.deepEqual(checkActions({ ...checked, can_send: false }, true), blocked);
    assert.deepEqual(checkActions({ ...checked, already_sent: true }, true), blocked);
    assert.deepEqual(checkActions(checked, false), blocked);
  }
});

test("a generic document follows the server decision even with an advisory finding", () => {
  const checked = { ...draft, freeze_state: RowFreezeState.Frozen, can_send: true,
    requires_provider_validation: false, official_validation: { version: "3.0.22", issues: [issue] } };
  assert.deepEqual(checkActions(checked, true), { canSend: true, showProviderCheck: false, editableDraft: false });
});

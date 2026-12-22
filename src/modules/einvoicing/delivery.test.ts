import assert from "node:assert/strict";
import test from "node:test";
import { DeliveryResolution, DeliveryStatus, resolutions, statusLabel } from "./delivery.ts";

test("an accepted upload can only be recorded as finally failed", () => {
  for (const status of Object.values(DeliveryStatus)) {
    assert.ok(statusLabel(status));
    const choices = resolutions({ status, reconciliation: null });
    assert.ok(choices.includes(DeliveryResolution.NotAccepted));
    assert.equal(choices.includes(DeliveryResolution.Accepted), status !== DeliveryStatus.Accepted);
  }
});

test("a contradicted final failure can only be taken back", () => {
  const reconciliation = {
    previous_status: DeliveryStatus.Accepted, evidence: "ticket", decided_at: "", decided_by: "", contradicted: true,
  };
  assert.deepEqual(resolutions({ status: DeliveryStatus.Rejected, reconciliation }), [DeliveryResolution.Accepted]);
});

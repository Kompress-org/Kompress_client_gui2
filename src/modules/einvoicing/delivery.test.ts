import assert from "node:assert/strict";
import test from "node:test";
import { archivePending, DeliveryResolution, DeliveryStatus, resolutions, statusLabel } from "./delivery.ts";

test("archive recovery is independent of provider acceptance", () => {
  const accepted = { status: DeliveryStatus.Accepted, archive_requested: true, archive_id: null };
  assert.equal(archivePending(accepted), true);
  assert.equal(archivePending({ ...accepted, archive_requested: false }), false);
  assert.equal(archivePending({ ...accepted, archive_id: "9223372036854775807" }), false);
  for (const status of [DeliveryStatus.Pending, DeliveryStatus.Rejected, DeliveryStatus.Unconfirmed, DeliveryStatus.Failed]) {
    assert.equal(archivePending({ ...accepted, status }), false);
  }
});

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

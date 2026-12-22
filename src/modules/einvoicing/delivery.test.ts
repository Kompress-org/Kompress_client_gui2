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
    assert.ok(resolutions(status).includes(DeliveryResolution.NotAccepted));
    assert.equal(resolutions(status).includes(DeliveryResolution.Accepted), status !== DeliveryStatus.Accepted);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { archivePending, DeliveryResolution, DeliveryStatus, mayReconcile, needsRefresh, resolutionChoices, statusLabel } from "./delivery.ts";

test("only accepted deliveries without an archive entry need recovery", () => {
  const accepted = { status: DeliveryStatus.Accepted, archive_id: null };
  assert.equal(archivePending(accepted), true);
  assert.equal(needsRefresh(accepted), true);
  assert.equal(needsRefresh({ ...accepted, archive_id: "1" }), false);
  assert.equal(archivePending({ ...accepted, archive_id: "9223372036854775807" }), false);
  for (const status of [DeliveryStatus.Submitted, DeliveryStatus.Tested, DeliveryStatus.Pending, DeliveryStatus.Rejected, DeliveryStatus.Unconfirmed, DeliveryStatus.Failed]) {
    assert.equal(archivePending({ ...accepted, status }), false);
    assert.equal(needsRefresh({ ...accepted, status }), status === DeliveryStatus.Pending || status === DeliveryStatus.Submitted);
  }
});

test("reconciliation requires an unresolved, server-authorized attempt", () => {
  for (const status of Object.values(DeliveryStatus)) {
    const row = { status, can_reconcile: true, retried: false, reconciliation: null };
    assert.ok(statusLabel(status));
    assert.equal(mayReconcile(row), status === DeliveryStatus.Submitted || status === DeliveryStatus.Pending || status === DeliveryStatus.Unconfirmed || status === DeliveryStatus.Failed);
    assert.equal(mayReconcile({ ...row, can_reconcile: false }), false);
    assert.equal(mayReconcile({ ...row, retried: true }), false);
    assert.equal(mayReconcile({ ...row, reconciliation: {
      previous_status: status, evidence: "Case 45", decided_by: "editor", decided_at: "2026-12-20T14:05:00Z",
    } }), status === DeliveryStatus.Submitted);
    assert.deepEqual(resolutionChoices(status), status === DeliveryStatus.Submitted
      ? [DeliveryResolution.Accepted] : [DeliveryResolution.Accepted, DeliveryResolution.NotAccepted]);
  }
});

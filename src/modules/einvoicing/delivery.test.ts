import assert from "node:assert/strict";
import test from "node:test";
import { archivePending, DeliveryStatus, mayReconcile, statusLabel } from "./delivery.ts";

test("archive recovery is independent of provider acceptance", () => {
  const accepted = { status: DeliveryStatus.Accepted, archive_requested: true, archive_id: null };
  assert.equal(archivePending(accepted), true);
  assert.equal(archivePending({ ...accepted, archive_requested: false }), false);
  assert.equal(archivePending({ ...accepted, archive_id: "9223372036854775807" }), false);
  for (const status of [DeliveryStatus.Pending, DeliveryStatus.Rejected, DeliveryStatus.Unconfirmed, DeliveryStatus.Failed]) {
    assert.equal(archivePending({ ...accepted, status }), false);
  }
});

test("reconciliation requires an unresolved, server-authorized attempt", () => {
  for (const status of Object.values(DeliveryStatus)) {
    const row = { status, can_reconcile: true, retried: false, reconciliation: null };
    assert.ok(statusLabel(status));
    assert.equal(mayReconcile(row), status !== DeliveryStatus.Accepted && status !== DeliveryStatus.Rejected);
    assert.equal(mayReconcile({ ...row, can_reconcile: false }), false);
    assert.equal(mayReconcile({ ...row, retried: true }), false);
    assert.equal(mayReconcile({ ...row, reconciliation: {
      previous_status: status, evidence: "Case 45", decided_by: "editor", decided_at: "2026-12-20T14:05:00Z",
    } }), false);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { archivePending, DeliveryStatus, mayReconcile, statusLabel } from "./delivery.ts";

test("only accepted deliveries without an archive entry need recovery", () => {
  const accepted = { status: DeliveryStatus.Accepted, archive_id: null };
  assert.equal(archivePending(accepted), true);
  assert.equal(archivePending({ ...accepted, archive_id: "9223372036854775807" }), false);
  for (const status of [DeliveryStatus.Submitted, DeliveryStatus.Tested, DeliveryStatus.Pending, DeliveryStatus.Rejected, DeliveryStatus.Unconfirmed, DeliveryStatus.Failed]) {
    assert.equal(archivePending({ ...accepted, status }), false);
  }
});

test("reconciliation requires an unresolved, server-authorized attempt", () => {
  for (const status of Object.values(DeliveryStatus)) {
    const row = { status, can_reconcile: true, retried: false, reconciliation: null };
    assert.ok(statusLabel(status));
    assert.equal(mayReconcile(row), status === DeliveryStatus.Pending || status === DeliveryStatus.Unconfirmed || status === DeliveryStatus.Failed);
    assert.equal(mayReconcile({ ...row, can_reconcile: false }), false);
    assert.equal(mayReconcile({ ...row, retried: true }), false);
    assert.equal(mayReconcile({ ...row, reconciliation: {
      previous_status: status, evidence: "Case 45", decided_by: "editor", decided_at: "2026-12-20T14:05:00Z",
    } }), false);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { approveInvoiceCheck, RowFreezeState } from "./validation.ts";

const open = { state: "open", retired: null, revision: "18" } as const;
const following = { freeze_state: RowFreezeState.Open, can_send: true, already_sent: false };

test("invoice checks ask only for a possible new lock", async () => {
  const unexpected = async () => assert.fail("unexpected confirmation");
  for (const state of ["locked", "sealed"] as const) {
    assert.equal(await approveInvoiceCheck(true, null, async () => ({ ...open, state }), unexpected, () => true), true);
  }
  assert.equal(await approveInvoiceCheck(false, null, unexpected, unexpected, () => true), true);
  assert.equal(await approveInvoiceCheck(true, following, async () => open, unexpected, () => true), true);
  for (const row of [open, undefined, { ...open, state: "unknown" as const }]) {
    const invalid = { ...following, can_send: false };
    assert.equal(await approveInvoiceCheck(true, invalid, async () => row, async () => false, () => true), false);
    assert.equal(await approveInvoiceCheck(true, null, async () => row, async () => true, () => true), true);
  }
});

test("an invoice approval expires when the target or record revision changes", async () => {
  let current = true;
  assert.equal(await approveInvoiceCheck(true, null, async () => open, async () => {
    current = false;
    return true;
  }, () => current), false);
  let revision = 1;
  await assert.rejects(approveInvoiceCheck(true, null, async () => ({ ...open, revision: String(revision++) }),
    async () => true, () => true), { i18n_key: "row-status-stale" });
});

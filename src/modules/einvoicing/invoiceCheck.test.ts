import assert from "node:assert/strict";
import test from "node:test";
import { invoiceCheckTitle, runInvoiceCheck, RowFreezeState } from "./validation.ts";

const open = { state: "open", retired: null, revision: "18" } as const;
const following = { freeze_state: RowFreezeState.Open, can_send: true, already_sent: false };
const invoice = { record_id: "42", number: "INV-2026-27", customer: "Northwind" };
const unexpected = async () => assert.fail("unexpected action");
const request = {
  source: {}, invoice, status: async () => open, current: () => true,
  confirm: unexpected, check: async (id: number) => { assert.equal(id, 42); return following; },
};

test("invoice checks ask only for a possible new lock", async () => {
  for (const state of ["locked", "sealed"] as const) {
    assert.ok(await runInvoiceCheck({ ...request, status: async () => ({ ...open, state }) }));
  }
  for (const row of [open, undefined, { ...open, state: "unknown" as const }]) {
    const setup = { ...request, status: async () => row };
    assert.equal(await runInvoiceCheck({ ...setup, confirm: async () => false, check: unexpected }), undefined);
    assert.ok(await runInvoiceCheck({ ...setup, confirm: async () => true }));
  }
});

test("an invoice approval expires when the target or record revision changes", async () => {
  let current = true;
  assert.equal(await runInvoiceCheck({ ...request, current: () => current, check: unexpected,
    confirm: async () => { current = false; return true; } }), undefined);
  let revision = 1;
  await assert.rejects(runInvoiceCheck({ ...request, status: async () => ({ ...open, revision: String(revision++) }),
    confirm: async () => true, check: unexpected }), { i18n_key: "row-status-stale" });
});

test("only an open following invoice with the same source and fresh revision skips another warning", async () => {
  const previous = await runInvoiceCheck({ ...request, confirm: async () => true });
  assert.ok(await runInvoiceCheck({ ...request, previous }));
  for (const change of [{ source: {} }, { status: async () => ({ ...open, revision: "19" }) },
    { status: async () => undefined }, { status: async () => ({ ...open, revision: "0" }) }]) {
    assert.equal(await runInvoiceCheck({ ...request, previous, ...change, confirm: async () => false }), undefined);
  }
});

test("invoice review names the prepared number and customer and refuses unsafe internal IDs", async () => {
  const title = invoiceCheckTitle(invoice, (_, args) => "Check " + args?.number);
  assert.equal(title, "Check INV-2026-27 · Northwind");
  assert.equal(invoiceCheckTitle({ ...invoice, number: "" }, key => key), "einvoicing-check · Northwind");
  await assert.rejects(runInvoiceCheck({ ...request, invoice: { ...invoice, record_id: "9007199254740993" }, status: unexpected }),
    { i18n_key: "einvoicing-check-invalid-id" });
});

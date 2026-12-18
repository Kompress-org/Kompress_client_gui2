import assert from "node:assert/strict";
import test from "node:test";
import { canConfirmCorrection, togglePosting, type Posting } from "./ledgerCorrections.ts";

function posting(table_name: string, link_column = "Karta"): Posting {
  return { source: { table_name, link_column, id: "9223372036854775807", expected_revision: "19" }, movements: [] };
}

test("a receipt never selects sales implicitly and the same row ID may exist in both tables", () => {
  const receipt = posting("Prijem");
  const sale = posting("Vydaj");
  const first = togglePosting([], receipt, true);
  assert.deepEqual(first, [receipt]);
  assert.deepEqual(togglePosting(first, posting("Prijem", "Other"), true), first);
  const both = togglePosting(first, sale, true);
  assert.deepEqual(both, [receipt, sale]);
  assert.deepEqual(togglePosting(both, sale, false), first);
});

test("a confirmed review requires a token and honors each column's negative balance rule", () => {
  const entry = { id: "1", column: "stock", before: { Integer: "70" }, after: { Integer: "-30" }, blocked: true };
  const preview = { preview_token: "review", balances: [entry], rows: [] };
  assert.equal(canConfirmCorrection(preview), false);
  const allowed = { ...preview, balances: [{ ...entry, blocked: false }] };
  assert.equal(canConfirmCorrection(allowed), true);
  assert.equal(canConfirmCorrection({ ...allowed, preview_token: "" }), false);
  assert.equal(canConfirmCorrection({ ...allowed, balances: [] }), false);
});

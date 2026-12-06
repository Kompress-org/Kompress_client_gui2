import assert from "node:assert/strict";
import test from "node:test";
import { pricingSourceCarry, parseCreatedPricingTables, parsePricingCatalog, parsePricingHistory, parsePricingPreview, parsePricingSetup, PricingFieldRole, PricingOutcome } from "./pricing.ts";

const amount = { amount: "123456789012345678.123456789", currency: "KWD" };
const table = { id: "9223372036854775807", profile_name: "sales", table_name: "prices" };
const rule = { customer_specific: true, minimum_quantity: "1.25", list_name: "Agreements", list_revision: "9007199254740993",
  original_price: amount, entry: null, list: null };
const suggested = { binding_id: "9223372036854775807", outcome: PricingOutcome.Suggested, suggested_price: amount,
  fingerprint: "a".repeat(64), missing_column_ids: [], rule, conversion: null };

test("pricing previews preserve exact amounts and distinguish no price from explicit zero", () => {
  const [preview] = parsePricingPreview({ prices: [suggested] });
  assert.equal(preview.binding_id, "9223372036854775807");
  assert.equal(preview.suggested_price?.amount, amount.amount);
  assert.equal(preview.rule?.list_revision, "9007199254740993");
  const [zero] = parsePricingPreview({ prices: [{ ...suggested, suggested_price: { amount: "0", currency: "EUR" } }] });
  assert.equal(zero.outcome, PricingOutcome.Suggested);
  assert.equal(zero.suggested_price?.amount, "0");
  const [missing] = parsePricingPreview({ prices: [{ ...suggested, outcome: PricingOutcome.NoMatch, suggested_price: null, rule: null }] });
  assert.equal(missing.suggested_price, null);
  const [incomplete] = parsePricingPreview({ prices: [{ ...suggested, outcome: PricingOutcome.Incomplete,
    suggested_price: null, rule: null, fingerprint: "", missing_column_ids: ["9007199254740993"] }] });
  assert.deepEqual(incomplete.missing_column_ids, ["9007199254740993"]);
});

test("unknown, unsafe and contradictory pricing responses fail instead of becoming manual fallback", () => {
  for (const change of [
    { outcome: 0 }, { outcome: 99 }, { binding_id: 9007199254740992 }, { binding_id: "9223372036854775808" },
    { suggested_price: { ...amount, amount: 12.1 } }, { fingerprint: "stale" }, { suggested_price: null },
    { outcome: PricingOutcome.NoMatch }, { missing_column_ids: ["1"] },
  ]) assert.throws(() => parsePricingPreview({ prices: [{ ...suggested, ...change }] }));
  assert.throws(() => parsePricingPreview({ prices: [suggested, suggested] }));
});

test("setup identifies fields by server metadata and permits permission-filtered source references", () => {
  const fields = [PricingFieldRole.Item, PricingFieldRole.Quantity, PricingFieldRole.Date, PricingFieldRole.Price].map((role) => ({
    role, column_id: String(role), column_name: `renamed_${role}`, via_column_id: null, via_column_name: null,
  }));
  const binding = { id: "15", revision: "18", name: "Sale", fields, currency: "EUR", manual_price: 1,
    missing_price: 1, require_manual_reason: false, rounding: 0 };
  const setup = { enabled: true, configuration_tables: [table], sources: [{ id: "1", name: "Restricted prices",
    entries: null, assignments: null, list_column_name: "list" }], bindings: [binding] };
  assert.equal(parsePricingSetup(setup).bindings[0].fields[3].column_name, "renamed_5");
  for (const change of [{ rounding: -1 }, { manual_price: 0 }, { missing_price: 3 }, { fields: fields.slice(1) },
    { fields: [...fields, fields[0]] }]) assert.throws(() => parsePricingSetup({ ...setup, bindings: [{ ...binding, ...change }] }));
  assert.throws(() => parsePricingSetup({ ...setup, enabled: false }));
  assert.deepEqual(parsePricingSetup({ enabled: false, configuration_tables: [], sources: [], bindings: [] }).bindings, []);
});

test("history keeps saved evidence and table-creation suggestions preserve current column aliases", () => {
  const history = parsePricingHistory({ has_more: false, decisions: [{ id: "9", binding_id: "1", price_column_id: "2", sale_revision: "3",
    origin: 2, accepted_price: amount, suggested_price: null, reason: "Agreed", pricing_date: "2026-09-27", quantity: "2.5",
    rule: null, conversion: null, created_at: "2026-09-27T12:00:00Z", selected_by: "actor", previous_decision_id: null }] });
  assert.equal(history.decisions[0].accepted_price.amount, amount.amount);
  assert.equal(history.decisions[0].rule, null);
  const created = parseCreatedPricingTables({ tables: [table], source_values: { "renamed column": "9223372036854775807" } });
  assert.equal(created.source_values["renamed column"], table.id);
});

test("metadata selectors keep large column identities exact and reject unsafe numeric IDs", () => {
  const catalog = { tables: [{ ...table, global: false, columns: [{ id: "9007199254740993", name: "Price after rename", logical_type: "money", currency: "EUR" }] }] };
  assert.equal(parsePricingCatalog(catalog)[0].columns[0].id, "9007199254740993");
  const invalid = structuredClone(catalog) as any;
  invalid.tables[0].columns[0].id = 9007199254740993;
  assert.throws(() => parsePricingCatalog(invalid));
  invalid.tables[0].columns[0].id = "0";
  assert.throws(() => parsePricingCatalog(invalid));
});

test("pricing source prefill copies server aliases and exact IDs into a new record", () => {
  const values = { "Entry table": "9223372036854775807", "Renamed price column": "9007199254740993" };
  assert.deepEqual(pricingSourceCarry(values), { sources: values, filter: null, mappings: {
    "Entry table": { rule: "copy", source: "Entry table" },
    "Renamed price column": { rule: "copy", source: "Renamed price column" },
  } });
  assert.deepEqual(pricingSourceCarry({}), { sources: {}, mappings: {}, filter: null });
});

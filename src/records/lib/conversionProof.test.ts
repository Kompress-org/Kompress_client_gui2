import assert from "node:assert/strict";
import test from "node:test";
import { CompanionRole } from "../../modules/exchange_rates/rateFields.ts";
import { conversionGroupForField, conversionSourceTarget, normalizeConversionEvidence } from "./linkedRowInfo.ts";
import type { FieldDefinition } from "./state.ts";

test("a shared control can show the populated member’s proof without redirecting the other amounts", () => {
  const conversion = { column: "", rate_column: "Sale", ledger_postings: [] };
  const fields: FieldDefinition[] = [
    { dataKey: "Net", conversion },
    { dataKey: "Tax", conversion },
    { dataKey: "Mode", generatedFrom: "Sale", generatedRole: CompanionRole.RateMode },
    { dataKey: "Net proof", generatedFrom: "Net", generatedRole: CompanionRole.Conversion },
    { dataKey: "Tax proof", generatedFrom: "Tax", generatedRole: CompanionRole.Conversion },
    { dataKey: "Sale", exchangeRate: { date_column: "Day", target_currency: "EUR", source_currency: "USD", source_currency_column: "", owner_rate_column: "" } },
    { dataKey: "Tax in EUR", generatedFrom: "Tax", generatedRole: CompanionRole.Converted },
  ].map((field) => ({ ...field, dataType: "text", originalDisplayName: field.dataKey, displayName: field.dataKey, isLink: false, isComputed: false }));
  const values = ["", "8.00", "automatic", "", "9223372036854775807", "75", "6.56"];
  assert.deepEqual(conversionGroupForField(fields, 2, values), { amountKey: "Tax", proofKey: "Tax proof", convertedKey: "Tax in EUR" });
  assert.equal(conversionGroupForField(fields, 0, values)?.proofKey, "Net proof");
  assert.equal(conversionGroupForField(fields, 6, values)?.proofKey, "Tax proof");
  const hiddenResult = fields.slice(0, -1);
  hiddenResult[1] = { ...hiddenResult[1], conversion: { ...conversion, column: "Local tax" } };
  assert.deepEqual(conversionGroupForField(hiddenResult, 2, values), { amountKey: "Tax", proofKey: "Tax proof", convertedKey: "Local tax" });
});

test("proof navigation retains exact custom version and never substitutes an edit revision", () => {
  const raw = { evidence_id: "9223372036854775807", custom_rate_record_id: "4", custom_rate_row_revision: "21" };
  assert.equal(conversionSourceTarget("Books", normalizeConversionEvidence(raw)), null);
  const custom = normalizeConversionEvidence({ ...raw, custom_rate_version: "9007199254740993" });
  assert.equal(custom?.evidenceId, "9223372036854775807");
  assert.deepEqual(conversionSourceTarget("Books", custom), { profile: "Books", table: "custom_rates", id: "4", version: "9007199254740993" });
  const official = normalizeConversionEvidence({ evidence_id: "9", official_observation_id: "9007199254740995" });
  assert.deepEqual(conversionSourceTarget("Books", official), { profile: "global", table: "official_rates", id: "9007199254740995" });
  assert.equal(normalizeConversionEvidence({ evidence_id: 2 ** 53 }), null);
});

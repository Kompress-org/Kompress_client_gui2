import test from "node:test";
import assert from "node:assert/strict";
import { CompanionRole, conversionDependents } from "../../modules/exchange_rates/rateFields.ts";
import { readFieldStates, stateLabel, visibleIssue, ValueState } from "./calculationStates.ts";
import { initializeValueOverrides, markManualValue, overrideWriteData, scriptPreviewInput } from "./computedScripts.ts";
import type { FormStateShape } from "./state.ts";
import type { FormTableScript } from "./scripts.ts";

const waiting = {
  state: ValueState.Waiting, source_table: "Payments", source_column: "Rate", source_id: "9223372036854775807",
  reason: "No quote available",
};

test("a waiting or invalid balance cannot become a number during a local preview", () => {
  for (const state of [ValueState.Waiting, ValueState.Invalid]) {
    const form = {
      fields: [{ dataKey: "Paid", overridableScript: true }], values: ["0.00"], id: "5", tableName: "Invoices",
    } as FormStateShape;
    const scripts = [{ clientEvaluable: true, targetColumn: "Paid", enforcement: 0 }] as FormTableScript[];
    initializeValueOverrides(form, scripts, { row: { field_states: { Paid: { ...waiting, state } } } });
    assert.equal(form.values[0], "");
    assert.equal(scriptPreviewInput(form, scripts, "test"), null);
    assert.deepEqual(overrideWriteData({}, form), {});
    form.values[0] = "12.34";
    markManualValue(form, 0);
    assert.deepEqual(overrideWriteData({}, form), { Paid: { mode: "manual", value: "12.34" } });
    assert.equal(visibleIssue(form.fieldStates, "Paid", true), undefined);
  }
});

test("read field issues by exact affected record identity including same-revision live totals", () => {
  const record = { table_name: "Invoices", id: "5", row_revision: "3" as const, field_states: { Paid: waiting }, changes: [], waiting_amounts: 0 };
  const response = { affected_records: [record] };
  assert.deepEqual(readFieldStates(response, "Lines", "5"), {});
  const states = readFieldStates(response, "Invoices", "5");
  assert.equal(visibleIssue(states, "Paid", false), waiting);
  assert.match(stateLabel(waiting, key => key), /No quote available · Payments #9223372036854775807 Rate/);
  assert.equal(visibleIssue({ Paid: { ...waiting, state: ValueState.Empty } }, "Paid", false), undefined);
});

test("a rate edit clears shared results and keeps the local script from computing commission on a missing conversion", () => {
  const fields = [
    { dataKey: "Invoice date" },
    { dataKey: "Rate date", generatedRole: CompanionRole.RateDate, generatedFrom: "Invoice rate" },
    ...["Net", "Tax"].flatMap(key => [
      { dataKey: key, conversionInputs: ["Invoice date"], conversion: { column: key + " EUR", rate_column: "Invoice rate", ledger_postings: [] } },
      { dataKey: key + " EUR", generatedRole: CompanionRole.Converted, generatedFrom: key },
    ]),
  ];
  assert.deepEqual(conversionDependents(fields, "Net").map(item => item.index), [3]);
  assert.deepEqual(conversionDependents(fields, "Invoice date").map(item => item.index), [3, 5]);
  assert.deepEqual(conversionDependents(fields, "Rate date").map(item => item.index), [3, 5]);
  const form = { fields, values: ["", "", "110", "", "22", ""], tableName: "Invoices" } as FormStateShape;
  const scripts = [{ clientEvaluable: true, targetColumn: "Commission",
    dependencies: [{ targetTable: "Invoices", linkColumn: "", kind: { kind: "columnAccess", column: "Net EUR" } }],
  }] as FormTableScript[];
  assert.equal(scriptPreviewInput(form, scripts, "test"), null);
});

test("desktop previews and overrides respect the exact first eligible record", () => {
  const scripts = [{ clientEvaluable: true, targetColumn: "Total", enforcement: 1,
    appliesAfterId: "9007199254740992", dependencies: [],
  }] as FormTableScript[];
  const row = { fields: [{ dataKey: "Total", overridableScript: true }], values: [""],
    id: "9007199254740992", tableName: "Invoices",
  } as FormStateShape;
  initializeValueOverrides(row, scripts, {});
  assert.deepEqual(Object.keys(row.valueOverrides!), []);
  assert.equal(scriptPreviewInput(row, scripts, "test"), null);
  for (const id of ["9007199254740993", ""]) {
    const current = { ...row, id };
    assert.deepEqual(scriptPreviewInput(current, scripts, "test")?.targets, ["Total"]);
  }
});

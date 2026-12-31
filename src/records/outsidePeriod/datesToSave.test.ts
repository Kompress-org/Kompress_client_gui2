import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { recordSaveInputs, type ValueOverrideEntry } from "../lib/computedScripts.ts";
import type { FieldDefinition, FormStateShape } from "../lib/state.ts";

const { dateColumns, datesToSave, dayOf, holdsDate, recordWrites } = loadSource("records/outsidePeriod/datesToSave") as typeof import("./datesToSave.ts");

const field = (dataKey: string, dataType: string, more: Partial<FieldDefinition> = {}): FieldDefinition => ({
  originalDisplayName: dataKey, displayName: `The ${dataKey}`, dataKey, dataType, isLink: false, isComputed: false, ...more,
});

/** What a save asks about, worked out the way the form and the grid do it. */
function asked(fields: FieldDefinition[], values: string[], { id = "", baseline = fields.map(() => ""), duplicateSource, valueOverrides = {} }: {
  id?: string; baseline?: string[]; duplicateSource?: FormStateShape["duplicateSource"]; valueOverrides?: Record<string, ValueOverrideEntry>;
} = {}) {
  const form = { id, duplicateSource, fields, values, valueOverrides };
  const writes = recordWrites(recordSaveInputs(form, baseline, () => false), form);
  return datesToSave(writes, dateColumns(fields), name => id ? baseline[fields.findIndex(item => item.dataKey === name)] : undefined)
    .map(({ name, value }) => [name, value]);
}

test("a date, or a date and time, is on the day it is written with", () => {
  assert.equal(dayOf("2027-01-03"), "2027-01-03");
  assert.equal(dayOf("2027-01-03T23:59:59.123"), "2027-01-03");
  assert.equal(dayOf("2027-01-03 08:00"), "2027-01-03");
  for (const value of ["", "2027-02-30", "03-01-2027", "2027-01-035", "10:30:00", "2027-01"]) assert.equal(dayOf(value), null);
});

test("every column type with a calendar date is checked and no other", () => {
  for (const type of ["date", "instant", "instant(3)", "raw_datetime", "raw_datetime(6)", "TIMESTAMPTZ"]) assert.equal(holdsDate(type), true, type);
  for (const type of ["time", "time(3)", "duration", "period", "text", "bigint", ""]) assert.equal(holdsDate(type), false, type);
});

test("a new record asks about dates filled in for the user and about dates with a time", () => {
  const fields = [field("Issued", "date"), field("Seen", "instant(3)"), field("Due", "date"), field("Note", "text")];
  const values = ["2027-01-03", "2027-01-04T08:00:00", "", "2027-01-05"];
  assert.deepEqual(asked(fields, values), [["Issued", "2027-01-03"], ["Seen", "2027-01-04"]]);
  // A prefilled value equals the form's baseline, and is still about to be written.
  assert.deepEqual(asked(fields, values, { baseline: values }), [["Issued", "2027-01-03"], ["Seen", "2027-01-04"]]);
  assert.equal(datesToSave({ Issued: "2027-01-03" }, dateColumns(fields))[0].label, "The Issued");
});

test("a saved record asks only about a day that changed", () => {
  const fields = [field("Issued", "date"), field("Seen", "raw_datetime")];
  const baseline = ["2027-01-03", "2027-01-04T08:00:00"];
  assert.deepEqual(asked(fields, baseline, { id: "7", baseline }), []);
  assert.deepEqual(asked(fields, ["2027-01-03", "2027-01-04T09:30:00"], { id: "7", baseline }), []);
  assert.deepEqual(asked(fields, ["2027-01-06", "2027-01-05T08:00:00"], { id: "7", baseline }), [["Issued", "2027-01-06"], ["Seen", "2027-01-05"]]);
  assert.deepEqual(asked(fields, ["", ""], { id: "7", baseline }), []);
});

test("a calculated date asks only when a person set it by hand", () => {
  const fields = [field("Due", "date", { overridableScript: true }), field("Total", "date", { isComputed: true })];
  const values = ["2027-01-03", "2027-01-04"];
  assert.deepEqual(asked(fields, values, { valueOverrides: { Due: { intent: "automatic", baseline: "automatic" } } }), []);
  assert.deepEqual(asked(fields, values, { valueOverrides: { Due: { intent: "manual", baseline: "automatic" } } }), [["Due", "2027-01-03"]]);
  assert.deepEqual(asked(fields, values, { id: "7", baseline: values, valueOverrides: { Due: { intent: "omitted", baseline: "manual" } } }), []);
});

test("a duplicate asks about every date it takes over, also one set by hand", () => {
  const fields = [field("Issued", "date"), field("Due", "date", { overridableScript: true })];
  const values = ["2027-01-03", "2027-01-04"];
  const copy = { baseline: values, duplicateSource: { id: "7", revision: "1" as const } };
  assert.deepEqual(asked(fields, values, { ...copy, valueOverrides: { Due: { intent: "omitted", baseline: "manual" } } }),
    [["Issued", "2027-01-03"], ["Due", "2027-01-04"]]);
  assert.deepEqual(asked(fields, values, { ...copy, valueOverrides: { Due: { intent: "omitted", baseline: "automatic" } } }), [["Issued", "2027-01-03"]]);
});

test("the posting date is left to the check that refuses it", () => {
  assert.deepEqual(dateColumns([field("Posted", "date", { generatedFrom: "accounting" }), field("Issued", "date")]).map(({ name }) => name), ["Issued"]);
});

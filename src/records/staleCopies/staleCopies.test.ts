import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { FieldDefinition, FormStateShape } from "../lib/state.ts";

const { createEmptyFormState } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { currentCopies, staleCopies } = loadSource("records/staleCopies/staleCopies") as typeof import("./staleCopies.ts");

const field = (dataKey: string, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  dataKey, displayName: dataKey, originalDisplayName: dataKey, dataType: "text", isLink: false, isComputed: false, ...extra,
});
const copy = (dataKey: string, sourceColumn: string, overridable = true, dataType = "NUMERIC") =>
  field(dataKey, { dataType, linkedValue: { linkColumn: "Karta", sourceColumn, mode: 1, overridable } });

/** An issue of product 1111 that copied revision 1, while the product has revision 2 by now. */
function issue(): FormStateShape {
  const form = createEmptyFormState("sklad", "Vydaj", [
    field("Karta", { isLink: true, linkMode: 1, linkTargetTable: "Skladova_karta" }),
    copy("Cena", "PC"), copy("Nakupna", "NC", false), copy("Sarza", "Sarza", true, "text"),
  ]);
  form.id = "5";
  form.values = ["1111", "12.00", "8.00", "B1"];
  form.baselineValues = [...form.values];
  form.valueOverrides = Object.fromEntries(["Cena", "Sarza"].map((column) => [column, { intent: "omitted", baseline: "automatic" }]));
  const accepted = { source_revision: "1", data: { PC: "12.00", NC: "8.00", Sarza: "B1" }, row_display_values: ["A"] };
  form.resolvedLinks = { Karta: {
    id: "1111", status: 1, effective: accepted, accepted,
    available_update: { source_revision: "2", data: { PC: "15.00", NC: "9.00", Sarza: "B1", Cena: "99" }, row_display_values: ["A"], changed_fields: ["Cena", "NC", "PC"] },
  } };
  return form;
}

test("only an overridable copy that differs from its source is stale", () => {
  const form = issue();
  // The equal batch and the strict cost are left out. A source column that happens to be called Cena is not the source of Cena.
  assert.deepEqual([...staleCopies(form)], [["Cena", { saved: "12.00", latest: "15.00" }]]);
  assert.deepEqual([...currentCopies(form)], ["Sarza"]);
});

test("an amount equal to its source in other digits is not stale", () => {
  const form = issue();
  form.resolvedLinks!.Karta.available_update!.data.PC = "12";
  assert.equal(staleCopies(form).size, 0);
  assert.deepEqual([...currentCopies(form)], ["Cena", "Sarza"]);
});

test("a value kept as manual is no longer stale while the other fields of its source stay so", () => {
  const form = issue();
  form.valueOverrides!.Cena = { intent: "omitted", baseline: "manual", expected: "15.00", savedExpected: "15.00", actual: "12.00" };
  assert.equal(staleCopies(form).size, 0);
  assert.deepEqual([...currentCopies(form)], ["Cena", "Sarza"]);
  // A newer price later finds a manual value, which the review of copied values and the reset handle.
  form.resolvedLinks!.Karta.available_update!.data.PC = "18.00";
  assert.equal(staleCopies(form).size, 0);
  assert.deepEqual([...currentCopies(form)], ["Sarza"]);
});

test("a refreshed value is no longer stale", () => {
  const form = issue();
  form.values[1] = form.baselineValues[1] = "15.00";
  assert.equal(staleCopies(form).size, 0);
});

test("a new record, another product, a missing source and a company offer nothing", () => {
  const cases: Array<(form: FormStateShape) => void> = [
    (form) => { form.id = ""; },
    (form) => { form.values[0] = "1112"; },
    (form) => { form.resolvedLinks!.Karta.available_update = null; },
    (form) => { form.resolvedLinks!.Karta.status = "RESTRICTED"; },
    (form) => { form.resolvedLinks = {}; },
    (form) => { form.fields[0].linkTargetTable = "company_directory"; },
  ];
  for (const change of cases) {
    const form = issue();
    change(form);
    assert.equal(staleCopies(form).size, 0);
  }
});

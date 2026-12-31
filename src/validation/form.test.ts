import assert from "node:assert/strict";
import test from "node:test";
import type { FieldValidation } from "../records/lib/validation.ts";
import { loadSource } from "../shared/test/loadSource.ts";

const { formValidation, keepEdits, storedForm } = loadSource("validation/form") as typeof import("./form.ts");

const guide = "H87 je kus.\nKGM je kilogram.";
const codes = { values: ["H87", "KGM"], allow_empty: true, case_insensitive: false };

/** A stored rule as the server answers with it. */
function rule(changes: Partial<FieldValidation> = {}): FieldValidation {
  return {
    data_key: "Unit", limits: null, pattern: null, allowed_values: null, external_validation_enabled: false,
    mask: null, required: false, required_by: [], locked: false, ...changes,
  };
}

const codeList = rule({ allowed_values: codes, pattern: { rules: [], description: guide } });

/** What is sent after the form of `stored` got `edits`. JSON leaves out what is not set, as the request does. */
function sent(stored: FieldValidation | undefined, edits: Partial<ReturnType<typeof storedForm>> = {}): FieldValidation {
  return JSON.parse(JSON.stringify(formValidation("Unit", { ...storedForm(stored), ...edits }, stored)));
}

test("a code list opens with its guide, its line breaks and no pattern rules", () => {
  const form = storedForm(codeList);
  assert.equal(form.patternDescription, guide);
  assert.equal(form.patternRules, "");
  assert.equal(form.allowedValues, "H87, KGM");
  assert.equal(form.allowEmpty, true);
});

test("saving an opened code list keeps its guide and its values", () => {
  const saved = sent(codeList);
  assert.deepEqual(saved.pattern, { rules: [], description: guide });
  assert.deepEqual(saved.allowed_values, codes);
  // Another change to the column does not touch them.
  const required = sent(codeList, { required: true, minimum: "3" });
  assert.deepEqual(required.pattern, saved.pattern);
  assert.deepEqual(required.allowed_values, saved.allowed_values);
});

test("a guide is written and changed without pattern rules", () => {
  assert.deepEqual(sent(rule({ allowed_values: codes }), { patternDescription: ` ${guide}\n` }).pattern, { rules: [], description: guide });
  assert.deepEqual(sent(codeList, { patternDescription: "H87 je kus." }).pattern, { rules: [], description: "H87 je kus." });
  assert.deepEqual(sent(undefined, { patternDescription: guide }).pattern, { rules: [], description: guide });
});

test("a cleared guide leaves no pattern and an unchanged code list", () => {
  for (const patternDescription of ["", " \n "]) {
    const saved = sent(codeList, { patternDescription });
    assert.ok(!("pattern" in saved));
    assert.deepEqual(saved.allowed_values, codes);
  }
});

test("a cleared guide keeps the pattern rules beside it", () => {
  const rules = [{ position: { kind: 3, single: 0, start: 0, end: 0, positions: [] }, constraint: { kind: 2, exact: null, one_of: [], regex: null } }];
  assert.deepEqual(sent(rule({ pattern: { rules, description: "Digits" } }), { patternDescription: "" }).pattern, { rules });
});

test("a new guide keeps what the inputs cannot show exactly", () => {
  const rules = [{ position: { kind: 1, single: 2, start: 0, end: 0, positions: [] }, constraint: { kind: 5, exact: null, one_of: [",", " "], regex: null } }];
  const mask = { pattern: "##-##", input_char: "#", template_char: "_", storage_mode: 1 };
  const allowed_values = { values: ["1,5", "2"], allow_empty: false, case_insensitive: true };
  const saved = sent(rule({ pattern: { rules }, mask, allowed_values }), { patternDescription: guide });
  assert.deepEqual(saved.pattern, { rules, description: guide });
  assert.deepEqual(saved.mask, mask);
  assert.deepEqual(saved.allowed_values, allowed_values);
});

test("typed pattern rules are sent in full and are shown as they were typed", () => {
  const patternRules = "0-3 | alphabetic\n4,5 | one-of=-,+\n6+ | regex=[0-9]\n9 | exact=X";
  const pattern = sent(undefined, { patternRules }).pattern!;
  const place = { single: 0, start: 0, end: 0, positions: [] };
  assert.deepEqual(pattern.rules, [
    { position: { ...place, kind: 2, end: 3 }, constraint: { kind: 1, one_of: [] } },
    { position: { ...place, kind: 4, positions: [4, 5] }, constraint: { kind: 5, one_of: ["-", "+"] } },
    { position: { ...place, kind: 3, start: 6 }, constraint: { kind: 6, one_of: [], regex: "[0-9]" } },
    { position: { ...place, kind: 1, single: 9 }, constraint: { kind: 4, one_of: [], exact: "X" } },
  ]);
  assert.equal(storedForm(rule({ pattern })).patternRules, patternRules);
});

test("choosing a column shows its rule without losing what was typed", () => {
  const blank = storedForm(undefined);
  assert.deepEqual(keepEdits(blank, blank, storedForm(codeList)), storedForm(codeList));
  assert.deepEqual(keepEdits({ ...blank, maximum: "3" }, blank, storedForm(codeList)), { ...storedForm(codeList), maximum: "3" });
  // The guide of one column is not carried to the next.
  assert.deepEqual(keepEdits(storedForm(codeList), storedForm(codeList), blank), blank);
});

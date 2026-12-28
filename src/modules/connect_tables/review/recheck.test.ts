import assert from "node:assert/strict";
import test from "node:test";
import type { RecordWarning } from "../../../shared/record-warnings/RecordWarnings";
import { hasNew, unchecked } from "./recheck.ts";

const iban: RecordWarning = { kind: { ProviderWarning: { code: 1, severity: 1, unknown_code: "", message: "…5671" } } };
const supplier: RecordWarning = { kind: { ProviderWarning: { code: 2, severity: 1, unknown_code: "", message: "New" } } };
const silent: RecordWarning = { kind: { UncheckedWarnings: {} } };

test("only a warning nobody saw yet holds Allow", () => {
  assert.ok(!hasNew([], []));
  assert.ok(hasNew([], [iban]));
  assert.ok(hasNew([supplier], [supplier, iban]));
  assert.ok(!hasNew([supplier, iban], [iban, supplier]));
  assert.ok(!hasNew([iban], []));
});

test("a postman that did not answer is shown once and then holds nobody up", () => {
  assert.ok(hasNew([iban], [iban, silent]));
  assert.ok(unchecked([iban, silent]) && !unchecked([iban]));
});

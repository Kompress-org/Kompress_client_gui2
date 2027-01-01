import assert from "node:assert/strict";
import test from "node:test";
import { Severity } from "../validation.ts";
import { OfficialLayer, validReport } from "./report.ts";

test("local XML reports require a rules version and complete findings", () => {
  const problem = { layer: OfficialLayer.Peppol, severity: Severity.Error, rule_id: "SK-R-004",
    location: "/Invoice/AccountingSupplierParty", message: "Missing postal code" };
  const report = { version: "3.1.0", problems: [problem] };
  assert.ok(validReport({ version: "3.0.22", problems: [] }));
  assert.ok(validReport(report));
  assert.ok(validReport({ ...report, problems: [{ ...problem, severity: Severity.Warning }] }));
  assert.ok(!validReport(null));
  assert.ok(!validReport({ ...report, version: "" }));
  assert.ok(!validReport({ ...report, problems: [{ ...problem, rule_id: "" }] }));
});

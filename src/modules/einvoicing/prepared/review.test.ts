import assert from "node:assert/strict";
import test from "node:test";
import type { Connection } from "../../connect_tables/api";
import type { PreparedInvoice } from "../api";
import { Way } from "../printed/model.ts";
import { followsToInvoices, invoiceReviewRoute, invoiceTemplateRoute, matchingInvoices, reviewReturnRoute, reviewTarget, reviewTemplate } from "./review.ts";

const source = { profile: "global", table: "outgoing", record: "9007199254740993" };
const template = { profile_name: "year", template_name: "Invoice & VAT", template_version_id: "71", may_use: true };
const invoice: PreparedInvoice = {
  source_profile: "year", record_id: source.record, number: "1001", customer: "Central", total: null, issue_date: "",
  recipient_participant_id: "", unreadable: false, suggestion: 4, templates: [template],
};
const parse = (path: string) => new URL(path, "https://example.test");

test("a follow connection offers the year and never infers an invoice from the order number", () => {
  const follow = {
    profile: "year", source: { name: "Zakazka", global: false }, follow: true,
    groups: [{ targets: [{ table: { name: "outgoing", global: true } }] }],
  } as Connection;
  assert.ok(followsToInvoices([follow], "year", "Zakazka", "outgoing"));
  assert.equal(followsToInvoices([follow], "other", "Zakazka", "outgoing"), false);
  assert.equal(followsToInvoices([{ ...follow, follow: false }], "year", "Zakazka", "outgoing"), false);
  assert.equal(followsToInvoices([follow], "year", "items", "outgoing"), false);
  assert.equal(followsToInvoices([follow], "year", "Zakazka", "incoming"), false);
  const route = parse(invoiceReviewRoute("year"));
  assert.deepEqual(Object.fromEntries(route.searchParams), { review: "1", year: "year" });
  const rows = [invoice, { ...invoice, record_id: "1001", source_profile: "other" }, { ...invoice, record_id: "42" }];
  assert.deepEqual(matchingInvoices(rows, "year", " 1001 ").map(item => item.record_id), [source.record, "42"]);
  assert.deepEqual(matchingInvoices(rows, "year", "CENTRAL"), [invoice, rows[2]]);
});

test("only the exact shared invoice table can open a review and IDs keep their precision", () => {
  const params = parse(invoiceReviewRoute("", source)).searchParams;
  assert.equal(reviewTarget(params, source.profile, source.table), source.record);
  assert.equal(reviewTarget(params, "year", source.table), undefined);
  assert.equal(reviewTarget(params, source.profile, "other"), undefined);
  assert.equal(reviewTarget(params, source.profile), undefined);
  for (const id of ["1.0", "0", "9223372036854775808", "42&issue=1"]) {
    params.set("reviewInvoice", id);
    assert.equal(reviewTarget(params, source.profile, source.table), undefined);
  }
});

test("returning from template editing reselects an available version in the same year without carrying a check", () => {
  const editor = parse(invoiceTemplateRoute(source, template, Way.OnlyPdf));
  const params = editor.searchParams;
  assert.equal(editor.pathname, "/documents");
  assert.equal(params.get("editTemplate"), template.template_name);
  params.delete("editTemplate");
  params.set("return", "https://example.invalid");
  params.set("issue", "1");
  params.set("xml_sha256", "stale");
  assert.equal(reviewReturnRoute(params, "other", source.profile), undefined);
  assert.equal(reviewReturnRoute(params, "year", "other"), undefined);
  const destination = parse(reviewReturnRoute(params, "year", source.profile)!);
  assert.equal(destination.pathname, "/einvoicing");
  assert.deepEqual(Object.fromEntries(destination.searchParams), {
    review: "1", invoiceProfile: source.profile, invoiceTable: source.table, reviewInvoice: source.record,
    reviewTemplate: template.template_name, templateProfile: "year", reviewWay: String(Way.OnlyPdf),
  });
  const updated = { ...template, template_version_id: "73" };
  const select = (...templates: typeof template[]) => reviewTemplate(destination.searchParams, { ...invoice, templates });
  assert.equal(select(updated), updated);
  assert.equal(select({ ...updated, may_use: false }), undefined);
  assert.equal(select({ ...updated, profile_name: "other" }), undefined);
  assert.equal(select(template, updated), undefined);
  assert.equal(select(), undefined);
});

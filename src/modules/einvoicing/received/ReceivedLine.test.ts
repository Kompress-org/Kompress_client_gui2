import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import type { SourceReview } from "../../connect_tables/review/useSourceReviews";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { ReceivedLine } = loadSource("modules/einvoicing/received/ReceivedLine") as typeof import("./ReceivedLine");
const { ReviewButtons } = loadSource("modules/connect_tables/review/ReviewButtons") as typeof import("../../connect_tables/review/ReviewButtons");
const { sourceState } = loadSource("modules/connect_tables/review/sourceState") as typeof import("../../connect_tables/review/sourceState");
const { ProviderCapability } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");

function receipt(): ReceivedDocument {
  return {
    supplier_name: "Northwind", total: { amount: "12.50", currency: "EUR" }, received_at: "2026-12-24T11:00:00Z",
    document_id: "INV-4", channel: "Previous postman", id: "98765", provider_document_id: "privateId",
    sender_participant_id: "senderId", receiver_participant_id: "receiverId", document_type_id: "urn:spec", process_id: "urn:process",
    provider_approval: 1, settled: true, archive_id: "98766", record_id: "98767", import_error: "",
    unfilled_links: [{ table: "places", row_id: "98768", link_column: "place", reason: 1 }],
    answer_summary: { environment: 2, latest: null, answer_by: "2026-12-29" },
    warnings: [
      { kind: { SimilarDocument: { number: "REF-4", table_name: "headers", record_id: "98769", total: null, received_at: null } } },
      { kind: { ProviderWarning: { code: 2, unknown_code: "", message: "New" } } },
      { kind: { ProviderWarning: { code: 1, unknown_code: "", message: "Verify" } } },
    ],
  };
}

function render(item: ReceivedDocument, available: boolean, reviews: SourceReview[] = []) {
  const review = item.record_id && reviews.length > 0 && createElement(ReviewButtons, {
    reviews, source: item.record_id, onOpen() {},
  });
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(ReceivedLine, {
    item, profile: "global", channel: { capabilities: available ? [ProviderCapability.InvoiceAnswers] : [] },
    review, showPostman: true, mayAnswer: false, update() {},
  }, "Open PDF")));
}

test("one receipt shows the supplier and warnings and keeps references under details", () => {
  const item = receipt();
  const html = render(item, true);
  for (const text of ["Northwind", "12.50 EUR", "INV-4", formatLocalDateTime(item.received_at, "date"),
    "Answer by " + formatTemporal("2026-12-29"), "IBAN changed", "REF-4", "First invoice", "Invoice details and actions"]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(html.indexOf("IBAN changed") < html.indexOf("REF-4"));
  assert.doesNotMatch(html, /No match|Pending at provider|Previous postman|9876|privateId|senderId|receiverId|urn:|Open PDF/);
  assert.doesNotMatch(render(item, false), /Answer to the supplier|Answer by|Answers|Accept|Dispute|Reject/);
});

test("waiting, partial and finished reviews stay visible with invoice details closed", () => {
  const item = receipt();
  const id = Number(item.record_id);
  const connection = {
    profile: "2026", name: "Purchases", revision: 1, source: { id: 2, name: "received_invoices", global: true },
    conditions: [], groups: [], year_dates: [],
  };
  const bill = { table: { id: 3, name: "Bill", global: false }, row: 25, display: "BILL-4" };
  function row(linked: number, answers = true) {
    const state = sourceState({
      id, display: item.document_id, rows: 4, linked, left_out: 0, taken_by: "", records: linked ? [bill] : [],
    });
    const html = render(item, answers, [{ connection, states: new Map([[String(id), state]]) }]);
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /Open PDF|privateId/);
    const review = html.indexOf("In your tables");
    assert.ok(review > html.indexOf(formatLocalDateTime(item.received_at, "date")));
    if (answers) {
      const supplier = html.indexOf("Answer to the supplier");
      assert.ok(review < supplier && supplier < html.indexOf("Answer by"));
      assert.ok(html.indexOf("Answer by") < html.indexOf("IBAN changed"));
    }
    return html;
  }

  assert.match(row(0), />Review<\/button>/);
  const partial = row(2);
  assert.match(partial, /Partially taken, 2 of 4/);
  assert.match(partial, />Finish<\/button>/);
  const done = row(4);
  assert.match(done, /lucide-check/);
  assert.match(done, /aria-label="Bill BILL-4 · Already taken · Purchases"/);
  assert.match(done, />Bill BILL-4<\/bdi>/);
  assert.doesNotMatch(done, />Review<|>Finish<|Partially taken/);
  assert.match(row(0, false), />Review<\/button>/);
});

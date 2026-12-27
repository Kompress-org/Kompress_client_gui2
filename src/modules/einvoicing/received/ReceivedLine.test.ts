import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { ReceivedLine } = loadSource("modules/einvoicing/received/ReceivedLine") as typeof import("./ReceivedLine");
const { ProviderCapability } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");

test("one receipt shows the supplier and warnings and keeps references under details", () => {
  const item: ReceivedDocument = {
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
  const render = (available: boolean) => renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(ReceivedLine, {
    item, profile: "global", channel: { capabilities: available ? [ProviderCapability.InvoiceAnswers] : [] },
    mayAnswer: false, update() {},
  }, "Open PDF")));
  const html = render(true);
  for (const text of ["Northwind", "12.50 EUR", "INV-4", "Previous postman", formatLocalDateTime(item.received_at, "date"),
    "Answer by " + formatTemporal("2026-12-29"), "IBAN changed", "REF-4", "First invoice", "Invoice details and actions"]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(html.indexOf("IBAN changed") < html.indexOf("REF-4"));
  assert.doesNotMatch(html, /No match|Pending at provider|9876|privateId|senderId|receiverId|urn:|Open PDF/);
  assert.doesNotMatch(render(false), /Answer by|Answers|Accept|Dispute|Reject/);
});

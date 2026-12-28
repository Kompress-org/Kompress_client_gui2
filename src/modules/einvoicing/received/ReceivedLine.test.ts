import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import type { SourceReview } from "../../connect_tables/review/useSourceReviews";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { ReceivedLine, ReceivedDetails } = loadSource("modules/einvoicing/received/ReceivedLine") as typeof import("./ReceivedLine");
const { ReviewButtons } = loadSource("modules/connect_tables/review/ReviewButtons") as typeof import("../../connect_tables/review/ReviewButtons");
const { sourceState } = loadSource("modules/connect_tables/review/sourceState") as typeof import("../../connect_tables/review/sourceState");
const { ProviderCapability, emptyChannel } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");

function receipt(): ReceivedDocument {
  return {
    supplier_name: "Northwind", total: { amount: "12.50", currency: "EUR" }, received_at: "2026-12-24T11:00:00Z",
    document_id: "INV-4", channel: "Previous postman", id: "98765", provider_document_id: "privateId",
    sender_participant_id: "senderId", receiver_participant_id: "receiverId", document_type_id: "urn:spec", process_id: "urn:process",
    provider_approval: 1, settled: true, archive_id: "98766", record_id: "98767", import_error: "", not_fetched: false,
    unfilled_links: [{ table: "places", row_id: "98768", link_column: "place", reason: 1 }],
    answer_summary: { environment: 2, latest: null, answer_by: "2026-12-29" },
    warnings: [
      { kind: { SimilarDocument: { number: "REF-4", table_name: "headers", record_id: "98769", total: null, received_at: null } } },
      { kind: { ProviderWarning: { code: 2, severity: 1, unknown_code: "", message: "New" } } },
      { kind: { ProviderWarning: { code: 1, severity: 1, unknown_code: "", message: "Verify" } } },
    ],
  };
}

function render(item: ReceivedDocument, available: boolean, reviews: SourceReview[] = [], retry?: ReactNode) {
  const review = item.record_id && reviews.length > 0 && createElement(ReviewButtons, {
    reviews, source: item.record_id, onOpen() {},
  });
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(ReceivedLine, {
    item, profile: "global", channel: { ...emptyChannel("global"), capabilities: available ? [ProviderCapability.InvoiceAnswers, ProviderCapability.Pdf] : [] },
    review, retry, mayAnswer: false, update() {},
  })));
}

test("one receipt shows the supplier and warnings and keeps references under details", () => {
  const item = receipt();
  const html = render(item, true);
  for (const text of ["Northwind", "12.50 EUR", "INV-4", formatLocalDateTime(item.received_at, "date"),
    "Open PDF", "Previous postman", "Answer by ", formatTemporal("2026-12-29"), "IBAN changed", "REF-4", "First invoice", "Invoice details and actions"]) {
    assert.ok(html.includes(text), text);
  }
  assert.match(html, /Answer by <time class="whitespace-nowrap"/);
  assert.ok(html.indexOf("IBAN changed") < html.indexOf("REF-4"));
  assert.doesNotMatch(html, /No match|Pending at provider|9876|privateId|senderId|receiverId|urn:/);
  assert.doesNotMatch(render(item, false), /Answer to the supplier|Answer by|Answers|Accept|Dispute|Reject/);
});

test("received rows keep the amount together and put warnings below the actions", () => {
  const item = receipt();
  item.total = { amount: "12345.67", currency: "EUR" };
  const html = render(item, true);
  assert.match(html, /grid-cols-2[^"]*@4xl:grid-cols-subgrid/);
  assert.match(html, /<span class="[^"]*whitespace-nowrap[^"]*">12345\.67 EUR<\/span>/);
  assert.match(html, /<time [^>]*whitespace-nowrap/);
  const actions = html.indexOf("Invoice details and actions");
  assert.ok(actions > html.indexOf("Open PDF"));
  const below = html.slice(actions);
  assert.match(below, /<\/button><\/div><div class="col-span-full [^"]*">.*IBAN changed/s);
  assert.doesNotMatch(render({ ...item, warnings: [] }, true), /IBAN changed|First invoice/);
});

test("received details expose download history and keep proof and identifiers under Advanced", () => {
  const item = receipt();
  item.unfilled_links = [{ table: "received_invoices", row_id: "60", link_column: "Seller", reason: 1 }];
  const channel = { ...emptyChannel("global"), name: item.channel, disabled: true, capabilities: [
    ProviderCapability.Evidence, ProviderCapability.ReceivedEnvelope, ProviderCapability.DownloadHistory,
  ] };
  const html = renderToStaticMarkup(createElement(ReceivedDetails, { item, profile: "global", channel }));
  assert.doesNotMatch(html, /No match|received_invoices|Seller/);
  assert.match(html, /aria-expanded="false"/);
  const advanced = html.indexOf("Advanced");
  assert.ok(html.includes("Read and download status") && html.indexOf("Read and download status") < advanced);
  for (const text of ["Original XML", "Transfer evidence", "Original envelope (SBDH)", "urn:spec", "urn:process"]) {
    assert.ok(html.indexOf(text) > advanced, text);
  }
  const other = renderToStaticMarkup(createElement(ReceivedDetails, { item, profile: "global" }));
  assert.doesNotMatch(other, /Read and download status|Transfer evidence|Original envelope/);
});

test("a document that could not be fetched has its own line with the reason and Try again", () => {
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  const reason = translate("server-receipt-size");
  const html = render({ ...receipt(), not_fetched: true, supplier_name: "", document_id: "", total: null, answer_summary: null,
    archive_id: null, record_id: null, import_error: reason, unfilled_links: [], warnings: [], provider_document_id: "812" },
    true, [], translate("postman-fetch-again"));
  for (const text of ["senderId", translate("postman-provider-id", { id: "812" }), reason, translate("postman-fetch-again")]) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /Open PDF|Answer to the supplier/);
});

test("a problem of the postman says since when, why and what to do", () => {
  const { ProblemNotice } = loadSource("modules/einvoicing/postman/ProblemNotice") as typeof import("../postman/ProblemNotice");
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  const [since, until] = ["2026-12-28T08:00:00Z", "2026-12-28T09:30:00Z"];
  const problem = { kind: 4, since, until, message: translate("server-postman-why-limit")
    + "\n" + translate("server-postman-wait-until", { until }) } as const;
  const notice = (props = {}) => renderToStaticMarkup(createElement(ProblemNotice, { problem, openPostman() {}, ...props }));
  const stopped = notice({ stopped: "postman-receiving-stopped" });
  assert.ok(stopped.includes(translate("postman-receiving-stopped", { date: formatLocalDateTime(since, "minute") })));
  assert.ok(stopped.includes(translate("server-postman-wait-until", { until: formatLocalDateTime(until, "minute") })));
  assert.ok(!stopped.includes(until) && !stopped.includes(translate("postman-go-live")));
  assert.ok(notice({ problem: { ...problem, kind: 6 } }).includes(translate("postman-go-live")));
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
    assert.doesNotMatch(html, /privateId/);
    assert.match(html, /Previous postman/);
    assert.equal(html.includes("Open PDF"), answers);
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

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import type { Taken } from "./state";
import { providerWarning, receipt, similarWarning } from "./testDocument.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { ReceivedLine, ReceivedDetails } = loadSource("modules/einvoicing/received/ReceivedLine") as typeof import("./ReceivedLine");
const { InboxView } = loadSource("modules/einvoicing/api") as typeof import("../api");
const { sourceState } = loadSource("modules/connect_tables/review/sourceState") as typeof import("../../connect_tables/review/sourceState");
const { ProviderCapability, emptyChannel } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");

const { InvoiceAnswers, Pdf, Evidence, ReceivedEnvelope } = ProviderCapability;
const channel = { ...emptyChannel("global"), name: "Previous postman", capabilities: [InvoiceAnswers, Pdf] };
const actions = { open() {}, saveXml() {}, decide() {}, importAgain() {} };
const button = (label: string) => new RegExp(`<button[^>]*>(?:<svg.*?</svg>)?${label}</button>`);
const bill = { table: { id: 3, name: "Bill", global: false }, row: 25, display: "BILL-4" };
function taken(linked: number, takenBy = ""): Taken {
  return {
    connection: { profile: "2026", name: "Purchases", revision: 1, source: { id: 2, name: "received_invoices", global: true }, conditions: [], groups: [], year_dates: [] },
    state: sourceState({ id: 98767, display: "", rows: 4, linked, left_out: 0, taken_by: takenBy, records: linked ? [bill] : [] }),
  };
}
function render(item: ReceivedDocument, props: Partial<Parameters<typeof ReceivedLine>[0]> = {}) {
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(ReceivedLine, {
    item, profile: "global", channel, reviewing: false, view: InboxView.All, today: "2026-12-28", selected: false, select() {},
    mayAnswer: true, busy: false, actions, ...props,
  })));
}

test("a row tells the supplier, the number, the dates, the amount and one state and keeps references under details", () => {
  const item = receipt({ warnings: [providerWarning(2), similarWarning, providerWarning(1, "Verify")], kind: 2 });
  const html = render(item);
  for (const text of ["Northwind", "INV-4", "Credit note", formatLocalDateTime(item.received_at, "date"), `Due ${formatTemporal(item.due_date)}`, "12.50 EUR",
    ">To approve</span>", "changed IBAN", "possible duplicate", "new supplier", "Show the PDF", "Save the original XML", "Invoice details and actions"]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(html.indexOf("changed IBAN") < html.indexOf("possible duplicate"));
  assert.match(html, /aria-expanded="false"[^>]*aria-label="Invoice details and actions"/);
  assert.doesNotMatch(html, /9876|privateId|senderId|receiverId|urn:|SK31|Verify|Previous postman/);
  assert.match(html, /<span class="[^"]*whitespace-nowrap[^"]*">12\.50 EUR<\/span>/);
});

test("an overdue invoice says so and a paid state is never claimed", () => {
  const item = receipt({ due_date: "2026-12-27" });
  assert.ok(render(item).includes(`Overdue ${formatTemporal(item.due_date)}`));
  assert.ok(render(item, { today: "2026-12-27" }).includes(`Due ${formatTemporal(item.due_date)}`));
  assert.doesNotMatch(render(receipt({ due_date: "" })), /Due |Overdue/);
  // The payment of an imported one is followed elsewhere, and until that is known nothing is claimed.
  for (const calm of [render(item, { taken: taken(4) }), render(item, { taken: taken(0, "2025") }), render(item, { reviewing: true })]) {
    assert.ok(calm.includes(`Due ${formatTemporal(item.due_date)}`) && !calm.includes("Overdue"));
  }
  assert.ok(render(item, { taken: taken(2) }).includes("Overdue"));
});

test("the main button imports, finishes or leads to the bill", () => {
  const approved = receipt({ provider_approval: 2 });
  assert.match(render(approved, { taken: taken(0) }), button("Import"));
  const partial = render(approved, { taken: taken(2) });
  assert.match(partial, button("Finish import"));
  assert.ok(partial.includes("Partly imported, 2 of 4"));
  const done = render(approved, { taken: taken(4) });
  assert.ok(done.includes(">Bill BILL-4</bdi>") && done.includes(">Imported</span>"));
  assert.doesNotMatch(done, button("Import"));
  const elsewhere = render(approved, { taken: taken(0, "2025") });
  assert.equal(elsewhere.split("Imported in 2025").length, 2, "told once");
  assert.match(elsewhere, button("Show the import"));
  assert.doesNotMatch(elsewhere, button("Import"));
  // Connect tables is off, or it has no connection. The import page explains it.
  const alone = render(approved);
  assert.match(alone, button("Import"));
  assert.ok(alone.includes(">Approved</span>"));
  // An imported invoice may still wait for approval. The bill is reached all the same.
  const waiting = render(receipt(), { taken: taken(4) });
  assert.ok(waiting.includes(">To approve</span>") && waiting.includes(">Bill BILL-4</bdi>"));
});

test("a document of another year says which one and is imported there", () => {
  const next = { ...taken(0), state: { kind: "waiting" as const, year: "2027" } };
  const html = render(receipt({ provider_approval: 2 }), { taken: next });
  assert.ok(html.includes("To import into 2027"));
  assert.match(html, button("Import"));
  // Another state comes first, but the year is not kept back.
  const waiting = render(receipt(), { taken: next });
  assert.ok(waiting.includes("To approve") && waiting.includes("belongs to 2027"));
  assert.doesNotMatch(html, /belongs to/);
});

test("nothing is claimed about the import while it is still being read", () => {
  const html = render(receipt({ provider_approval: 2 }), { reviewing: true });
  assert.doesNotMatch(html, button("Import"));
  assert.doesNotMatch(html, />Approved<|>Received</);
  assert.ok(render(receipt(), { reviewing: true }).includes(">To approve</span>"));
});

test("approve and reject are offered only for a document waiting for it and only to who may decide", () => {
  const html = render(receipt());
  assert.match(html, button("Approve"));
  assert.match(html, button("Reject"));
  for (const other of [render(receipt(), { mayAnswer: false }), render(receipt(), { channel: { ...channel, capabilities: [Pdf] } }),
    render(receipt({ provider_approval: 2 })), render(receipt({ provider_approval: 3 })), render(receipt({ provider_approval: 0, answer_summary: null }))]) {
    assert.doesNotMatch(other, button("Approve"));
    assert.doesNotMatch(other, button("Reject"));
  }
  // Where the person came to approve, that is the main button. Elsewhere it is the import.
  const variant = (view: Parameters<typeof ReceivedLine>[0]["view"], label: string) =>
    new RegExp(`data-variant="(\\w+)"[^>]*>${label}</button>`).exec(render(receipt(), { view }))![1];
  assert.deepEqual([variant(InboxView.ToApprove, "Approve"), variant(InboxView.ToApprove, "Import")], ["default", "outline"]);
  assert.deepEqual([variant(InboxView.All, "Approve"), variant(InboxView.All, "Import")], ["outline", "default"]);
});

test("a problem shows its reason and the way out of it", () => {
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  const reason = translate("server-receipt-size");
  const missing = render(receipt({ not_fetched: true, supplier_name: "", document_id: "", total: null, answer_summary: null, archive_id: null,
    record_id: null, import_error: reason, provider_document_id: "812", kind: 0, due_date: "", ibans: [], copies: [] }));
  for (const text of [translate("postman-no-supplier"), "Peppol ID senderId", reason, ">Problem</span>"]) assert.ok(missing.includes(text), text);
  assert.match(missing, button(translate("postman-fetch-again")));
  assert.doesNotMatch(missing, /Show the PDF|Save the original XML|>Import<|>Approve</);
  const refused = receipt({ record_id: null, import_error: "No table", provider_approval: 2 });
  assert.match(render(refused), button(translate("inbox-import-again")));
  assert.match(render({ ...refused, settled: false }), button(translate("postman-finish")));
  assert.doesNotMatch(render(refused, { mayAnswer: false }), button(translate("inbox-import-again")));
});

test("without a PDF the readable invoice is offered in its place", () => {
  const html = render(receipt({ copies: [{ kind: 1, state: 3 }] }));
  assert.ok(html.includes("Show the invoice"));
  assert.doesNotMatch(html, /Show the PDF/);
  // A saved one needs neither the postman nor its capability.
  assert.ok(render(receipt(), { channel: undefined }).includes("Show the PDF"));
});

test("a question that went out leaves the row waiting for the supplier", () => {
  const latest = { answer: { status: 3, reason_code: 14, reason: "Why?" }, created_at: "2026-12-26T10:00:00Z", delivery: 1, saved_decision: null, resolution: null,
    retry_after_seconds: null, from_postman: false } as const;
  const asked = receipt({ answer_summary: { environment: 2, latest, answer_by: "" } });
  const html = render(asked);
  assert.ok(html.includes(">To approve</span>") && html.includes(">waiting for the supplier</span>"));
  assert.match(html, button("Approve"));
  assert.ok(render({ ...asked, kind: 3 }).includes(">waiting for the customer</span>"));
  assert.doesNotMatch(render({ ...asked, provider_approval: 2 }) + render(receipt()), /waiting for the/);
});

test("the supplier and the number open the page of the invoice", () => {
  assert.match(render(receipt()), /<button type="button"[^>]*><bdi[^>]*>Northwind<\/bdi><\/button>.*<button type="button"[^>]*><bdi>INV-4<\/bdi><\/button>/);
});

const details = (item: ReceivedDocument, props = {}) => renderToStaticMarkup(createElement(MemoryRouter, {},
  createElement(ReceivedDetails, { item, profile: "global", actions, ...props })));

test("details explain the warnings, show the IBAN and keep proof and identifiers under Advanced", () => {
  const item = receipt({ warnings: [providerWarning(1, "Verify")], unfilled_links: [{ table: "received_invoices", row_id: "60", link_column: "Seller", reason: 1 }] });
  const all = { ...channel, disabled: true, capabilities: [InvoiceAnswers, Evidence, ReceivedEnvelope] };
  const html = details(item, { channel: all });
  assert.doesNotMatch(html, /No match|received_invoices|Seller/);
  const advanced = html.indexOf("Advanced");
  for (const text of ["IBAN changed", "Verify", "SK3112000000198742637541", formatTemporal(item.issue_date), "Previous postman", "Answer to the supplier", "nothing sent yet"]) {
    assert.ok(html.includes(text) && html.indexOf(text) < advanced, text);
  }
  assert.doesNotMatch(html, /Answer by|Read and download/);
  for (const text of ["Save the proof of transfer", "Save the original envelope", "urn:spec", "urn:process"]) assert.ok(html.indexOf(text) > advanced, text);
  const bare = details({ ...item, copies: [] });
  assert.doesNotMatch(bare, /Save the proof|Save the original envelope|Answer to the supplier/);
  // A saved envelope stays within reach when the postman is gone.
  assert.ok(details(item).includes("Save the original envelope"));
});

test("a file that is not saved yet or is gone for good is told in the details and not as an error", () => {
  const waiting = details(receipt({ copies: [{ kind: 1, state: 2 }, { kind: 2, state: 2 }] }));
  assert.ok(waiting.includes("The PDF is not saved here yet") && waiting.includes("The original envelope is not saved here yet"));
  const gone = details(receipt({ copies: [{ kind: 1, state: 3 }, { kind: 2, state: 3 }] }), { channel: { ...channel, capabilities: [ReceivedEnvelope] } });
  assert.ok(gone.includes("There is no PDF of this invoice") && gone.includes("does not have the original envelope any more"));
  assert.doesNotMatch(gone, /Save the original envelope|role="alert"/);
  assert.doesNotMatch(details(receipt()), /not saved here|no PDF/);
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

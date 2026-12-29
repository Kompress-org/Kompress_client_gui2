import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import { checklist, providerWarning, receipt, similarWarning } from "./testDocument.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { ReceivedLine } = loadSource("modules/einvoicing/received/ReceivedLine") as typeof import("./ReceivedLine");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");

function render(item: ReceivedDocument, props: Partial<Parameters<typeof ReceivedLine>[0]> = {}) {
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(ReceivedLine, {
    item, profile: "global", year: "2026", today: "2026-12-28", selected: false, select() {}, open() {}, ...props,
  })));
}

test("a row tells the supplier, the number, the dates, the amount and one state and has one button", () => {
  const item = receipt({ warnings: [providerWarning(2), similarWarning, providerWarning(1, "Verify"), providerWarning(0, "Reference")], kind: 2 });
  const html = render(item);
  for (const text of ["Northwind", "INV-4", "Credit note", formatLocalDateTime(item.received_at, "date"), `Due ${formatTemporal(item.due_date)}`, "12.50 EUR",
    ">Nothing linked</span>", "changed IBAN", "possible duplicate", "new supplier"]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(html.indexOf("changed IBAN") < html.indexOf("possible duplicate"));
  // The name, the number, the three labels with an explanation and the one button of the row.
  assert.equal(html.match(/<button(?![^>]*role="checkbox")/g)!.length, 6);
  assert.doesNotMatch(html, /9876|privateId|senderId|receiverId|urn:|SK31|Verify|Reference|Previous postman|PDF|XML|aria-expanded="true"/);
  assert.match(html, /<span class="[^"]*whitespace-nowrap[^"]*">12\.50 EUR<\/span>/);
});

test("an overdue invoice says so and a paid state is never claimed", () => {
  const item = receipt({ due_date: "2026-12-27" });
  assert.ok(render(item).includes(`Overdue ${formatTemporal(item.due_date)}`));
  assert.ok(render(item, { today: "2026-12-27" }).includes(`Due ${formatTemporal(item.due_date)}`));
  assert.doesNotMatch(render(receipt({ due_date: "" })), /Due |Overdue/);
  // The payment of an approved one is followed elsewhere, one that is only linked still waits for the decision.
  const approved = render(receipt({ due_date: item.due_date, checklist: checklist(4, 4, 2) }));
  assert.ok(approved.includes(`Due ${formatTemporal(item.due_date)}`) && !approved.includes("Overdue"));
  assert.ok(render(receipt({ due_date: item.due_date, checklist: checklist(4, 4) })).includes("Overdue"));
});

test("a row says how far the invoice is and has the one button that opens it", () => {
  for (const [summary, text] of [[checklist(0, 5), "Nothing linked"], [checklist(3, 5), "3 of 5 linked"], [checklist(5, 5), "Everything linked, approve"], [checklist(0, 0), "To approve"],
    [checklist(5, 5, 2), "Approved"], [checklist(1, 5, 3), "Rejected"]] as const) {
    const html = render(receipt({ checklist: summary }));
    assert.ok(html.includes(`>${text}</span>`), text);
    assert.deepEqual([...html.matchAll(/<button[^>]*data-slot="button"[^>]*>(.*?)<\/button>/g)].map(([, label]) => label), ["Open"], text);
  }
  assert.ok(render(receipt({ checklist: checklist(4, 5, 2, { changed_since_decision: true }) })).includes("changed since the approval"));
  assert.ok(!render(receipt({ checklist: checklist(5, 5, 2) })).includes("changed since"));
  // Approved, but nobody has it in the tables yet.
  const approved = render(receipt({ checklist: checklist(0, 3, 2) }));
  assert.ok(approved.includes(">Approved</span>") && approved.includes(">0 of 3 linked</span>"));
  for (const done of [checklist(3, 3, 2), checklist(0, 3, 3)]) assert.ok(!render(receipt({ checklist: done })).includes("linked</span>"));
  // Without a year nobody can tell what is missing.
  assert.ok(render(receipt({ checklist: checklist(0, 0) }), { year: "" }).includes(">Received</span>"));
});

test("a debit note is called so in the list and on its page, and is paid like an invoice", () => {
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  const { kindLabels } = loadSource("modules/einvoicing/received/state") as typeof import("./state");
  const html = render(receipt({ kind: 4, due_date: "2026-12-27" }));
  assert.ok(html.includes(` · ${translate("received-read-debit-note")}`) && html.includes("Overdue"));
  assert.equal(translate(kindLabels[4]), "Debit note");
});

test("a problem shows its reason in the row, also when nothing of the document came", () => {
  const { translate } = loadSource("i18n") as typeof import("../../../i18n");
  const reason = translate("server-receipt-size");
  const missing = render(receipt({ not_fetched: true, supplier_name: "", document_id: "", total: null, answer_summary: null, archive_id: null,
    record_id: null, import_error: reason, provider_document_id: "812", kind: 0, due_date: "", ibans: [], copies: [] }));
  for (const text of [translate("postman-no-supplier"), "Peppol ID senderId", reason, ">Problem</span>"]) assert.ok(missing.includes(text), text);
  assert.match(missing, />Open<\/button>/);
  const refused = receipt({ record_id: null, import_error: "No table" });
  assert.ok(render(refused).includes("No table"));
  // Somebody deleted it from the received tables, and the server sends no reason.
  const deleted = render(receipt({ record_id: null }));
  assert.ok(deleted.includes(">Problem</span>") && deleted.includes(translate("received-deleted")) && !deleted.includes("Everything linked"));
  // Once it is decided nothing about it is a problem.
  assert.ok(!render({ ...refused, checklist: checklist(0, 0, 3) }).includes("No table"));
});

test("the supplier and the number open the page of the invoice", () => {
  assert.match(render(receipt()), /<button type="button"[^>]*><bdi[^>]*>Northwind<\/bdi><\/button>.*<button type="button"[^>]*><bdi>INV-4<\/bdi><\/button>/);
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

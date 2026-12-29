import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { InvoiceFacts } from "../../answers/useInvoiceFacts";
import { checklist, providerWarning, receipt, similarWarning } from "../testDocument.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { DecisionCard } = loadSource("modules/einvoicing/received/page/DecisionCard") as typeof import("./DecisionCard");
const { InvoiceHeader } = loadSource("modules/einvoicing/received/page/InvoiceHeader") as typeof import("./InvoiceHeader");
const { NotReceived } = loadSource("modules/einvoicing/received/page/NotReceived") as typeof import("./NotReceived");
const { forgetPlace, leavePlace, placeOn } = loadSource("modules/einvoicing/received/page/place") as typeof import("./place");
const { stepsOf } = loadSource("modules/einvoicing/received/page/Steps") as typeof import("./Steps");
const { storedFiles } = loadSource("modules/einvoicing/received/page/SaveFiles") as typeof import("./SaveFiles");
const { forgetUntold, isUntold, keepUntold } = loadSource("modules/einvoicing/received/page/untold") as typeof import("./untold");
const { offers } = loadSource("modules/einvoicing/answers/offers") as typeof import("../../answers/offers");
const { SupportDetails } = loadSource("modules/einvoicing/received/page/SupportDetails") as typeof import("./SupportDetails");
const { translate: tr } = loadSource("i18n") as typeof import("../../../../i18n");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../../shared/temporal/temporal");

const markup = (element: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(MemoryRouter, {}, element));
const facts: InvoiceFacts = { account: null, details: { vatId: "SK2020123456", contact: [], asksResponse: false }, settled: true, error: "", retry() {} };
const header = (change: Parameters<typeof receipt>[0] = {}, known: Partial<InvoiceFacts> = {}) => markup(createElement(InvoiceHeader, { profile: "global", item: receipt(change), facts: { ...facts, ...known }, children: null }));
const steps = (changes: Parameters<typeof receipt>[0], done: number, total: number, year = "2026") => stepsOf(receipt(changes), year, done, total).map(({ look, text }) => `${look}: ${text}`);

test("the header says who wants how much, until when and where", () => {
  const html = header();
  for (const text of ["Northwind", "INV-4", tr("received-read-invoice"), "12.50 EUR", formatTemporal("2026-12-20"), formatTemporal("2027-01-03"),
    formatLocalDateTime("2026-12-24T11:00:00Z", "date"), "SK31 1200 0000 1987 4263 7541"]) assert.ok(html.includes(text), text);
  const bare = header({ total: null, issue_date: "", due_date: "", ibans: [], supplier_name: "", document_id: "" });
  assert.ok(bare.includes(tr("postman-no-supplier")) && bare.includes(tr("postman-no-number")));
  for (const label of ["received-read-issued", "received-read-due", "received-read-account"]) assert.ok(!bare.includes(tr(label)), label);
});

test("an overdue invoice is marked until somebody decided about it", () => {
  const due = { due_date: "2020-01-05" }, mark = tr("received-overdue", { date: formatTemporal(due.due_date) });
  assert.ok(header(due).includes(mark));
  const approved = header({ ...due, checklist: checklist(4, 4, 2) });
  assert.ok(!approved.includes(mark) && approved.includes(formatTemporal(due.due_date)));
});

test("a changed account stands beside the earlier one with what to do about it", () => {
  const account = { ibans: ["SK3112000000198742637541"], before: { ibans: ["SK0212000000009876545671"], number: "FA-0", date: "2026-12-01" } };
  const html = header({ warnings: [providerWarning(2), providerWarning(1)] }, { account });
  const places = [tr("answer-iban-changed"), "SK02 1200 0000 0098 7654 5671", tr("answer-iban-source", { number: "FA-0", date: formatTemporal("2026-12-01") }),
    "SK31 1200 0000 1987 4263 7541", tr("answer-iban-help"), "SK2020123456"].map(text => html.indexOf(text));
  assert.ok(places.every(place => place > 0) && places.join() === [...places].sort((a, b) => a - b).join(), places.join());
  assert.ok(html.includes(tr("postman-new-supplier")) && !html.includes(tr("postman-iban-changed")));
  const since = tr("answer-iban-since", { number: "FA-0b", date: formatTemporal("2026-12-15") });
  assert.ok(header({}, { account: { ...account, since: { number: "FA-0b", date: "2026-12-15" } } }).includes(since));
  // Our invoices do not hold the earlier one, so the words of the postman stand there.
  const unknown = header({ warnings: [providerWarning(1, "Until now …5671")] }, { account: { ibans: account.ibans } });
  assert.ok(unknown.includes(tr("answer-iban-not-ours")) && unknown.includes("Until now …5671"));
  // One that was accepted stands there quietly.
  const quiet = header({}, { since: { number: "FA-0b", date: "2026-12-15" } });
  assert.ok(quiet.includes(since) && !quiet.includes(tr("answer-iban-changed")));
  const failed = header({}, { error: "The list could not be read" });
  for (const text of [tr("received-page-compare-failed"), "The list could not be read", tr("postman-fetch-again")]) assert.ok(failed.includes(text), text);
});

test("the three steps show what is done and what comes next", () => {
  assert.deepEqual(steps({}, 3, 5), ["done: Received", "now: In my tables 3 of 5", "later: Your approval"]);
  assert.deepEqual(steps({ checklist: checklist(5, 5) }, 5, 5), ["done: Received", "done: In my tables 5 of 5", "now: Your approval"]);
  assert.deepEqual(steps({ checklist: checklist(3, 5, 2) }, 3, 5), ["done: Received", "later: In my tables 3 of 5", "done: Approved"]);
  assert.deepEqual(steps({ checklist: checklist(3, 5, 3) }, 3, 5), ["done: Received", "later: In my tables 3 of 5", "refused: Rejected"]);
  // Without items there is nothing to count, and one that did not arrive whole says so.
  assert.deepEqual(steps({ checklist: checklist(0, 0) }, 0, 0), ["done: Received", "now: Your approval"]);
  for (const change of [{ import_error: "Unknown currency" }, { record_id: null }]) assert.deepEqual(steps(change, 0, 0), ["refused: Not received whole", "later: Your approval"]);
});

const card = (change: Parameters<typeof receipt>[0], props: Partial<ComponentProps<typeof DecisionCard>> = {}) => {
  const html = markup(createElement(DecisionCard, { item: receipt(change), open: 0, total: 4, marked: false, acts: ["approve", "reject"], choose() {}, busy: false, showOpen() {}, ...props }));
  const buttons = [...html.matchAll(/<button[^>]*data-variant="([^"]*)"[^>]*>(.*?)<\/button>/g)].map(([, variant, inside]) => `${inside.replace(/<svg.*?<\/svg>/g, "")}${variant === "default" ? "!" : ""}`);
  return { html, buttons };
};

test("everything ticked is still approved only by a click of a person", () => {
  const { html, buttons } = card({});
  assert.ok(html.includes("Everything is in your tables.") && html.includes("Only you can approve it."));
  assert.deepEqual(buttons, ["Reject", "Approve!"]);
  assert.ok(card({}, { marked: true }).html.includes("or not needed."));
});

test("with open things approving and rejecting stay possible and creating comes first where the program can", () => {
  const both = card({}, { open: 2, createMissing() {} });
  assert.ok(both.html.includes("2 things are not in your tables yet."));
  assert.deepEqual(both.buttons, ["Reject", "Approve", "Create everything missing!"]);
  assert.deepEqual(card({}, { open: 1 }).buttons, ["Reject", "Approve"]);
  // Nothing invites to approve what did not arrive whole.
  for (const change of [{ import_error: "Unknown currency" }, { record_id: null }]) assert.deepEqual(card(change, { total: 0 }).buttons, ["Reject", "Approve"]);
  assert.deepEqual(card({}, { total: 0 }).buttons, ["Reject", "Approve!"]);
  const reader = card({}, { open: 2, acts: [] });
  assert.ok(reader.html.includes(tr("received-page-ask-right")) && reader.buttons.length === 0);
});

test("a decision says who made it, what changed since and leads on", () => {
  const next = { label: "Next one that is not finished", go() {} };
  const approved = card({ checklist: checklist(3, 4, 2, { changed_since_decision: true }) }, { open: 1, acts: ["approve", "reject"], again: true, createMissing() {}, next, said: "The supplier was not told." });
  for (const text of ["Jana Hronská", tr("received-changed-help"), "1 thing is not in your tables yet.", "The supplier was not told."]) assert.ok(approved.html.includes(text), text);
  assert.deepEqual(approved.buttons, ["Approve again", "Change to rejected", "Create everything missing", "Next one that is not finished!"]);
  assert.deepEqual(card({ checklist: checklist(4, 4, 2) }, { acts: ["approve", "reject"] }).buttons, ["Tell the supplier", "Change to rejected"]);
  // Nobody expects a rejected invoice in the tables.
  const rejected = card({ checklist: checklist(0, 4, 3) }, { open: 4, acts: ["approve"], createMissing() {}, next });
  assert.ok(!rejected.html.includes("not in your tables"));
  assert.deepEqual(rejected.buttons, ["Change to approved", "Next one that is not finished!"]);
  const waiting = checklist(4, 4, 2);
  assert.ok(card({ checklist: { ...waiting, decision: { ...waiting.decision!, postman_waiting: true } } }).html.includes(tr("received-postman-waiting")));
  // One that iPoštár never takes counts all the same. Its answer in technical words stands only with the data for support.
  const refusal = { ...waiting, decision: { ...waiting.decision!, postman_refused: "The postman does not take it (HTTP 409: already_decided). It counts here all the same." } };
  const refused = card({ checklist: refusal }, { acts: [] });
  assert.ok(refused.html.includes("The postman does not take it. It counts here all the same.") && !refused.html.includes("HTTP") && !refused.buttons.length);
  assert.ok(markup(createElement(SupportDetails, { profile: "global", item: receipt({ checklist: refusal }) })).includes(tr("postman-refusal-code", { code: "HTTP 409: already_decided" })));
});

test("an approval nobody could tell the supplier stays marked until another message or decision", () => {
  const message = { answer: { status: 6, reason_code: null, reason: "" }, created_at: "2026-12-28T11:00:00Z", delivery: 1, saved_decision: null, resolution: null, retry_after_seconds: null, from_postman: false, decision_only: false } as const;
  const item = receipt({ checklist: checklist(4, 4, 2) });
  assert.ok(!isUntold(item));
  keepUntold(item);
  // The page can be closed and opened again, and only this invoice is meant.
  assert.ok(isUntold(structuredClone(item)) && !isUntold({ ...item, id: "8" }));
  assert.ok(!isUntold({ ...item, answer_summary: { environment: 2, answer_by: "", latest: message } }) && !isUntold({ ...item, checklist: checklist(4, 4, 3) }));
  const shown = card({ checklist: checklist(4, 4, 2) }, { untold: true, acts: offers(item, undefined, true) });
  assert.ok(shown.html.includes("The supplier was not told, the message did not go out."));
  assert.deepEqual(shown.buttons, ["Tell the supplier", "Change to rejected"]);
  forgetUntold(item);
  assert.ok(!isUntold(item));
});

test("creating that brought nothing does not look like a success", () => {
  const said = tr("checklist-created-none"), icon = (nothing: boolean) => /<svg[^>]*(text-[a-z]+-text)/.exec(card({}, { open: 2, said, nothing }).html)![1];
  assert.ok(card({}, { open: 2, said, nothing: true }).html.includes(said));
  assert.deepEqual([icon(true), icon(false)], ["text-warning-text", "text-success-text"]);
});

test("a document without items says why and can be brought here again by whoever may", () => {
  const shown = (change: Parameters<typeof receipt>[0], reason = "", mayWork = true, failed = "") => markup(createElement(NotReceived, { item: receipt(change), reason, mayWork, busy: false, failed, again() {} }));
  assert.equal(shown({}), "");
  // Somebody deleted it from the received tables. The real server sends no reason with the document.
  const deleted = shown({ record_id: null }, "This document is no longer in the received tables. Import it again to link its records.");
  assert.ok(deleted.includes(tr("received-deleted")) && deleted.includes(`${tr("inbox-import-again")}</button>`) && !deleted.includes("no longer in the received tables"));
  for (const [change, text, button] of [[{ not_fetched: true }, "received-page-not-fetched", "postman-fetch-again"], [{ settled: false }, "received-page-unfinished", "postman-finish"],
    [{ import_error: "Unknown currency" }, "received-page-refused", "inbox-import-again"]] as const) {
    const html = shown(change);
    assert.ok(html.includes(tr(text)) && html.includes(`${tr(button)}</button>`), text);
    assert.ok(!shown(change, "", false).includes("<button"));
  }
  // Whatever keeps the items away, there is a way on.
  const refused = shown({}, "The currency HKD is not known.");
  assert.ok(refused.includes("The currency HKD is not known.") && refused.includes(`${tr("inbox-import-again")}</button>`));
  assert.ok(shown({ not_fetched: true }, "", true, "No answer").includes(tr("received-page-failed-again", { reason: "No answer" })));
});

test("the place is kept for the same invoice and forgotten when the person goes back to the list", () => {
  leavePlace({ key: "7", top: 900 });
  assert.deepEqual([placeOn("7")?.top, placeOn("8")], [900, undefined]);
  forgetPlace();
  assert.equal(placeOn("7"), undefined);
});

test("only the files the invoice has are offered to save", () => {
  assert.deepEqual([storedFiles(receipt()).length, storedFiles(receipt({ copies: [] })).length, storedFiles(receipt({ copies: [], provider_document_id: "" })).length], [3, 2, 1]);
});

test("identifiers and several matches stay in one closed line at the end of the page", () => {
  const support = (change: Parameters<typeof receipt>[0] = {}) => markup(createElement(SupportDetails, { profile: "global", item: receipt(change) }));
  const html = support({ warnings: [similarWarning, providerWarning(0)] });
  assert.match(html, /^<details class="[^"]*"><summary/);
  for (const text of [tr("received-page-support"), tr("received-page-postman", { name: "Previous postman" }), "98765", "privateId", "senderId", "receiverId", "urn:spec", "urn:process",
    tr("legal-archive-stored", { id: "98766" }), tr("postman-similar-id", { id: "98769" }), "NEW_CODE"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes(tr("received-open-record")));
  const link = (reason: 1 | 2) => ({ table: "received_invoices", row_id: "60", link_column: "Seller", reason });
  const several = support({ unfilled_links: [link(2)] });
  assert.ok(several.includes(tr("inbox-many-matches", { field: tr("postman-link-field", { table: "received_invoices", id: "60", column: "Seller" }) })) && several.includes(tr("received-open-record")));
  assert.ok(!support({ unfilled_links: [link(1)] }).includes("Seller"));
});

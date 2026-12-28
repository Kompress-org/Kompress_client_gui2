import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { Connection } from "../../../connect_tables/api";
import type { Compared } from "../../answers/accounts";
import type { Answers } from "../../answers/model";
import type { ReceivedDocument } from "../../api";
import { providerWarning, receipt, similarWarning } from "../testDocument.ts";

const require = createRequire(import.meta.url);
const { MemoryRouter } = require("react-router-dom") as typeof import("react-router-dom");
const { InvoiceHeader } = loadSource("modules/einvoicing/received/import/InvoiceHeader") as typeof import("./InvoiceHeader");
const { Written } = loadSource("modules/einvoicing/received/import/Written") as typeof import("./Written");
const { SupportDetails } = loadSource("modules/einvoicing/received/import/SupportDetails") as typeof import("./SupportDetails");
const documents = loadSource("modules/connect_tables/review/ReviewDocument") as typeof import("../../../connect_tables/review/ReviewDocument");
const reviewing = loadSource("modules/connect_tables/review/useReview") as typeof import("../../../connect_tables/review/useReview");
const { shippedColumns, sourceName } = loadSource("modules/einvoicing/received/import/sourceNames") as typeof import("./sourceNames");
const { ReviewLine } = loadSource("modules/connect_tables/review/ReviewLine") as typeof import("../../../connect_tables/review/ReviewLine");
const { translate: tr } = loadSource("i18n") as typeof import("../../../../i18n");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../../shared/temporal/temporal");

const markup = (element: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(MemoryRouter, {}, element));
const item = {
  id: "7", channel: "ipostar", supplier_name: "Northwind", sender_participant_id: "0245:1", document_id: "FA-1", kind: 1,
  total: { amount: "12.50", currency: "EUR" }, issue_date: "2027-01-05", due_date: "2027-01-19", received_at: "2027-01-06T11:00:00Z",
  ibans: ["SK3112000000198742637541"], provider_approval: 1, warnings: [], record_id: "42",
} as unknown as ReceivedDocument;
const header = (change: Partial<ReceivedDocument> = {}, account: Compared["account"] = null, view?: Answers, imported = false, error = "", vouched: Compared["vouched"] = null) => markup(createElement(InvoiceHeader, {
  profile: "global", item: { ...item, ...change }, imported, view, facts: { account, vouched, details: { vatId: "SK2020123456", contact: [], asksResponse: false }, error, retry() {} },
}));
const warning = (code: 1 | 2) => ({ kind: { ProviderWarning: { code, severity: 1 as const, unknown_code: "", message: "" } } });

test("the header says who wants how much, until when and where", () => {
  const html = header();
  for (const text of ["Northwind", "FA-1", tr("received-read-invoice"), "12.50 EUR", formatTemporal("2027-01-05"), formatTemporal("2027-01-19"),
    formatLocalDateTime("2027-01-06T11:00:00Z", "date"), "SK31 1200 0000 1987 4263 7541", tr("received-state-approve")]) assert.ok(html.includes(text), text);
  const bare = header({ total: null, issue_date: "", due_date: "", ibans: [], provider_approval: 0, supplier_name: "", document_id: "" });
  assert.ok(bare.includes(tr("postman-no-supplier")) && bare.includes(tr("postman-no-number")));
  for (const label of ["received-import-amount", "received-read-issued", "received-read-due", "received-read-account", "received-import-approval"]) {
    assert.ok(!bare.includes(tr(label)), label);
  }
});

test("a changed account stands beside the earlier one with what to do about it", () => {
  const html = header({ warnings: [warning(2), warning(1)] }, { ibans: item.ibans, before: { ibans: ["SK0212000000009876545671"], number: "FA-0", date: "2026-12-01" } });
  const places = [tr("answer-iban-changed"), "SK02 1200 0000 0098 7654 5671", tr("answer-iban-source", { number: "FA-0", date: formatTemporal("2026-12-01") }),
    "SK31 1200 0000 1987 4263 7541", tr("answer-iban-help"), "SK2020123456"].map(text => html.indexOf(text));
  assert.ok(places.every(place => place > 0) && places.join() === [...places].sort((a, b) => a - b).join(), places.join());
  // The address can be read and typed where the link does not open.
  assert.equal(html.split("https://www.financnasprava.sk/").length, 3);
  assert.ok(html.includes(tr("postman-new-supplier")) && !html.includes(tr("postman-iban-changed")));
  const since = header({}, { ibans: item.ibans, before: { ibans: ["SK0212000000009876545671"], number: "FA-0", date: "2026-12-01" }, since: { number: "FA-0b", date: "2026-12-15" } });
  assert.ok(since.includes(tr("answer-iban-since", { number: "FA-0b", date: formatTemporal("2026-12-15") })) && !html.includes("FA-0b"));
  // Our invoices do not hold the earlier one, so the words of the postman stand there.
  const unknown = header({ warnings: [{ kind: { ProviderWarning: { code: 1, severity: 1, unknown_code: "", message: "Until now …5671" } } }] }, { ibans: item.ibans });
  assert.ok(unknown.includes(tr("answer-iban-not-ours")) && unknown.includes("Until now …5671"));
  assert.ok(!header({ warnings: [warning(2)] }).includes(tr("answer-iban-changed")));
  // A rejection is the state of approval here and a warning above Allow.
  assert.ok(!header({ provider_approval: 3, warnings: [{ kind: { RejectedDocument: {} } }] }).includes(tr("postman-rejected-short")));
});

test("a changed account that is still asked about says why, and one that was accepted stands there quietly", () => {
  const account = { ibans: item.ibans, before: { ibans: ["SK0212000000009876545671"], number: "FA-0", date: "2026-12-01" }, since: { number: "FA-0b", date: "2026-12-15" } };
  const red = (unknown?: NonNullable<Compared["account"]>["unknown"]) => header({}, { ...account, unknown });
  const off = red({ why: "off", year: "rok_2027" });
  assert.ok(off.includes(tr("answer-iban-unknown", { why: "off", year: "rok_2027" })) && off.includes("Connected tables are switched off in rok_2027.") && !off.includes(tr("postman-fetch-again")));
  const failed = red({ why: "failed", year: "rok_2027", error: "The server is gone." });
  assert.ok(failed.includes("The tables in rok_2027 could not be read. The server is gone.") && failed.includes(tr("postman-fetch-again")));
  assert.ok(!red().includes("Nobody can tell"));
  const since = tr("answer-iban-since", { number: "FA-0b", date: formatTemporal("2026-12-15") });
  const quiet = header({}, null, undefined, false, "", { since: account.since });
  assert.ok(quiet.includes("SK31 1200 0000 1987 4263 7541") && quiet.includes(since) && !quiet.includes(tr("answer-iban-changed")) && !quiet.includes(tr("answer-iban-help")));
  assert.ok(!header({}, null, undefined, false, "", {}).includes("already on invoice"));
});

test("the page says when the account could not be compared and offers another try", () => {
  const html = header({}, null, undefined, false, "The list could not be read");
  for (const text of [tr("received-import-compare-failed"), "The list could not be read", tr("postman-fetch-again")]) assert.ok(html.includes(text), text);
  assert.ok(!header().includes(tr("received-import-compare-failed")));
});

test("an overdue invoice is marked until it is imported", () => {
  const due = { due_date: "2020-01-05" };
  const mark = tr("received-overdue", { date: formatTemporal(due.due_date) });
  assert.ok(header(due).includes(mark));
  const imported = header(due, null, undefined, true);
  assert.ok(!imported.includes(mark) && imported.includes(formatTemporal(due.due_date)));
});

test("the state of approval says who decided once the postman told it", () => {
  const view = { state: 1, history: [], decision: { approval: 2, decided_by: "Anna", decided_at: "2027-01-07T10:00:00Z", note: "New account verified: SK31" } } as unknown as Answers;
  const html = header({ provider_approval: 2 }, null, view);
  assert.ok(html.includes(tr("received-state-approved")) && html.includes(`Anna · ${formatLocalDateTime("2027-01-07T10:00:00Z", "minute")}`) && html.includes(view.decision.note));
});

const table = (id: number, name: string) => ({ id, name, global: false });
const written = (props: Partial<ComponentProps<typeof Written>>) => markup(createElement(Written, {
  year: "rok_2027", groups: [], records: [], next: undefined, openNext() {}, back() {}, ...props,
}));

test("after Allow every written record is counted and linked, then the next invoice is offered", () => {
  const receipt = { source: 42, display: "FA-1", rows: [
    { table: table(1, "Faktura"), row: 5, created: true }, { table: table(2, "Tovar"), row: 8, created: true }, { table: table(2, "Tovar"), row: 9, created: false },
  ] };
  const html = written({ receipt, next: "/einvoicing/import?channel=ipostar&id=6" });
  for (const text of [tr("received-import-written", { year: "rok_2027" }), "Faktura", `>${tr("received-import-created", { count: 1 })}<`,
    `${tr("received-import-created", { count: 1 })} · ${tr("received-import-updated", { count: 1 })}`, tr("connect-review-updated", { table: "Tovar" })]) assert.ok(html.includes(text), text);
  assert.ok(html.indexOf(tr("received-import-next")) < html.indexOf(tr("received-import-back")));
  const last = written({ receipt, next: null });
  assert.ok(!last.includes(tr("received-import-next")) && last.includes(tr("received-import-back")));
  // Neither is offered before it is known whether another one waits.
  assert.ok(!written({ receipt }).includes(tr("received-import-back")));
  const before = written({ records: [{ table: table(1, "Faktura"), row: 5, display: "27/5" }], next: null });
  assert.ok(before.includes(tr("received-import-already", { year: "rok_2027" })) && before.includes("Faktura 27/5"));
});

test("the review keeps its own heading unless the page around it has one, and the notice stands above Allow", t => {
  const connection = { profile: "rok_2027", name: "Goods", revision: 1, source: table(1, "received_invoices"), conditions: [], groups: [], year_dates: [] } as Connection;
  // Without a browser there is no store to subscribe to, only its present value.
  t.mock.method(require("react") as typeof import("react"), "useSyncExternalStore", (_subscribe: unknown, read: () => unknown) => read());
  t.mock.method(reviewing, "useReview", () => ({
    dirty: false, leave() {}, review: { rows: [], complete: true, digest: "1", display: "FA-1", warnings: [] }, lines: [], fields: new Map(), current: true,
    missing: [], saving: false, held: false, previewError: "", writeError: "", canAllow: true, change() {}, reopen() {}, allow() {}, refresh() {},
  }));
  const review = (props: Partial<ComponentProps<typeof documents.ReviewDocument>>) => markup(createElement(documents.ReviewDocument, {
    profile: "rok_2027", connection, source: 42, onAllowed() {}, openYear() {}, ...props,
  }));
  const own = review({ back() {}, next: false });
  assert.ok(own.includes(tr("connect-review-documents")) && own.includes("FA-1") && own.includes("Goods"));
  const words = { button: tr("received-import-write"), again: tr("received-import-write-again") };
  const inside = review({ notice: "Not approved", words });
  assert.ok(!inside.includes(tr("connect-review-documents")) && !inside.includes("Goods"));
  assert.ok(inside.indexOf("Not approved") > 0 && inside.indexOf("Not approved") < inside.indexOf(`${words.button}</button>`));
  assert.ok(!inside.includes(tr("connect-review-allow")) && own.includes(`${tr("connect-review-allow")}</button>`));
});

test("a shipped column gets a readable name on the import page and any other keeps its own", () => {
  assert.equal(sourceName("Seller registration id", 1), "Supplier’s company ID (IČO)");
  assert.deepEqual([sourceName("Number", 1), sourceName("Number", 2)], ["Invoice number", "Credit note number"]);
  assert.deepEqual(["Interná poznámka", "number", "Business process"].map(name => sourceName(name, 1)), ["Interná poznámka", "number", "Business process"]);
  for (const language of ["en", "sk", "cs", "hu"]) {
    const texts = readFileSync(new URL(`./locales/${language}.ftl`, import.meta.url), "utf8");
    assert.equal(texts.match(/^received-source-/gm)!.length, shippedColumns.length, language);
  }
  const target = { key: "firm", table: table(3, "adresar"), label: "", find: [], pairs: [], can_create: true };
  const line = (props: Partial<ComponentProps<typeof ReviewLine>>) => markup(createElement(ReviewLine, {
    profile: "rok_2027", group: { key: "firm", label: "", each: null, main: "firm", targets: [target], link_back: null, can_leave_out: false },
    row: { group: "firm", source_row: 42, state: 1, choice: 2, targets: [], questions: [], source: [{ name: "Seller name", in_display: true, value: { kind: { Text: "Northwind" } } }] },
    answer: { group: "firm", source_row: 42, choice: 2, main_rows: [], rows: {}, create: [], inputs: {}, accepted: [] }, fields: new Map(), change() {}, reopen() {}, ...props,
  } as unknown as ComponentProps<typeof ReviewLine>));
  const own = line({});
  assert.ok(own.includes(">Seller name</dt>") && own.includes("adresar"));
  const readable = line({ sourceName: column => sourceName(column, 1) });
  assert.ok(readable.includes(">Supplier’s name</dt>") && !readable.includes("Seller name") && readable.includes("adresar"));
});

test("identifiers and several matches stay in one closed line at the end of the page", () => {
  const support = (change: Partial<ReceivedDocument> = {}) => markup(createElement(SupportDetails, { profile: "global", item: receipt(change) }));
  const html = support({ warnings: [similarWarning, providerWarning(0)] });
  assert.match(html, /^<details class="[^"]*"><summary/);
  for (const text of [tr("received-import-support"), tr("received-import-postman", { name: "Previous postman" }), "98765", "privateId", "senderId", "receiverId", "urn:spec", "urn:process",
    tr("legal-archive-stored", { id: "98766" }), tr("postman-similar-id", { id: "98769" }), "NEW_CODE"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes(tr("received-open-record")));
  const link = (reason: 1 | 2) => ({ table: "received_invoices", row_id: "60", link_column: "Seller", reason });
  const several = support({ unfilled_links: [link(2)] });
  assert.ok(several.includes(tr("inbox-many-matches", { field: tr("postman-link-field", { table: "received_invoices", id: "60", column: "Seller" }) })) && several.includes(tr("received-open-record")));
  assert.ok(!support({ unfilled_links: [link(1)] }).includes("Seller"));
});

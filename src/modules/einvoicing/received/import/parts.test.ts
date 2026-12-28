import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { Connection } from "../../../connect_tables/api";
import type { ReceivedDocument } from "../../api";

const require = createRequire(import.meta.url);
const { MemoryRouter } = require("react-router-dom") as typeof import("react-router-dom");
const { InvoiceHeader } = loadSource("modules/einvoicing/received/import/InvoiceHeader") as typeof import("./InvoiceHeader");
const { Written } = loadSource("modules/einvoicing/received/import/Written") as typeof import("./Written");
const documents = loadSource("modules/connect_tables/review/ReviewDocument") as typeof import("../../../connect_tables/review/ReviewDocument");
const reviewing = loadSource("modules/connect_tables/review/useReview") as typeof import("../../../connect_tables/review/useReview");
const { translate: tr } = loadSource("i18n") as typeof import("../../../../i18n");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../../shared/temporal/temporal");

const markup = (element: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(MemoryRouter, {}, element));
const item = {
  id: "7", channel: "ipostar", supplier_name: "Northwind", sender_participant_id: "0245:1", document_id: "FA-1", kind: 1,
  total: { amount: "12.50", currency: "EUR" }, issue_date: "2027-01-05", due_date: "2027-01-19", received_at: "2027-01-06T11:00:00Z",
  ibans: ["SK3112000000198742637541"], provider_approval: 1, warnings: [], record_id: "42",
} as unknown as ReceivedDocument;
const header = (change: Partial<ReceivedDocument> = {}) => markup(createElement(InvoiceHeader, { profile: "global", item: { ...item, ...change } }));
const warning = (code: 1 | 2) => ({ kind: { ProviderWarning: { code, severity: 1 as const, unknown_code: "", message: "" } } });

test("the header says who wants how much, until when and where", () => {
  const html = header();
  for (const text of ["Northwind", "FA-1", tr("received-read-invoice"), "12.50 EUR", formatTemporal("2027-01-05"), formatTemporal("2027-01-19"),
    formatLocalDateTime("2027-01-06T11:00:00Z", "date"), "SK3112000000198742637541", tr("received-state-approve")]) assert.ok(html.includes(text), text);
  const bare = header({ total: null, issue_date: "", due_date: "", ibans: [], provider_approval: 0, supplier_name: "", document_id: "" });
  assert.ok(bare.includes(tr("postman-no-supplier")) && bare.includes(tr("postman-no-number")));
  for (const label of ["received-import-amount", "received-read-issued", "received-read-due", "received-read-account", "received-import-approval"]) {
    assert.ok(!bare.includes(tr(label)), label);
  }
});

test("a changed IBAN is marked at the account itself and explained below it", () => {
  const html = header({ warnings: [warning(2), warning(1)] });
  assert.match(html, /border-red-600[^>]*><bdi>SK3112000000198742637541/);
  assert.ok(html.indexOf(tr("postman-iban-changed")) > html.indexOf("SK3112000000198742637541"));
  assert.ok(html.indexOf(tr("postman-iban-changed")) < html.indexOf(tr("postman-new-supplier")));
  assert.doesNotMatch(header({ warnings: [warning(2)] }), /border-red-600[^>]*><bdi>SK/);
  // A rejection is the state of approval here and a warning above Allow.
  assert.ok(!header({ provider_approval: 3, warnings: [{ kind: { RejectedDocument: {} } }] }).includes(tr("postman-rejected-short")));
});

const table = (id: number, name: string) => ({ id, name, global: false });
const written = (props: Partial<ComponentProps<typeof Written>>) => markup(createElement(Written, {
  year: "rok_2027", groups: [], records: [], next: undefined, openNext() {}, back() {}, ...props,
}));

test("after Allow every written record is counted and linked, then the next invoice is offered", () => {
  const receipt = { source: 42, display: "FA-1", rows: [
    { table: table(1, "Faktura"), row: 5, created: true }, { table: table(2, "Tovar"), row: 8, created: true }, { table: table(2, "Tovar"), row: 9, created: false },
  ] };
  const html = written({ receipt, next: { channel: "ipostar", id: "6" } });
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
  const inside = review({ notice: "Not approved" });
  assert.ok(!inside.includes(tr("connect-review-documents")) && !inside.includes("Goods"));
  assert.ok(inside.indexOf("Not approved") > 0 && inside.indexOf("Not approved") < inside.indexOf(tr("connect-review-allow")));
});

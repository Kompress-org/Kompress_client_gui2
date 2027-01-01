import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { Item } from "./model";
import { checklist, item, linkOf, receipt } from "../testDocument.ts";

const { createdText, differenceText, itemState, itemWords, linkQuantity, mayLinkNothing, openItems, placeOf, plainCount, recordName, sharedReasons, State, stillUntold, sumOf, targetNames, togetherText, wentThrough, withReasons, withWarnings } =
  loadSource("modules/einvoicing/received/checklist/state") as typeof import("./state");
const { warnedOfIban } = loadSource("modules/einvoicing/answers/accounts") as typeof import("../../answers/accounts");
const { Code } = loadSource("shared/record-warnings/RecordWarnings") as typeof import("../../../../shared/record-warnings/RecordWarnings");
const { ItemRow } = loadSource("modules/einvoicing/received/checklist/ItemRow") as typeof import("./ItemRow");
const mark = { marked_at: "2026-12-27T09:12:00Z", marked_by: "Peter Lipták" };
const target = (table: string, column = "Line", profile = "2026") => ({ profile_name: profile, table_name: table, column, values: { [column]: "7001" } });

test("a link in any table counts, also one in another year or in a table the person may not see", () => {
  for (const linked of [item({ links: [linkOf("Prijem", "1")] }), item({ links: [linkOf("Vydaj", "1")] }), item({ links: [linkOf("Prijem", "1", "", "2025")] }),
    item({ linked_elsewhere: true }), item({ links: [linkOf("Prijem", "1")], not_needed: mark })]) assert.equal(itemState(linked), State.Linked);
  assert.equal(itemState(item({ not_needed: mark })), State.NotNeeded);
  assert.equal(itemState(item()), State.Open);
});

test("only what is neither linked nor marked is open", () => {
  const items = [item({ row: "1" }), item({ row: "2", not_certain: "Several cards fit." }), item({ row: "3", not_needed: mark }), item({ row: "4", links: [linkOf("Prijem", "1")] })];
  assert.deepEqual(openItems(items).map(({ row }) => row), ["1", "2"]);
});

test("whoever may change none of the tables is told why the button to link is missing", () => {
  const paper = item({ targets: [target("Prijem"), target("Vydaj")] }), bill = item({ kind: 1, targets: [target("Bills")] });
  const may = (...tables: string[]) => ({ table_name }: { table_name: string }) => tables.includes(table_name);
  assert.ok(mayLinkNothing([paper], may()) && mayLinkNothing([paper, bill], may("Vydaj")));
  assert.ok(!mayLinkNothing([paper, bill], may("Vydaj", "Bills")));
  // Nothing is missing where nothing is open or where no table could hold it.
  assert.ok(!mayLinkNothing([{ ...paper, links: [linkOf("Prijem", "1")] }, { ...paper, not_needed: mark }, item()], may()));
});

test("a reason of every open item is said once and the items keep only their own", () => {
  const twice = "It came twice.", goods = "New goods are added.", own = "Several cards fit.";
  const row = (row: string, kind: Item["kind"], ...reasons: string[]) => item({ row, kind, not_certain: reasons.join("\n") });
  const { all, ofLines, items } = sharedReasons([row("1", 1, twice), row("2", 3, twice, goods), row("3", 3, goods, own, twice), item({ row: "4", links: [linkOf("Prijem", "1")] })]);
  assert.deepEqual([all, ofLines, items.map(({ not_certain }) => not_certain)], [[twice], [goods], ["", "", own, ""]]);
  // One that is missing at a single item says which ones it is about, and a single open item keeps its reason.
  const some = [row("1", 3, own), row("2", 3), row("3", 3, own)];
  assert.deepEqual([sharedReasons(some).all, sharedReasons(some).ofLines, sharedReasons(some).items], [[], [], some]);
  assert.equal(sharedReasons([row("1", 3, own)]).items[0].not_certain, own);
});

test("two reasons beside an item stand on two lines", () => {
  const html = render(item({ not_certain: "New goods are added.\nThe value Karta is missing." }));
  assert.match(html, /<p class="[^"]*whitespace-pre-line[^"]*">New goods are added\.\nThe value Karta is missing\.<\/p>/);
});

test("why a table refused a row stays beside it although the next read does not know it", () => {
  const refused = item({ row: "2", not_certain: "The value Karta is missing." }), read = (change = {}) => withReasons([item({ row: "2", ...change })], [refused])[0].not_certain;
  assert.equal(read(), "The value Karta is missing.");
  assert.equal(read({ not_certain: "Several cards fit." }), "Several cards fit.");
  assert.deepEqual([read({ links: [linkOf("Prijem", "1")] }), read({ not_needed: mark })], ["", ""]);
  assert.equal(withReasons([item({ row: "3" })], [refused])[0].not_certain, "");
});

test("a reason the next read tells by itself goes away with it, one it does not know stays", () => {
  const waits = item({ row: "1", not_certain: "It has to wait for the bill." }), refused = item({ row: "2", not_certain: "The value Karta is missing." }), left = [waits, refused];
  // The table refused the second one, and only the answer after creating said so.
  const read = [waits, item({ row: "2" })], now = stillUntold(left, read);
  assert.deepEqual(now, [refused]);
  // Then the person links the bill on the same page. Nothing waits any more.
  assert.deepEqual(withReasons([item({ row: "1" }), item({ row: "2" })], now).map(({ not_certain }) => not_certain), ["", "The value Karta is missing."]);
});

test("a late warning reaches the open document and no other one", () => {
  const list = { document: receipt({ id: "7" }), items: [], can_create_missing: false, unavailable: "" };
  const warnings = receipt({ warnings: [{ kind: { ProviderWarning: { code: Code.IbanChanged } } }] as never }).warnings;
  const late = withWarnings(list, receipt({ id: "7", warnings }));
  assert.ok(!warnedOfIban(list.document) && warnedOfIban(late.document));
  assert.equal(withWarnings(list, receipt({ id: "8", warnings })), list);
  // Nothing new draws nothing again.
  assert.equal(withWarnings(late, receipt({ id: "7", warnings: structuredClone(warnings) })), late);
});

test("a decision whose answer got lost is found again, also one that was only approved again", () => {
  const before = checklist(4, 4, 2, { changed_since_decision: true }), again = checklist(4, 4, 2);
  assert.ok(wentThrough(2, undefined, again) && wentThrough(2, before, again));
  // A message to the supplier waits now, so the request that asked for it was saved.
  const waits = (postman_waiting: boolean) => checklist(4, 4, 2, { decision: { ...again.decision!, postman_waiting } });
  assert.ok(wentThrough(2, waits(false), waits(true)) && !wentThrough(2, waits(true), waits(true)));
  assert.ok(!wentThrough(2, before, before) && !wentThrough(2, again, again) && !wentThrough(3, before, again) && !wentThrough(2, before, null));
});

test("counts are added exactly and without their sign, and an unknown one makes the sum unknown", () => {
  assert.equal(sumOf(["6", "4"]), "10");
  assert.equal(sumOf(["0.1", "0.2"]), "0.3");
  assert.equal(sumOf(["-6", "4.50"]), "10.5");
  assert.equal(sumOf(["9007199254740993", "1"]), "9007199254740994");
  assert.equal(sumOf(["6", ""]), undefined);
  assert.equal(sumOf([]), undefined);
  assert.deepEqual(["2.000", "2.50", "250", "0.05", "a.0"].map(plainCount), ["2", "2.5", "250", "0.05", "a.0"]);
});

test("several records of one line say together how much of it there is", () => {
  const two = [linkOf("Prijem", "1", "6"), linkOf("Prijem", "2", "4")];
  assert.equal(togetherText(item({ links: two })), "together 10 of 10 pcs");
  assert.equal(togetherText(item({ links: two.slice(0, 1) })), "");
  // The program does not know the column, or a difference already says it.
  assert.equal(togetherText(item({ links: [two[0], linkOf("Zakazka", "3")] })), "");
  assert.equal(togetherText(item({ links: two, quantity: "12", differences: [{ field: 1, on_document: "12", in_tables: "10", amount_on_document: null, amount_in_tables: null }] })), "");
});

test("the internal number of a row is never the name of a record", () => {
  const unnamed = { ...linkOf("Prijem", "937", "250"), display: "#937" };
  assert.equal(recordName(unnamed), "");
  assert.equal(linkQuantity(unnamed, "H87"), "250 pcs");
  assert.equal(recordName({ ...unnamed, display: "" }), "");
  const html = render(item({ links: [unnamed] }));
  assert.ok(labels(html).includes("<bdi>Prijem</bdi>") && html.includes("250 pcs") && !html.includes("#937"));
  // A name the person gave stays, also one with that sign.
  assert.equal(recordName({ ...unnamed, display: "#12" }), "#12");
});

test("a difference names the one table or all of them, and the document by its kind", () => {
  const linked = item({ links: [linkOf("Prijem", "1", "1")] });
  const count = { field: 1, on_document: "2.00", in_tables: "1", amount_on_document: null, amount_in_tables: null } as const;
  assert.equal(differenceText(count, linked, 1, "2026"), "invoice 2 pcs, Prijem 1 pcs");
  assert.equal(differenceText(count, linked, 2, "2026"), "credit note 2 pcs, Prijem 1 pcs");
  assert.equal(differenceText(count, item({ links: [linkOf("Prijem", "1"), linkOf("Vydaj", "2")] }), 1, "2026"), "invoice 2 pcs, your tables 1 pcs");
  // An amount always comes with its own currency, also when the record has another one than the document.
  const sums = (currency: string) => ({ field: 3, on_document: "", in_tables: "", amount_on_document: { amount: "4.60", currency: "EUR" }, amount_in_tables: { amount: "4.50", currency } }) as const;
  const row = item({ kind: 2, links: [linkOf("DPH", "1")] });
  assert.deepEqual([differenceText(sums("EUR"), row, 1, "2026"), differenceText(sums("CZK"), row, 1, "2026")], ["VAT 4.60 EUR, DPH 4.50 EUR", "VAT 4.60 EUR, DPH 4.50 CZK"]);
});

test("each kind of item says what stands on the document", () => {
  assert.deepEqual(itemWords(item(), 1), { title: "Demo chair", detail: "10 pcs · 50.00 EUR" });
  assert.deepEqual(itemWords(item({ kind: 2, title: "23.00", quantity: "", unit: "", amount: { amount: "20.00", currency: "EUR" }, tax: { amount: "4.60", currency: "EUR" } }), 1),
    { title: "VAT 23 %", detail: "20.00 EUR + 4.60 EUR" });
  // Peppol forbids a rate for some categories. Then the server sends the category.
  const vat = (title: string) => itemWords(item({ kind: 2, title, quantity: "", unit: "" }), 1).title;
  assert.deepEqual(["O", "AE", "0", "L", ""].map(vat), ["VAT · Not subject to VAT", "VAT · Reverse charge", "VAT 0 %", "VAT · L", "VAT"]);
  assert.deepEqual(itemWords(item({ kind: 1, title: "CN-42", quantity: "", unit: "" }), 2), { title: "Credit note", detail: "CN-42 · 50.00 EUR" });
});

test("a year is named only when it is another one, and a column only when the table has two of them", () => {
  assert.equal(placeOf({ profile_name: "2026", table_name: "Prijem" }, "2026"), "Prijem");
  assert.equal(placeOf({ profile_name: "2025", table_name: "Prijem" }, "2026"), "Prijem · 2025");
  assert.equal(placeOf({ profile_name: "global", table_name: "adresar" }, "2026"), "adresar");
  assert.deepEqual(targetNames([target("Prijem"), target("Vydaj", "Line"), target("Vydaj", "Second")], "2026"), ["Prijem", "Vydaj · Line", "Vydaj · Second"]);
  assert.equal(createdText([linkOf("Prijem", "1"), linkOf("Faktura", "2"), linkOf("Prijem", "3")], "2026"), "Prijem 2×, Faktura");
});

function render(shown: Item, { link = shown.targets, create = shown.targets, mayMark = true, same = "" } = {}) {
  return renderToStaticMarkup(createElement(ItemRow, { item: shown, kind: 1, year: "2026", actions: {
    open() {}, linkSame: same ? { name: same, choose() {} } : undefined, link: { targets: link, choose() {} }, create: { targets: create, choose() {} }, setNeeded: mayMark ? () => {} : undefined } }));
}
const labels = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, inside]) => inside.replace(/<svg.*?<\/svg>/g, ""));

test("the record the program found can be visited separately from linking it", () => {
  const found = item({ targets: [target("Prijem"), target("Vydaj")], may_be: { profile_name: "2026", table_name: "Prijem", column: "Line", record: "7", display: "P-7" } });
  assert.deepEqual(labels(render(found, { same: "P-7" })), ["<bdi>Link P-7</bdi>", "Link", "Create", "Not needed", "<bdi>P-7</bdi>"]);
  assert.equal(itemState(found), State.Open);
  // Once it is linked there is nothing left to suggest.
  assert.ok(!render({ ...found, links: [linkOf("Prijem", "7")] }, { same: "P-7" }).includes("Link P-7"));
});

test("a person who can only read can visit the suggested record beside the explanation", () => {
  const found = item({ not_certain: "Is this the bill?", may_be: { ...linkOf("Bills", "901"), column: "Bill", display: "E-554" } });
  const html = render(found, { mayMark: false });
  assert.deepEqual(labels(html), ["<bdi>E-554</bdi>"]);
  assert.match(html, /Is this the bill\?.*<button[^>]*><bdi>E-554<\/bdi><svg[^>]*lucide-external-link/);
});

test("nothing can be typed or chosen on the page, there are only buttons", () => {
  for (const shown of [item({ targets: [target("Prijem"), target("Vydaj")] }), item({ links: [linkOf("Prijem", "1", "6")], targets: [target("Prijem")] }), item({ not_needed: mark })]) {
    assert.doesNotMatch(render(shown), /<(input|select|textarea)|contenteditable|role="(textbox|combobox|checkbox|switch)"/);
  }
});

test("an open item can be linked, created or marked, and never says which table is the right one", () => {
  const html = render(item({ targets: [target("Prijem"), target("Vydaj")], not_certain: "Several cards fit." }));
  assert.deepEqual(labels(html), ["Link", "Create", "Not needed"]);
  assert.ok(html.includes("not in your tables") && html.includes("Several cards fit."));
  assert.doesNotMatch(html, /Prijem|Vydaj/);
  // Whoever may change no table and mark nothing only reads.
  assert.deepEqual(labels(render(item({ targets: [target("Prijem")] }), { link: [], create: [], mayMark: false })), []);
  assert.deepEqual(labels(render(item({ targets: [target("Prijem")] }), { link: [] })), ["Create", "Not needed"]);
});

test("a linked item shows every record with its own button and can get another one", () => {
  const html = render(item({ links: [linkOf("Prijem", "1", "6"), linkOf("Vydaj", "2", "4")], targets: [target("Prijem")] }));
  for (const text of ["Prijem", "6 pcs", "Vydaj", "4 pcs", "together 10 of 10 pcs", 'aria-label="More for Demo chair"']) assert.ok(html.includes(text), text);
  assert.deepEqual(labels(html).filter(label => label.startsWith("<bdi>")), ["<bdi>N-1</bdi>", "<bdi>N-2</bdi>"]);
  assert.equal(html.match(/lucide-external-link/g)?.length, 2);
  assert.equal(labels(html).filter(label => label === "Open").length, 2);
  assert.ok(!html.includes("not in your tables"));
  const hidden = render(item({ linked_elsewhere: true }));
  assert.ok(hidden.includes("linked in a table you have no access to") && !labels(hidden).includes("Open"));
});

test("a mark says who made it and can be taken back", () => {
  const html = render(item({ not_needed: mark }));
  assert.ok(html.includes("Peter Lipták"));
  assert.deepEqual(labels(html), ["Needed after all"]);
  assert.deepEqual(labels(render(item({ not_needed: mark }), { mayMark: false })), []);
});

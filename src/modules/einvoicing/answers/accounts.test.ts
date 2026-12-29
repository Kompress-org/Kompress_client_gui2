import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Connection, Source } from "../../connect_tables/api";
import type { ReceivedDocument } from "../api";
import { providerWarning, receipt } from "../received/testDocument.ts";
import type { Entry } from "./model";
import type { YearTables } from "./ownTables";

const { Delivery, Status } = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { compareAccount, earlierInvoices } = loadSource("modules/einvoicing/answers/accounts") as typeof import("./accounts");
const { ownTables, takesReceived, tablesOf } = loadSource("modules/einvoicing/answers/ownTables") as typeof import("./ownTables");
const { prepareApproval, prepareRejection } = loadSource("modules/einvoicing/answers/decisions") as typeof import("./decisions");
const { Doubt, doubtOf, isTicked } = loadSource("modules/einvoicing/received/import/afterImport") as typeof import("../received/import/afterImport");
const { einvoicingApi } = loadSource("modules/einvoicing/api") as typeof import("../api");
const { connectApi } = loadSource("modules/connect_tables/api") as typeof import("../../connect_tables/api");

const OLD = "SK02 1200 0000 0098 7654 5671";
const NEW = "SK3112000000198742637541";
const [Unspecified, Pending, Approved, Rejected] = [0, 1, 2, 3] as const;
const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"]): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null, retry_after_seconds: null, from_postman: false,
});
const said = (status: Entry["answer"]["status"], delivery: Entry["delivery"]) => ({ environment: 2, latest: entry(status, delivery), answer_by: "" }) as const;
/** An earlier invoice. Its record in the received tables has the same number. */
const earlier = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) =>
  receipt({ id, record_id: id, ibans, document_id: `INV-${id}`, issue_date: "2026-11-01", provider_approval: Unspecified, ...changes });
const old = { ibans: [OLD], number: "INV-5", date: "2026-11-01" };
const since = (id: string) => ({ number: `INV-${id}`, date: "2026-11-01" });

const table = (id: number, name: string, global = false) => ({ id, name, global });
const back = { table: table(1, "bills"), id: 7, name: "Received" };
const connection = (profile: string, changes: Partial<Connection> = {}): Connection => ({
  profile, name: "Goods", revision: 1, source: table(9, "received_invoices", true), conditions: [], year_dates: [],
  groups: [{ key: "bill", label: "", each: null, targets: [], main: "bill", link_back: back, can_leave_out: true }], ...changes,
});
type InTables = Record<string, Partial<Source> | undefined>;
const bill = { linked: 3, records: [{ table: table(1, "bills"), row: 1, display: "26/1" }] };
const here: YearTables = { year: "2026", connections: [connection("2026")] };

/** Our own inbox and tables. `tables` says for every year what it has of a record, and an Error that it can not be read. */
function world(t: TestContext) {
  let pages: ReceivedDocument[][] = [], tables: Record<string, InTables | Error> = {};
  const asked: { inbox: string[][]; sources: [string, number[]][]; lists: string[] } = { inbox: [], sources: [], lists: [] };
  t.mock.method(einvoicingApi, "einvoicingReceived", async (query: { text: string; channel: string; before_id: string }) => {
    asked.inbox.push([query.text, query.channel, query.before_id]);
    const index = pages.findIndex((_, at) => query.before_id === (at ? pages[at - 1].at(-1)!.id : "90"));
    return { documents: pages[index] ?? [], next_before_id: index >= 0 && index < pages.length - 1 ? pages[index].at(-1)!.id : "0", problem: null, counts: null };
  });
  t.mock.method(connectApi, "sources", async (year: string, _name: string, { ids }: { ids: number[] }) => {
    asked.sources.push([year, ids]);
    const found = tables[year] ?? {};
    if (found instanceof Error) throw found.message;
    return { sources: ids.map(id => ({ id, display: "", rows: 3, linked: 0, left_out: 0, taken_by: "", records: [], ...found[id] })), next_before: 0 };
  });
  t.mock.method(connectApi, "list", async (year: string) => {
    asked.lists.push(year);
    const found = tables[year];
    if (found instanceof Error) throw found.message;
    return { connections: found ? [connection(year)] : [], hidden_starts: [] };
  });
  return {
    asked,
    /** Everything is read anew, as on a page that was just opened. */
    async compare(rows: ReceivedDocument[] | ReceivedDocument[][], inTables: typeof tables = {}, item = receipt({ id: "90", provider_approval: Unspecified }), year: YearTables | undefined = here) {
      pages = (Array.isArray(rows[0]) ? rows : [rows]) as ReceivedDocument[][];
      tables = inTables;
      Object.assign(asked, { inbox: [], sources: [], lists: [] });
      return compareAccount(item, earlierInvoices("global", item), year && ownTables(year));
    },
  };
}
const settled = { account: null, vouched: {} };
const same = { account: null, vouched: null };

test("a cheat who sends two invoices gets the whole warning for both of them", async t => {
  const { compare } = world(t);
  for (const provider_approval of [Unspecified, Pending]) for (const warnings of [[], [providerWarning(1)]]) {
    const item = receipt({ id: "90", provider_approval, warnings });
    // The supplier's own invoice is in the tables. Nobody has looked at the first one with the new account.
    const found = await compare([earlier("9", [NEW], { provider_approval, warnings }), earlier("5", [OLD], { provider_approval })], { 2026: { 5: bill } }, item);
    assert.deepEqual(found, { vouched: null, account: { ibans: [NEW], before: old, since: since("9") } });
    // So the tick is required and the reason stands there.
    const approval = (verified: boolean) => prepareApproval(item, undefined, { account: found!.account, details: null }, { verified });
    assert.ok(approval(false).missing && !approval(true).missing);
    assert.equal(prepareRejection(item, undefined, found!.account, { tell: true, text: "" }).subject, "iban");
  }
});

test("an earlier invoice vouches for its account once a person approved it, and only several ones that are just written", async t => {
  const { compare } = world(t);
  const rows = (changes: Partial<ReceivedDocument> = {}) => [earlier("9", [NEW], changes), ...["4", "3", "2", "1"].map(id => earlier(id, [OLD]))];
  for (const changes of [{ provider_approval: Approved }, { answer_summary: said(Status.Accepted, Delivery.Sent) }, { answer_summary: said(Status.Paid, Delivery.Sent) },
    // The supplier could not get the answer, but somebody gave it.
    { answer_summary: said(Status.Accepted, Delivery.NotSupported) }, { answer_summary: said(Status.Accepted, Delivery.NotPeppol) }]) {
    assert.deepEqual(await compare(rows(changes)), { account: null, vouched: { since: since("9") } }, JSON.stringify(changes));
  }
  // With approvals too, also when nobody ever presses Approve.
  for (const provider_approval of [Unspecified, Pending]) for (const warnings of [[], [providerWarning(1)]]) {
    const item = receipt({ id: "90", provider_approval, warnings });
    const written = async (...ids: string[]) => (await compare([...ids.map(id => earlier(id, [NEW], { provider_approval })), earlier("4", [OLD], { provider_approval })],
      { 2026: Object.fromEntries([...ids, "4"].map(id => [id, bill])) }, item))!;
    for (const ids of [["9"], ["9", "8"]]) {
      const { account, vouched } = await written(...ids);
      assert.deepEqual([vouched, account?.before?.number, account?.since], [null, "INV-4", since(ids.at(-1)!)]);
      assert.ok(prepareApproval(item, undefined, { account, details: null }, { verified: false }).missing);
    }
    // Then the warning ends, or nobody would read it any more. Only the tick is still left to the person.
    const found = await written("9", "8", "7");
    assert.deepEqual(found, { account: null, vouched: { since: since("7"), unseen: true } });
    assert.equal(prepareApproval(item, undefined, { account: found.account, details: null }, { verified: false }).missing, undefined);
    assert.equal(prepareRejection(item, undefined, found.account, { tell: true, text: "" }).subject, null);
    assert.equal(doubtOf(warnings, found), Doubt.Some);
  }
  // A message that never left and one that says something else accept nothing.
  for (const answer_summary of [said(Status.Accepted, Delivery.Failed), said(Status.Received, Delivery.Sent)]) assert.ok((await compare(rows({ answer_summary })))!.account);
});

test("an invoice with a changed account that was only written never sets the tick on the next one", async t => {
  const { compare } = world(t);
  const item = receipt({ id: "90" });
  const waits = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) => earlier(id, ibans, { provider_approval: Pending, ...changes });
  const cheat = waits("9", [NEW]);
  for (const [rows, tables, account] of [
    // Written on the page Connect tables, which does not show that the account changed.
    [[cheat, waits("5", [OLD])], { 9: bill, 5: bill }, { ibans: [NEW], before: old, since: since("9") }],
    // A real invoice came in between.
    [[waits("10", [OLD]), cheat, waits("5", [OLD])], { 9: bill, 5: bill }, { ibans: [NEW], before: old, since: since("9") }],
    [[earlier("10", [OLD], { provider_approval: Approved }), cheat], { 9: bill }, { ibans: [NEW], before: { ...old, number: "INV-10" } }],
    // Only the postman knew the earlier account, and its warning came after the first one was written.
    [[waits("9", [NEW], { warnings: [providerWarning(1)] })], { 9: bill }, { ibans: [NEW], since: since("9") }],
  ] as const) {
    const found = (await compare([...rows], { 2026: tables }, item))!;
    assert.deepEqual(found, { vouched: null, account });
    assert.equal(doubtOf([], found), Doubt.Account);
  }
  // Many of them at once change nothing, only a person who approved one does.
  const many = ["9", "8", "7", "6"].map(id => waits(id, [NEW]));
  const found = async (rows: ReceivedDocument[]) => (await compare([...rows, waits("5", [OLD])], { 2026: Object.fromEntries(["9", "8", "7", "6", "5"].map(id => [id, bill])) }, item))!;
  assert.equal(isTicked(doubtOf([], await found(many)), undefined), false);
  assert.equal(isTicked(doubtOf([], await found([...many.slice(0, 3), waits("6", [NEW], { provider_approval: Approved })])), undefined), true);
  // Nothing ever changed, so there was nothing to see.
  assert.equal(isTicked(doubtOf([], (await compare([[cheat], [waits("5", [NEW])]], { 2026: { 9: bill } }, item))!), undefined), true);
});

test("a supplier who changed the bank two years ago is not warned of any more", async t => {
  const { compare, asked } = world(t);
  // Two invoices a month. Those of this year are in its tables, the older ones in the tables of their years.
  const paid = Array.from({ length: 48 }, (_, index) => String(80 - index));
  const inTables = {
    2026: Object.fromEntries(paid.map((id, index) => [id, index < 2 ? {} : index < 24 ? bill : { taken_by: "2025" }])), 2025: Object.fromEntries(paid.slice(24).map(id => [id, bill])),
  };
  const rows = [...paid.map(id => earlier(id, [NEW])), earlier("5", [OLD]), earlier("4", [OLD])];
  const quiet = { account: null, vouched: { unseen: true } };
  assert.deepEqual(await compare(rows, inTables), quiet);
  assert.deepEqual(asked, { inbox: [["senderId", "", "90"]], sources: [["2026", [80, 79, 78, 77, 76]]], lists: [] });
  // In January everything is still in the tables of the last year.
  const january = { 2026: Object.fromEntries(paid.map(id => [id, { taken_by: "2025" }])), 2025: Object.fromEntries(paid.map(id => [id, bill])) };
  assert.deepEqual(await compare(rows, january), quiet);
  assert.deepEqual([asked.sources.map(([year]) => year), asked.lists], [["2026", "2025"], ["2025"]]);
});

test("a rejected invoice never vouches for its account, also when it is written in the own tables", async t => {
  const { compare } = world(t);
  const inTables = { 2026: { 9: bill, 5: bill } };
  for (const changes of [{ provider_approval: Rejected }, { answer_summary: said(Status.Rejected, Delivery.Sent) }, { warnings: [{ kind: { RejectedDocument: {} } }] }] as Partial<ReceivedDocument>[]) {
    // The supplier's own invoices are paid from the tables, whether somebody presses Approve or not.
    for (const provider_approval of [Unspecified, Pending]) {
      assert.deepEqual(await compare([earlier("9", [NEW], changes), earlier("5", [OLD], { provider_approval })], inTables), { vouched: null, account: { ibans: [NEW], before: old } });
    }
  }
});

test("while the own tables can not be read nothing vouches and the page says why it still asks", async t => {
  const { compare } = world(t);
  const rows = [earlier("9", [NEW]), earlier("5", [OLD])];
  const item = receipt({ id: "90", provider_approval: Unspecified });
  const why = async (year: YearTables | undefined, inTables: Parameters<typeof compare>[1] = {}) => {
    const { account, vouched } = (await compare(rows, inTables, item, year))!;
    assert.deepEqual([vouched, account?.before, account?.since], [null, old, since("9")]);
    return account!.unknown;
  };
  assert.deepEqual(await why(tablesOf("2026", { enabled: false })), { why: "off", year: "2026" });
  assert.deepEqual(await why(tablesOf("", { enabled: false })), { why: "year", year: "" });
  // Without the right to the tables the connection is not there either.
  assert.deepEqual(await why(tablesOf("2026", { enabled: true, connections: [] })), { why: "setup", year: "2026" });
  assert.deepEqual(await why(tablesOf("2026", { enabled: true, error: "The server is gone" })), { why: "failed", year: "2026", error: "The server is gone" });
  assert.deepEqual(await why(here, { 2026: new Error("The server is gone") }), { why: "failed", year: "2026", error: "The server is gone" });
  const taken = { 2026: { 9: { taken_by: "2025" } } };
  assert.deepEqual(await why(here, { ...taken, 2025: new Error("No access") }), { why: "failed", year: "2025", error: "No access" });
  assert.deepEqual(await why(here, taken), { why: "setup", year: "2025" });
  // They could be read and the invoice is not there.
  assert.equal(await why(here), undefined);
  // The first invoice with the new account needs no excuse.
  assert.deepEqual((await compare([earlier("5", [OLD])], {}, item, tablesOf("2026", { enabled: false })))!.account, { ibans: [NEW], before: old });
  // Another year may still be on its way. Then nothing is claimed.
  assert.equal(tablesOf("2026", { enabled: true }), undefined);
  assert.equal(tablesOf("2026", {}), undefined);
});

test("until the tables of the year are known only an approval settles the account", async t => {
  const { compare } = world(t);
  const item = receipt({ id: "90" });
  const own = async (rows: ReceivedDocument[]) => { await compare(rows, {}, item); return compareAccount(item, earlierInvoices("global", item)); };
  assert.equal(await own([earlier("9", [NEW]), earlier("5", [OLD])]), undefined);
  assert.deepEqual(await own([earlier("9", [NEW], { provider_approval: Approved })]), settled);
  // Nobody has to wait for them when nothing differs.
  assert.deepEqual(await own([earlier("9", [NEW])]), same);
});

test("what was left out or followed by itself is not written by a person", async t => {
  const { compare } = world(t);
  const rows = [earlier("9", [NEW]), earlier("5", [OLD])];
  const change = { vouched: null, account: { ibans: [NEW], before: old, since: since("9") } };
  // The server names the other year also when the invoice was left out there.
  for (const inTables of [{ 2026: { 9: { left_out: 3 } } }, { 2026: { 9: { taken_by: "2025" } }, 2025: { 9: { left_out: 3 } } }, { 2026: { 9: { linked: 1 } } }]) {
    assert.deepEqual(await compare(rows, inTables), change);
  }
  // Without a record for the invoice itself its lines are all there is.
  const lines = connection("2026", { groups: [{ key: "line", label: "", each: back, targets: [], main: "line", link_back: back, can_leave_out: false }] });
  const three = ["9", "8", "7"];
  assert.ok((await compare([...three.map(id => earlier(id, [NEW])), earlier("5", [OLD])], { 2026: Object.fromEntries(three.map(id => [id, { linked: 1 }])) }, undefined, { year: "2026", connections: [lines] }))!.vouched);
  assert.deepEqual([connection("2026"), connection("2026", { follow: true }), connection("2026", { source: table(9, "received_invoices") })].map(takesReceived), [true, false, false]);
});

test("nothing is read twice for one invoice", async t => {
  const { compare, asked } = world(t);
  const rows = [[earlier("9", [NEW]), earlier("8", [NEW])], [earlier("5", [OLD])]];
  const item = receipt({ id: "90" });
  await compare(rows);
  const inbox = earlierInvoices("global", item), tables = ownTables(here);
  Object.assign(asked, { inbox: [], sources: [] });
  const first = compareAccount(item, inbox, tables);
  // The postman warns while the first comparison still runs, and later once more.
  const warned = { ...item, warnings: [providerWarning(1)] };
  const change = { vouched: null, account: { ibans: [NEW], before: old, since: since("8") } };
  assert.deepEqual(await Promise.all([first, compareAccount(warned, inbox, tables), first.then(() => compareAccount(warned, inbox, tables))]), [change, change, change]);
  assert.deepEqual(asked.inbox.map(([, , before]) => before), ["90", "8"]);
  assert.deepEqual(asked.sources, [["2026", [9, 8]], ["2026", [5]]]);
});

test("a large inbox is asked about the newest invoices first and only as far as needed", async t => {
  const { compare, asked } = world(t);
  const page = (from: number, iban = NEW) => Array.from({ length: 10 }, (_, index) => earlier(String(from - index), [iban]));
  // The account never changed and the newest ones are written.
  assert.deepEqual(await compare([page(80), page(70), page(60)], { 2026: { 79: bill } }), settled);
  assert.deepEqual([asked.inbox.length, asked.sources], [1, [["2026", [80, 79, 78, 77, 76]]]]);
  // One page where everything is the same needs no tables at all.
  assert.deepEqual(await compare(page(80)), same);
  assert.deepEqual([asked.inbox.length, asked.sources.length], [1, 0]);
  // Old invoices vouch too, for a supplier with two accounts.
  assert.deepEqual(await compare([page(80, OLD), page(70)], { 2026: { 63: bill, 62: bill, 61: bill } }), { account: null, vouched: { unseen: true } });
  // The search ends after five pages.
  assert.ok((await compare([80, 70, 60, 50, 40, 30].map(from => page(from, OLD))))!.account);
  assert.equal(asked.inbox.length, 5);
});

test("the first invoices with an accepted account say since when it is used, later ones do not", async t => {
  const { compare } = world(t);
  const rows = (count: number) => [...Array.from({ length: count }, (_, index) => earlier(String(20 - index), [NEW], { provider_approval: Approved })), earlier("5", [OLD]), earlier("4", [OLD])];
  assert.deepEqual((await compare(rows(1)))!.vouched, { since: since("20") });
  assert.deepEqual((await compare(rows(3)))!.vouched, { since: since("18") });
  assert.deepEqual((await compare(rows(4)))!.vouched, {});
  // The supplier uses both accounts in turns, so nothing is new.
  assert.deepEqual((await compare([...rows(1), earlier("3", [NEW])]))!.vouched, {});
  // The postman still warns, so the page says which invoice was accepted.
  assert.deepEqual((await compare(rows(9), {}, receipt({ id: "90", warnings: [providerWarning(1)] })))!.vouched, { since: since("20") });
});

test("the account until now comes from the newest invoice of the same supplier somebody accepted, or that nobody had doubts about", async t => {
  const { compare, asked } = world(t);
  const accepted = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) => earlier(id, ibans, { provider_approval: Approved, ...changes });
  const warned = receipt({ id: "90", warnings: [providerWarning(1, "…5671, …7541")] });
  const change = { vouched: null, account: { ibans: [NEW], before: old } };
  // Ours differ, although the postman has said nothing yet.
  assert.deepEqual(await compare([accepted("5", [OLD])]), change);
  assert.deepEqual(asked.inbox, [["senderId", "", "90"]]);
  assert.deepEqual(await compare([accepted("5", ["sk31 1200 0000 1987 4263 7541"])]), settled);
  // These prove nothing about the account.
  const doubtful = [accepted("9", [OLD], { provider_approval: Rejected }), earlier("8", [OLD], { provider_approval: Pending }), earlier("7", [OLD], { warnings: [providerWarning(1)] }),
    accepted("6", [OLD], { sender_participant_id: "other" }), accepted("5", [OLD], { supplier_name: "Southwind" }), accepted("4", []),
    // On a document we issued for the supplier the account is ours.
    accepted("3", [OLD], { kind: 3 })];
  assert.deepEqual(await compare(doubtful), same);
  assert.deepEqual(await compare(doubtful, {}, warned), { vouched: null, account: { ibans: [NEW] } });
  // One that is written does, although it still waits for the approval.
  assert.equal((await compare(doubtful, { 2026: { 8: bill } }))!.account?.before?.number, "INV-8");
  // Somebody else's invoice nobody looked at does not take the place of an accepted one.
  assert.deepEqual(await compare([earlier("9", ["SK99"]), earlier("5", [OLD])], { 2026: { 5: bill } }), change);
  // It can also stand on the next page.
  assert.deepEqual(await compare([[accepted("9", ["SK98"])], [accepted("8", [NEW])]]), settled);
  // The same supplier written in another way.
  const written = async (supplier_name: string) => (await compare([accepted("5", [OLD], { supplier_name })], {}, receipt({ id: "90", supplier_name: "Železiarne, s. r. o." })))!.account;
  assert.deepEqual([(await written("ZELEZIARNE s.r.o."))?.before?.number, await written("Železiarne Plus s.r.o.")], ["INV-5", null]);
  // Every account of the invoice needs its own.
  const two = receipt({ id: "90", ibans: [NEW, OLD] });
  assert.deepEqual((await compare([accepted("5", [OLD])], {}, two))!.account, { ibans: [NEW, OLD], before: old });
  assert.deepEqual(await compare([accepted("6", [NEW]), accepted("5", [OLD])], {}, two), settled);
  // Nothing is asked where nothing can be found.
  assert.deepEqual(await compare([], {}, receipt({ kind: 3, warnings: warned.warnings })), same);
  assert.deepEqual(await compare([], {}, receipt({ ibans: [] })), same);
  assert.deepEqual(asked.inbox, []);
});

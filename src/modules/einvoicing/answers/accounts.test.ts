import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import { checklist, providerWarning, receipt } from "../received/testDocument.ts";
import type { Entry } from "./model";

const { Delivery, Status } = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { compareAccount, earlierInvoices } = loadSource("modules/einvoicing/answers/accounts") as typeof import("./accounts");
const { prepareApproval, prepareRejection } = loadSource("modules/einvoicing/answers/decisions") as typeof import("./decisions");
const { einvoicingApi } = loadSource("modules/einvoicing/api") as typeof import("../api");

const OLD = "SK02 1200 0000 0098 7654 5671";
const NEW = "SK3112000000198742637541";
const [Unspecified, Pending, Approved] = [0, 1, 2] as const;
const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"]): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null, retry_after_seconds: null, from_postman: false, decision_only: false,
});
const said = (status: Entry["answer"]["status"], delivery: Entry["delivery"]) => ({ environment: 2, latest: entry(status, delivery), answer_by: "" }) as const;
/** An earlier invoice that nobody linked and nobody decided about. */
const earlier = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) =>
  receipt({ id, record_id: id, ibans, document_id: `INV-${id}`, issue_date: "2026-11-01", provider_approval: Unspecified, checklist: checklist(0, 3), ...changes });
/** The same one linked in the own tables, by hand or by the program. */
const linked = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) => earlier(id, ibans, { checklist: checklist(3, 3), ...changes });
const old = { ibans: [OLD], number: "INV-5", date: "2026-11-01" };
const since = (id: string) => ({ number: `INV-${id}`, date: "2026-11-01" });

/** Our own inbox, page by page. */
function world(t: TestContext) {
  let pages: ReceivedDocument[][] = [];
  const asked: string[][] = [];
  t.mock.method(einvoicingApi, "einvoicingReceived", async (query: { text: string; channel: string; before_id: string; year: string }) => {
    asked.push([query.text, query.channel, query.before_id, query.year]);
    const index = pages.findIndex((_, at) => query.before_id === (at ? pages[at - 1].at(-1)!.id : "90"));
    return { documents: pages[index] ?? [], next_before_id: index >= 0 && index < pages.length - 1 ? pages[index].at(-1)!.id : "0", problem: null, counts: null };
  });
  return {
    asked,
    /** Everything is read anew, as on a page that was just opened. */
    async compare(rows: ReceivedDocument[] | ReceivedDocument[][], item = receipt({ id: "90", provider_approval: Unspecified })) {
      pages = (Array.isArray(rows[0]) ? rows : [rows]) as ReceivedDocument[][];
      asked.length = 0;
      return compareAccount(item, earlierInvoices("global", "2026", item));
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
    const found = await compare([earlier("9", [NEW], { provider_approval, warnings }), linked("5", [OLD], { provider_approval })], item);
    assert.deepEqual(found, { vouched: null, account: { ibans: [NEW], before: old, since: since("9") } });
    // So the tick is required and the reason stands there.
    const approval = (verified: boolean) => prepareApproval(item, undefined, { account: found.account, details: null }, { verified });
    assert.ok(approval(false).missing && !approval(true).missing);
    assert.equal(prepareRejection(item, undefined, found.account, { tell: true, text: "" }).subject, "iban");
  }
});

test("an earlier invoice vouches for its account once a person approved it, and only several ones that are just written", async t => {
  const { compare } = world(t);
  const rows = (changes: Partial<ReceivedDocument> = {}) => [earlier("9", [NEW], changes), ...["4", "3", "2", "1"].map(id => earlier(id, [OLD]))];
  for (const changes of [{ checklist: checklist(0, 3, 2) }, { provider_approval: Approved }, { answer_summary: said(Status.Accepted, Delivery.Sent) }, { answer_summary: said(Status.Paid, Delivery.Sent) },
    // The supplier could not get the answer, but somebody gave it.
    { answer_summary: said(Status.Accepted, Delivery.NotSupported) }, { answer_summary: said(Status.Accepted, Delivery.NotPeppol) }]) {
    assert.deepEqual(await compare(rows(changes)), { account: null, vouched: { since: since("9") } }, JSON.stringify(changes));
  }
  // With approvals too, also when nobody ever presses Approve.
  for (const provider_approval of [Unspecified, Pending]) for (const warnings of [[], [providerWarning(1)]]) {
    const item = receipt({ id: "90", provider_approval, warnings });
    const written = (...ids: string[]) => compare([...ids.map(id => linked(id, [NEW], { provider_approval })), linked("4", [OLD], { provider_approval })], item);
    for (const ids of [["9"], ["9", "8"]]) {
      const { account, vouched } = await written(...ids);
      assert.deepEqual([vouched, account?.before?.number, account?.since], [null, "INV-4", since(ids.at(-1)!)]);
      assert.ok(prepareApproval(item, undefined, { account, details: null }, { verified: false }).missing);
    }
    // Then the warning ends, or nobody would read it any more.
    const found = await written("9", "8", "7");
    assert.deepEqual(found, { account: null, vouched: { since: since("7"), unseen: true } });
    assert.equal(prepareApproval(item, undefined, { account: found.account, details: null }, { verified: false }).missing, undefined);
    assert.equal(prepareRejection(item, undefined, found.account, { tell: true, text: "" }).subject, null);
  }
  // A message that never left and one that says something else accept nothing.
  for (const answer_summary of [said(Status.Accepted, Delivery.Failed), said(Status.Received, Delivery.Sent)]) assert.ok((await compare(rows({ answer_summary }))).account);
});

test("an invoice with a changed account that was only linked never vouches for the next one", async t => {
  const { compare } = world(t);
  const item = receipt({ id: "90" });
  const cheat = linked("9", [NEW], { provider_approval: Pending });
  for (const [rows, account] of [
    [[cheat, linked("5", [OLD])], { ibans: [NEW], before: old, since: since("9") }],
    // A real invoice came in between.
    [[earlier("10", [OLD], { provider_approval: Pending }), cheat, linked("5", [OLD])], { ibans: [NEW], before: old, since: since("9") }],
    [[earlier("10", [OLD], { checklist: checklist(0, 3, 2) }), cheat], { ibans: [NEW], before: { ...old, number: "INV-10" } }],
    // Only the postman knew the earlier account, and its warning came after the first one was linked.
    [[linked("9", [NEW], { warnings: [providerWarning(1)] })], { ibans: [NEW], since: since("9") }],
  ] as const) assert.deepEqual(await compare([...rows], item), { vouched: null, account });
});

test("a supplier who changed the bank two years ago is not warned of any more", async t => {
  const { compare, asked } = world(t);
  // Two invoices a month. The newest ones are not linked yet.
  const paid = Array.from({ length: 48 }, (_, index) => (index < 2 ? earlier : linked)(String(80 - index), [NEW]));
  assert.deepEqual(await compare([...paid, linked("5", [OLD]), linked("4", [OLD])]), { account: null, vouched: { unseen: true } });
  // The links are read together with the invoices, so nothing else is asked.
  assert.deepEqual(asked, [["senderId", "", "90", "2026"]]);
});

test("a rejected invoice never vouches for its account, also when it is linked in the own tables", async t => {
  const { compare } = world(t);
  for (const provider_approval of [Unspecified, Pending]) {
    assert.deepEqual(await compare([earlier("9", [NEW], { checklist: checklist(3, 3, 3) }), linked("5", [OLD], { provider_approval })]), { vouched: null, account: { ibans: [NEW], before: old } });
  }
});

test("nothing is read twice for one invoice", async t => {
  const { compare, asked } = world(t);
  const rows = [[earlier("9", [NEW]), earlier("8", [NEW])], [earlier("5", [OLD])]];
  const item = receipt({ id: "90" });
  await compare(rows);
  const inbox = earlierInvoices("global", "2026", item);
  asked.length = 0;
  const first = compareAccount(item, inbox);
  // The postman warns while the first comparison still runs, and later once more.
  const warned = { ...item, warnings: [providerWarning(1)] };
  const change = { vouched: null, account: { ibans: [NEW], before: old, since: since("8") } };
  assert.deepEqual(await Promise.all([first, compareAccount(warned, inbox), first.then(() => compareAccount(warned, inbox))]), [change, change, change]);
  assert.deepEqual(asked.map(([, , before]) => before), ["90", "8"]);
});

test("a large inbox is read only as far as needed", async t => {
  const { compare, asked } = world(t);
  const page = (from: number, iban = NEW, taken: string[] = []) => Array.from({ length: 10 }, (_, index) => String(from - index)).map(id => (taken.includes(id) ? linked : earlier)(id, [iban]));
  // The account never changed and one of the newest is linked.
  assert.deepEqual(await compare([page(80, NEW, ["79"]), page(70), page(60)]), settled);
  assert.equal(asked.length, 1);
  assert.deepEqual(await compare(page(80)), same);
  // Old invoices vouch too, for a supplier with two accounts.
  assert.deepEqual(await compare([page(80, OLD), page(70, NEW, ["63", "62", "61"])]), { account: null, vouched: { unseen: true } });
  // The search ends after five pages.
  assert.ok((await compare([80, 70, 60, 50, 40, 30].map(from => page(from, OLD)))).account);
  assert.equal(asked.length, 5);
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
  assert.deepEqual((await compare(rows(9), receipt({ id: "90", warnings: [providerWarning(1)] })))!.vouched, { since: since("20") });
});

test("the account until now comes from the newest invoice of the same supplier somebody accepted, or that nobody had doubts about", async t => {
  const { compare, asked } = world(t);
  const accepted = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) => earlier(id, ibans, { provider_approval: Approved, ...changes });
  const warned = receipt({ id: "90", warnings: [providerWarning(1, "…5671, …7541")] });
  const change = { vouched: null, account: { ibans: [NEW], before: old } };
  // Ours differ, although the postman has said nothing yet.
  assert.deepEqual(await compare([accepted("5", [OLD])]), change);
  assert.deepEqual(asked, [["senderId", "", "90", "2026"]]);
  assert.deepEqual(await compare([accepted("5", ["sk31 1200 0000 1987 4263 7541"])]), settled);
  // These prove nothing about the account.
  const doubtful = [accepted("9", [OLD], { checklist: checklist(3, 3, 3) }), earlier("8", [OLD], { provider_approval: Pending }), earlier("7", [OLD], { warnings: [providerWarning(1)] }),
    accepted("6", [OLD], { sender_participant_id: "other" }), accepted("5", [OLD], { supplier_name: "Southwind" }), accepted("4", []),
    // On a document we issued for the supplier the account is ours.
    accepted("3", [OLD], { kind: 3 })];
  assert.deepEqual(await compare(doubtful), same);
  assert.deepEqual(await compare(doubtful, warned), { vouched: null, account: { ibans: [NEW] } });
  // One that is linked does, although it still waits for the approval.
  assert.equal((await compare(doubtful.map(row => row.id === "8" ? { ...row, checklist: checklist(3, 3) } : row))).account?.before?.number, "INV-8");
  // Somebody else's invoice nobody looked at does not take the place of an accepted one.
  assert.deepEqual(await compare([earlier("9", ["SK99"]), linked("5", [OLD])]), change);
  // It can also stand on the next page.
  assert.deepEqual(await compare([[accepted("9", ["SK98"])], [accepted("8", [NEW])]]), settled);
  // The same supplier written in another way.
  const written = async (supplier_name: string) => (await compare([accepted("5", [OLD], { supplier_name })], receipt({ id: "90", supplier_name: "Železiarne, s. r. o." })))!.account;
  assert.deepEqual([(await written("ZELEZIARNE s.r.o."))?.before?.number, await written("Železiarne Plus s.r.o.")], ["INV-5", null]);
  // Every account of the invoice needs its own.
  const two = receipt({ id: "90", ibans: [NEW, OLD] });
  assert.deepEqual((await compare([accepted("5", [OLD])], two)).account, { ibans: [NEW, OLD], before: old });
  assert.deepEqual(await compare([accepted("6", [NEW]), accepted("5", [OLD])], two), settled);
  // Nothing is asked where nothing can be found.
  assert.deepEqual(await compare([], receipt({ kind: 3, warnings: warned.warnings })), same);
  assert.deepEqual(await compare([], receipt({ ibans: [] })), same);
  assert.deepEqual(asked, []);
});

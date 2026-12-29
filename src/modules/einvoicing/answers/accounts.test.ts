import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedDocument } from "../api";
import { checklist, providerWarning, receipt } from "../received/testDocument.ts";

const { compareAccount, invoicesOf, othersChanged, supplierInvoices } = loadSource("modules/einvoicing/answers/accounts") as typeof import("./accounts");
const { prepareApproval, prepareRejection } = loadSource("modules/einvoicing/answers/decisions") as typeof import("./decisions");
const { einvoicingApi } = loadSource("modules/einvoicing/api") as typeof import("../api");

const OLD = "SK02 1200 0000 0098 7654 5671";
const NEW = "SK3112000000198742637541";
/** An earlier invoice that nobody linked and nobody decided about. */
const earlier = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) =>
  receipt({ id, record_id: id, ibans, document_id: `INV-${id}`, issue_date: "2026-11-01", provider_approval: 0, checklist: checklist(0, 3), ...changes });
/** Everything of it is linked or marked as not needed. */
const written = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) => earlier(id, ibans, { checklist: checklist(3, 3), ...changes });
/** Approved without a word about the account, here or at iPoštár. */
const approved = (id: string, ibans: string[], changes: Partial<ReceivedDocument> = {}) => earlier(id, ibans, { checklist: checklist(3, 3, 2), ...changes });
/** Approved with the tick that the account was verified. */
const ticked = (id: string, ibans: string[], verified = ibans) => approved(id, ibans, { checklist: checklist(0, 3, 2, { decision: { ...checklist(0, 3, 2).decision!, verified_ibans: verified } }) });
const rejected = (id: string, ibans: string[]) => earlier(id, ibans, { checklist: checklist(3, 3, 3) });
const old = { ibans: [OLD], number: "INV-5", date: "2026-11-01" };
const since = (id: string) => ({ number: `INV-${id}`, date: "2026-11-01" });
const changed = (more: object = {}) => ({ account: { ibans: [NEW], before: old, ...more } });
const same = { account: null };
const compare = (rows: ReceivedDocument[], item = receipt({ id: "90" })) => compareAccount(item, rows);

test("a changed account stays changed whatever is linked, marked or approved without the tick", () => {
  // Three later invoices with the new account, as many as anybody likes.
  for (const kind of [earlier, written, approved]) for (const ids of [["9"], ["9", "8", "7"], Array.from({ length: 60 }, (_, index) => String(80 - index))]) {
    assert.deepEqual(compare([...ids.map(id => kind(id, [NEW])), approved("5", [OLD])]), changed({ since: since(ids.at(-1)!) }), `${kind.name} ${ids.length}`);
  }
  // Nor does it depend on what became of the earlier invoice.
  for (const before of [earlier, written, approved]) assert.deepEqual(compare([before("5", [OLD])]), changed());
  // So the tick is required and the reason of a rejection stands there.
  const { account } = compare([written("9", [NEW]), written("8", [NEW]), written("7", [NEW]), approved("5", [OLD])]);
  const approval = (verified: boolean) => prepareApproval(receipt(), undefined, { account, uncompared: false }, { tell: false, verified });
  assert.ok(approval(false).missing && !approval(true).missing);
  assert.deepEqual(approval(true).request.verifiedIbans, [NEW]);
  assert.equal(prepareRejection(receipt(), undefined, account, { tell: true, text: "" }).subject, "iban");
});

test("one approval with the tick settles it for every invoice, also for the older ones", () => {
  assert.deepEqual(compare([ticked("9", [NEW]), approved("5", [OLD])]), { account: null, since: since("9") });
  // The person began with the newest one.
  assert.deepEqual(compare([ticked("95", [NEW]), approved("5", [OLD])]), same);
  // The invoice itself, when somebody opens it again.
  assert.deepEqual(compare([approved("5", [OLD])], ticked("90", [NEW])), same);
  assert.deepEqual(compare([approved("5", [OLD])], approved("90", [NEW])), changed());
  // Written in another way, and only for the account that was verified.
  assert.deepEqual(compare([ticked("9", [NEW], ["sk31 1200 0000 1987 4263 7541"]), approved("5", [OLD])]), { account: null, since: since("9") });
  assert.ok(compare([ticked("9", ["SK99"]), approved("5", [OLD])]).account);
  // The decision was changed afterwards.
  assert.ok(compare([rejected("9", [NEW]), approved("5", [OLD])]).account);
  // Every account of the invoice needs its own.
  const two = receipt({ id: "90", ibans: [NEW, OLD] });
  assert.deepEqual(compare([approved("5", [OLD])], two).account, { ibans: [NEW, OLD], before: old });
  assert.deepEqual(compare([ticked("9", [NEW]), approved("5", [OLD])], two), { account: null });
});

test("a tick that was taken back settles nothing any more, although the invoices were read before", async t => {
  // A colleague rejects this very invoice while its page is open. What was read of it still says approved with the tick.
  const rows = [ticked("90", [NEW]), approved("5", [OLD])];
  assert.deepEqual(compare(rows, ticked("90", [NEW])), same);
  for (const now of [rejected("90", [NEW]), earlier("90", [NEW])]) assert.deepEqual(compare(rows, now), changed());
  // They reject the other one that carried the tick.
  const item = receipt({ id: "90" }), others = supplierInvoices("global", item);
  const asked = inbox(t, [ticked("9", [NEW]), approved("5", [OLD])]);
  assert.equal(compareAccount(item, await others.read()).account, null);
  await others.read();
  assert.equal(asked.length, 1);
  const again = inbox(t, [rejected("9", [NEW]), approved("5", [OLD])]);
  others.changed();
  assert.deepEqual(compareAccount(item, await others.read()), changed());
  assert.equal(again.length, 1);
});

test("the question about this invoice reads nothing again, and its rejection still brings the tick back", async t => {
  const item = ticked("90", [NEW]), row = (...ids: string[]) => new Map([["e_inbox", new Set(ids)]]);
  assert.ok(!othersChanged(row("90"), item) && !othersChanged(new Map([["Prijem", "all" as const]]), item));
  for (const changes of [row("9"), row("90", "9"), new Map([["e_inbox", "all" as const]]), null]) assert.ok(othersChanged(changes, item));
  // The invoices read before are still used when a colleague rejects this one while the dialog is open.
  const asked = inbox(t, [ticked("90", [NEW]), approved("5", [OLD])]), others = supplierInvoices("global", item);
  assert.equal(compareAccount(item, await others.read()).account, null);
  assert.deepEqual(compareAccount(rejected("90", [NEW]), await others.read()), changed());
  assert.equal(asked.length, 1);
});

test("without a sender or an account only the tick on the invoice itself settles the warning", () => {
  const warned = (row: ReceivedDocument, changes: Partial<ReceivedDocument>) => compare([], { ...row, warnings: [providerWarning(1)], ...changes }).account;
  for (const changes of [{ sender_participant_id: "" }, { ibans: [] }]) {
    assert.ok(warned(earlier("90", [NEW]), changes) && warned(rejected("90", [NEW]), changes));
    assert.equal(warned(ticked("90", [NEW]), changes), null);
  }
  assert.ok(warned(approved("90", [NEW]), { sender_participant_id: "" }));
});

test("a warning of the postman is settled only by the tick too", () => {
  const warned = receipt({ id: "90", warnings: [providerWarning(1)] });
  // Only the postman knows the earlier account.
  assert.deepEqual(compare([], warned), { account: { ibans: [NEW] } });
  for (const kind of [written, approved]) assert.deepEqual(compare([kind("9", [NEW])], warned), { account: { ibans: [NEW], since: since("9") } });
  // It warned of an earlier invoice after somebody had approved that one.
  assert.deepEqual(compare([approved("9", [NEW], { warnings: [providerWarning(1)] })]), { account: { ibans: [NEW], since: since("9") } });
  assert.deepEqual(compare([ticked("9", [NEW])], warned), { account: null, since: since("9") });
});

test("an account that never changed needs no tick", () => {
  assert.deepEqual(compare([]), same);
  for (const kind of [earlier, written, approved]) assert.deepEqual(compare([kind("9", [NEW]), kind("8", ["sk31 1200 0000 1987 4263 7541"])]), same);
  // A supplier who was approved with this account goes back to it after one with another account.
  assert.deepEqual(compare([earlier("9", [OLD]), approved("5", [NEW])]), same);
  assert.deepEqual(compare([ticked("9", [OLD]), approved("5", [NEW])]), same);
  // Nobody ever looked at the first one, so nobody knows which of the two is right.
  assert.equal(compare([earlier("9", [OLD]), earlier("5", [NEW])]).account?.before?.number, "INV-9");
  // On a document we issued for the supplier the account is ours.
  assert.deepEqual(compare([approved("5", [OLD])], receipt({ id: "90", kind: 3, warnings: [providerWarning(1)] })), same);
});

test("the account until now is one somebody settled, or else the newest without a doubt", () => {
  const before = (...rows: ReceivedDocument[]) => compare(rows).account?.before?.number;
  assert.equal(before(earlier("9", ["SK99"]), approved("5", [OLD])), "INV-5");
  assert.equal(before(earlier("9", ["SK99"], { warnings: [providerWarning(1)] }), earlier("5", [OLD])), "INV-5");
  assert.equal(before(earlier("9", ["SK99"]), earlier("5", [OLD])), "INV-9");
  // Better a doubtful one than none.
  assert.equal(before(earlier("5", [OLD], { warnings: [providerWarning(1)] })), "INV-5");
});

test("the first invoices with a verified account say since when it is used, later ones do not", () => {
  const rows = (count: number) => [...Array.from({ length: count }, (_, index) => (index === count - 1 ? ticked : approved)(String(20 - index), [NEW])), approved("5", [OLD]), approved("4", [OLD])];
  assert.deepEqual([1, 3, 4].map(count => compare(rows(count)).since), [since("20"), since("18"), undefined]);
  // The supplier uses both accounts in turns, so nothing is new.
  assert.deepEqual(compare([...rows(1), earlier("3", [NEW])]), same);
  // The postman still warns, so the page says where it was.
  assert.deepEqual(compare(rows(9), receipt({ id: "90", warnings: [providerWarning(1)] })), { account: null, since: since("20") });
});

/** Our own inbox, page by page. */
function inbox(t: TestContext, ...pages: ReceivedDocument[][]) {
  const asked: unknown[][] = [];
  t.mock.method(einvoicingApi, "einvoicingReceived", async (query: { text: string; channel: string; before_id: string; year: string }) => {
    asked.push([query.text, query.channel, query.before_id, query.year]);
    const index = pages.findIndex((_, at) => query.before_id === (at ? pages[at - 1].at(-1)!.id : "0"));
    return { documents: pages[index], next_before_id: index < pages.length - 1 ? pages[index].at(-1)!.id : "0", problem: null, counts: null };
  });
  return asked;
}

test("every invoice of the supplier is read, because a change can lie behind any number of them", async t => {
  const page = (from: number, iban = NEW) => Array.from({ length: 10 }, (_, index) => written(String(from - index), [iban]));
  const item = receipt({ id: "90" }), pages = [80, 70, 60, 50, 40, 30].map(from => page(from));
  const asked = inbox(t, ...pages, [approved("5", [OLD])]);
  assert.deepEqual(compareAccount(item, await invoicesOf("global", item)), changed({ since: since("21") }));
  assert.deepEqual(asked.map(([, , before]) => before), ["0", "71", "61", "51", "41", "31", "21"]);
  // What is linked in which year does not matter.
  assert.deepEqual(asked[0], ["senderId", "", "0", ""]);
});

test("only invoices of the same supplier are compared, and rejected ones never", async t => {
  const others = [rejected("9", [OLD]), approved("6", [OLD], { sender_participant_id: "other" }), approved("5", [OLD], { supplier_name: "Southwind" }), approved("4", []), approved("3", [OLD], { kind: 3 })];
  inbox(t, others);
  assert.deepEqual(await invoicesOf("global", receipt()), []);
  // The same supplier written in another way.
  inbox(t, [approved("5", [OLD], { supplier_name: "ZELEZIARNE s.r.o." }), approved("4", [OLD], { supplier_name: "Železiarne Plus s.r.o." })]);
  assert.deepEqual((await invoicesOf("global", receipt({ supplier_name: "Železiarne, s. r. o." }))).map(({ id }) => id), ["5"]);
  // Nothing is asked where nothing can be found.
  const asked = inbox(t, others);
  for (const item of [receipt({ kind: 3 }), receipt({ ibans: [] }), receipt({ sender_participant_id: "" })]) assert.deepEqual(await invoicesOf("global", item), []);
  assert.deepEqual(asked, []);
});

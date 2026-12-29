import assert from "node:assert/strict";
import test, { beforeEach, type TestContext } from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { ReceivedPage, ReceivedQuery } from "../api";
import { receipt } from "./testDocument.ts";

const { appliedFilter, emptyFilter, hasFilter, keptChannel, nextWaiting, openInbox, openPage, readPage, receivedQuery, showChannel, useInbox, viewCount } =
  loadSource("modules/einvoicing/received/inbox") as typeof import("./inbox");
const { einvoicingApi, InboxView } = loadSource("modules/einvoicing/api") as typeof import("../api");
const { connectApi } = loadSource("modules/connect_tables/api") as typeof import("../../connect_tables/api");

const review = { profile: "2026", connections: ["Purchases", "Credit notes"] };
const inbox = { profile: "global", channel: "", filter: emptyFilter, review };
const page = (ids: string[], next = "0"): ReceivedPage =>
  ({ documents: ids.map(id => receipt({ id, record_id: "1" + id })), next_before_id: next, problem: null, counts: null });
function server(t: TestContext, answer: (query: ReceivedQuery) => ReceivedPage) {
  const asked: ReceivedQuery[] = [];
  t.mock.method(einvoicingApi, "einvoicingReceived", async (query: ReceivedQuery) => { asked.push(query); return answer(query); });
  return asked;
}

/** Every connection still waits for the document, which belongs to `year` when that is another one. */
const belongs = (t: TestContext, year = "") => t.mock.method(connectApi, "sources", async (_profile: string, _connection: string, { ids = [] }: { ids?: number[] }) => ({ next_before: 0,
  sources: ids.map(id => ({ id, display: "", rows: 2, linked: 0, left_out: 0, taken_by: "", records: [], other_year: year ? { profile: year } : null })) }) as never);

beforeEach(() => useInbox.setState(useInbox.getInitialState(), true));

test("the request carries the whole filter and leaves out a date that is still being typed", () => {
  const filter = { text: "  Železiarne ", from: "2026-12-01", to: "2026-12-3" };
  assert.deepEqual(receivedQuery({ ...inbox, channel: "Old", filter }, InboxView.Rejected, "90"), {
    profile_name: "global", channel: "Old", before_id: "90", text: "Železiarne", received_from: "2026-12-01", received_to: "",
    view: InboxView.Rejected, review,
  });
  assert.deepEqual(appliedFilter({ text: " ", from: "2026-02-30", to: "" }), emptyFilter);
  assert.ok(!hasFilter("", { text: " ", from: "28-12-20", to: "" }));
  assert.ok(hasFilter("Old", emptyFilter) && hasFilter("", { ...emptyFilter, to: "2026-12-31" }));
});

test("without a connection nothing can wait for the import, so everything is shown", () => {
  assert.equal(receivedQuery({ ...inbox, review: null }, InboxView.ToImport).view, InboxView.All);
  assert.equal(receivedQuery(inbox, InboxView.ToImport).view, InboxView.ToImport);
});

test("the list opens on what waits for the import and on everything when nothing does", async t => {
  let waiting = page(["5"]);
  const asked = server(t, query => query.view === InboxView.ToImport ? waiting : page(["9", "5"]));
  assert.equal((await openPage(inbox)).view, InboxView.ToImport);
  assert.equal(asked.length, 1);
  waiting = page([]);
  const all = await openPage(inbox);
  assert.deepEqual([all.view, all.page.documents.length], [InboxView.All, 2]);
  asked.length = 0;
  assert.equal((await openPage({ ...inbox, review: null })).view, InboxView.All);
  assert.equal(asked.length, 1);
  assert.equal((await openPage(inbox, InboxView.Rejected)).view, InboxView.Rejected);
});

test("a connection that is gone hides only its own view", async t => {
  const asked = server(t, query => { if (query.review) throw new Error("gone"); return page(["9"]); });
  assert.equal((await readPage(receivedQuery(inbox, InboxView.All))).documents.length, 1);
  assert.equal(asked.at(-1)!.review, null);
  assert.equal((await openPage(inbox)).view, InboxView.All);
  await assert.rejects(readPage(receivedQuery(inbox, InboxView.ToImport)));
});

test("the list goes on where the person left it and otherwise starts anew", () => {
  openInbox("me", "global");
  const filter = { ...emptyFilter, text: "Lipa" };
  useInbox.setState({ filter, view: InboxView.ToApprove, channel: "Old", place: { rows: 80, top: 1200 } });
  assert.equal(keptChannel("me"), "Old");
  openInbox("me", "global");
  assert.deepEqual([useInbox.getState().filter, useInbox.getState().view, useInbox.getState().place], [filter, InboxView.ToApprove, { rows: 80, top: 1200 }]);
  // Another account never sees it.
  assert.equal(keptChannel("other"), "");
  openInbox("other", "global");
  assert.deepEqual([useInbox.getState().filter, useInbox.getState().view, useInbox.getState().channel], [emptyFilter, undefined, ""]);
  // The place is used up when the list opens again.
  useInbox.setState({ filter, place: undefined });
  openInbox("other", "global");
  assert.equal(useInbox.getState().filter, emptyFilter);
});

test("the invoices of one postman are all shown, also when the list opens only then", () => {
  useInbox.setState({ scope: "me", profile: "global", view: InboxView.ToImport, review, filter: { ...emptyFilter, text: "Lipa" } });
  showChannel("me", "global", "Old");
  openInbox("me", "global");
  const { view, channel, filter, review: kept } = useInbox.getState();
  assert.deepEqual({ view, channel, filter, kept }, { view: InboxView.All, channel: "Old", filter: emptyFilter, kept: review });
});

test("the next document to import keeps the filter and comes after the current one", async t => {
  const asked = server(t, () => page(["6", "4"]));
  belongs(t);
  const filter = { ...emptyFilter, text: "Lipa" };
  useInbox.setState({ profile: "global", channel: "Old", filter, review, view: InboxView.All });
  const next = await nextWaiting({ channel: "Old", id: "7" });
  assert.deepEqual([next!.item.id, next!.year], ["6", ""]);
  assert.deepEqual([asked[0].view, asked[0].before_id, asked[0].text, asked[0].channel, asked[0].review], [InboxView.ToImport, "7", "Lipa", "Old", review]);
});

test("in another view the next document is the first one that also waits for the import", async t => {
  const waiting = page(["8", "7"], "7");
  belongs(t);
  waiting.documents[0].provider_approval = 2;
  waiting.documents[1].warnings = [{ kind: { RejectedDocument: {} } }];
  const asked = server(t, query => query.before_id === "9" ? waiting : page(["6", "5"]));
  useInbox.setState({ profile: "global", review, view: InboxView.ToApprove });
  assert.equal((await nextWaiting({ channel: "Old", id: "9" }))!.item.id, "6");
  assert.deepEqual(asked.map(({ view, before_id }) => [view, before_id]), [[InboxView.ToImport, "9"], [InboxView.ToImport, "7"]]);
});

test("the next document opens in the year it belongs to, as from the list", async t => {
  server(t, () => page(["6"]));
  const asked = belongs(t, "2027");
  useInbox.setState({ profile: "global", review, view: InboxView.ToImport });
  assert.equal((await nextWaiting({ channel: "Old", id: "7" }))!.year, "2027");
  assert.deepEqual(asked.mock.calls.map(({ arguments: [profile, name, { ids }] }) => [profile, name, ids]), [["2026", "Purchases", [16]], ["2026", "Credit notes", [16]]]);
  // The invoice is not lost when the year can not be read. The page says itself where it belongs.
  t.mock.method(connectApi, "sources", async () => { throw new Error("gone"); });
  assert.deepEqual([(await nextWaiting({ channel: "Old", id: "7" }))!.item.id, (await nextWaiting({ channel: "Old", id: "7" }))!.year], ["6", ""]);
});

test("without a next document or without a connection there is nothing to go on with", async t => {
  const asked = server(t, () => page([]));
  useInbox.setState({ profile: "global", review, view: InboxView.ToImport });
  assert.equal(await nextWaiting({ channel: "Old", id: "1" }), undefined);
  useInbox.setState({ review: null });
  assert.equal(await nextWaiting({ channel: "Old", id: "1" }), undefined);
  assert.equal(asked.length, 1);
});

test("each view has its own count and a count nobody asked for stays empty", () => {
  const counts = { all: 9, to_approve: 4, rejected: 1, problem: 2, to_import: null };
  assert.deepEqual([InboxView.All, InboxView.ToApprove, InboxView.Rejected, InboxView.Problem, InboxView.ToImport].map(view => viewCount(view, counts)),
    [9, 4, 1, 2, undefined]);
  assert.equal(viewCount(InboxView.ToImport, { ...counts, to_import: 0 }), 0);
  assert.equal(viewCount(InboxView.All, null), undefined);
});

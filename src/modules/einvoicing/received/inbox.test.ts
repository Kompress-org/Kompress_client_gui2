import assert from "node:assert/strict";
import test, { beforeEach, type TestContext } from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { InboxCounts, ReceivedPage, ReceivedQuery } from "../api";
import { checklist, receipt } from "./testDocument.ts";

const { appliedFilter, emptyFilter, hasFilter, hasNoLinks, keptChannel, nextUnfinished, openInbox, openPage, receivedQuery, showChannel, shownView, useInbox, viewCount } =
  loadSource("modules/einvoicing/received/inbox") as typeof import("./inbox");
const { einvoicingApi, InboxView } = loadSource("modules/einvoicing/api") as typeof import("../api");

const inbox = { profile: "global", channel: "", filter: emptyFilter, year: "2026" };
const counts: InboxCounts = { all: 9, not_finished: 0, to_approve: 0, approved: 3, rejected: 1, problem: 2 };
const page = (ids: string[], changes: Partial<InboxCounts> = {}): ReceivedPage =>
  ({ documents: ids.map(id => receipt({ id })), next_before_id: "0", problem: null, counts: { ...counts, ...changes } });
function server(t: TestContext, answer: (query: ReceivedQuery) => ReceivedPage) {
  const asked: ReceivedQuery[] = [];
  t.mock.method(einvoicingApi, "einvoicingReceived", async (query: ReceivedQuery) => { asked.push(query); return answer(query); });
  return asked;
}
beforeEach(() => useInbox.setState(useInbox.getInitialState(), true));

test("the request carries the whole filter and leaves out a date that is still being typed", () => {
  const filter = { text: "  Železiarne ", from: "2026-12-01", to: "2026-12-3" };
  assert.deepEqual(receivedQuery({ ...inbox, channel: "Old", filter }, InboxView.Rejected, "90"), {
    profile_name: "global", channel: "Old", before_id: "90", text: "Železiarne", received_from: "2026-12-01", received_to: "", view: InboxView.Rejected, year: "2026",
  });
  assert.deepEqual(appliedFilter({ text: " ", from: "2026-02-30", to: "" }), emptyFilter);
  assert.ok(!hasFilter("", { text: " ", from: "28-12-20", to: "" }));
  assert.ok(hasFilter("Old", emptyFilter) && hasFilter("", { ...emptyFilter, to: "2026-12-31" }));
});

test("without a year nobody can tell what is missing, so everything is shown", () => {
  for (const view of [InboxView.NotFinished, InboxView.ToApprove]) assert.equal(shownView(view, ""), InboxView.All);
  for (const view of [InboxView.Approved, InboxView.Rejected, InboxView.Problem]) assert.equal(shownView(view, ""), view);
  assert.equal(shownView(InboxView.NotFinished, "2026"), InboxView.NotFinished);
});

test("the list opens on what is not finished, then on what waits for a decision, then on everything", async t => {
  const has = new Set<number>([InboxView.NotFinished, InboxView.ToApprove, InboxView.All]);
  const asked = server(t, ({ view }) => page(has.has(view) ? ["5"] : [], { to_approve: has.has(InboxView.ToApprove) ? 1 : 0 }));
  assert.equal((await openPage(inbox)).view, InboxView.NotFinished);
  assert.equal(asked.length, 1);
  has.delete(InboxView.NotFinished);
  assert.equal((await openPage(inbox)).view, InboxView.ToApprove);
  has.delete(InboxView.ToApprove);
  assert.equal((await openPage(inbox)).view, InboxView.All);
  asked.length = 0;
  assert.equal((await openPage({ ...inbox, year: "" })).view, InboxView.All);
  assert.equal((await openPage(inbox, InboxView.Rejected)).view, InboxView.Rejected);
  assert.equal(asked.length, 2);
});

test("a year without a column for received invoices is told from one where everything is done", async t => {
  const year = (...documents: ReturnType<typeof receipt>[]) => { const asked = server(t, () => ({ ...page([]), documents })); return { asked, none: () => hasNoLinks(inbox) }; };
  const empty = year(receipt({ checklist: checklist(0, 0, 2) }));
  assert.equal(await empty.none(), true);
  // The filter of the list and the postman do not matter for it.
  assert.deepEqual([empty.asked[0].view, empty.asked[0].text, empty.asked[0].year], [InboxView.All, "", "2026"]);
  assert.equal(await year(receipt({ checklist: checklist(4, 4, 2) })).none(), false);
  // What did not arrive whole has no items in any year.
  for (const problem of [{ not_fetched: true }, { settled: false }, { import_error: "Unknown currency" }, { record_id: null }]) assert.equal(await year(receipt({ ...problem, checklist: checklist(0, 0) })).none(), false);
  const asked = server(t, () => page(["5"]));
  assert.equal(await hasNoLinks({ ...inbox, year: "" }), false);
  assert.equal(asked.length, 0);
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
  useInbox.setState({ scope: "me", profile: "global", view: InboxView.NotFinished, filter: { ...emptyFilter, text: "Lipa" } });
  showChannel("me", "global", "Old");
  openInbox("me", "global");
  const { view, channel, filter } = useInbox.getState();
  assert.deepEqual({ view, channel, filter }, { view: InboxView.All, channel: "Old", filter: emptyFilter });
});

test("the next one that is not finished keeps the filter of the list, whatever view it shows", async t => {
  const asked = server(t, () => page(["6", "4"]));
  useInbox.setState({ profile: "global", channel: "Old", filter: { ...emptyFilter, text: "Lipa" }, view: InboxView.Approved });
  assert.equal((await nextUnfinished("global", "2026", { channel: "Old", id: "7" }))!.id, "6");
  assert.deepEqual(asked.map(({ view, before_id, text, channel, year }) => [view, before_id, text, channel, year]), [[InboxView.NotFinished, "7", "Lipa", "Old", "2026"]]);
});

test("after the last one it goes on from the top and never offers the same invoice", async t => {
  let newer = ["9", "7"];
  const asked = server(t, ({ before_id }) => page(before_id === "0" ? newer : []));
  assert.equal((await nextUnfinished("global", "2026", { channel: "", id: "7" }))!.id, "9");
  assert.deepEqual(asked.map(({ before_id }) => before_id), ["7", "0"]);
  newer = ["7"];
  assert.equal(await nextUnfinished("global", "2026", { channel: "", id: "7" }), undefined);
  asked.length = 0;
  assert.equal(await nextUnfinished("global", "", { channel: "", id: "7" }), undefined);
  assert.equal(asked.length, 0);
});

test("each view has its own count and a count nobody can know stays empty", () => {
  const views = [InboxView.All, InboxView.NotFinished, InboxView.ToApprove, InboxView.Approved, InboxView.Rejected, InboxView.Problem];
  assert.deepEqual(views.map(view => viewCount(view, { ...counts, not_finished: 2 })), [9, 2, 0, 3, 1, 2]);
  assert.deepEqual([InboxView.NotFinished, InboxView.ToApprove].map(view => viewCount(view, { ...counts, not_finished: null, to_approve: null })), [undefined, undefined]);
  assert.equal(viewCount(InboxView.All, null), undefined);
});

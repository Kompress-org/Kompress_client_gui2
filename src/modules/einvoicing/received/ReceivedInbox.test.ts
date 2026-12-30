import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { beforeEach, type TestContext } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Channel, InboxCounts, ReceivedDocument } from "../api";
import type { PostmanProblem } from "../postman/model";
import { checklist, receipt } from "./testDocument.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { TooltipProvider } = loadSource("shared/ui/tooltip") as typeof import("../../../shared/ui/tooltip");
const { ReceivedInbox } = loadSource("modules/einvoicing/ReceivedInbox") as typeof import("../ReceivedInbox");
const { InboxView } = loadSource("modules/einvoicing/api") as typeof import("../api");
const inbox = loadSource("modules/einvoicing/received/inbox") as typeof import("./inbox");
const { emptyFilter, useInbox } = inbox;
const { emptyChannel, Protocol } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");
const authz = loadSource("auth/authz") as typeof import("../../../auth/authz");
const lists = loadSource("modules/einvoicing/received/useReceivedList") as typeof import("./useReceivedList");
const workspace = loadSource("workspace/store") as typeof import("../../../workspace/store");

const channel = (name: string): Channel => ({ ...emptyChannel("global"), name, protocol: Protocol.Ipostar, endpoint: "https://postman.test", disabled: false,
  participant_id: "0245:1", credentials: { api_key: "" } });
let asked: string;
const counts: InboxCounts = { all: 80, not_finished: 7, to_approve: 12, approved: 58, rejected: 0, problem: 3 };

function page(t: TestContext, { entries = [], view, year = "2026", channels = [channel("One")], ...list }: {
  entries?: ReceivedDocument[]; view?: 0 | 1 | 2 | 3 | 4 | 5; year?: string; channels?: Channel[];
  outdated?: boolean; noLinks?: boolean; problem?: PostmanProblem; listError?: string; older?: string;
}) {
  t.mock.method(authz, "permitsTable", () => true);
  t.mock.method(workspace, "useWorkspace", (select: (state: { selectedProfile: string }) => unknown) => select({ selectedProfile: year }));
  t.mock.method(lists, "useReceivedList", (options: Parameters<typeof lists.useReceivedList>[0]) => (asked = options.year, {
    entries, older: "0", counts, loaded: view !== undefined, noLinks: false, outdated: false, problem: null, reading: false, receiving: false, listError: "", error: "",
    message: "", more: async () => {}, refresh: async () => {}, ...list,
  }));
  useInbox.setState({ scope: "me", profile: "global", view, place: { rows: 0, top: 0 } });
  // A static page would show the store as it was at first.
  type State = ReturnType<typeof useInbox.getState>;
  t.mock.method(inbox, "useInbox", Object.assign((select = (state: State): unknown => state) => select(useInbox.getState()), useInbox));
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(TooltipProvider, {
    children: createElement(ReceivedInbox, {
      scope: "me", profile: "global", active: true, channels, filter: "", onFilter() {}, openPostman() {},
    }),
  })));
}
const tab = (label: string, count: number) => new RegExp(`role="tab"[^>]*>${label}<span[^>]*>${count}</span>`);

beforeEach(() => useInbox.setState(useInbox.getInitialState(), true));

test("the views are tabs with their counts and the rows stand below them", t => {
  const html = page(t, { entries: [receipt({ checklist: checklist(3, 5) })], view: InboxView.NotFinished });
  const views = [["Not finished", 7], ["To approve", 12], ["Approved", 58], ["Rejected", 0], ["Problems", 3], ["All", 80]] as const;
  for (const [label, count] of views) assert.match(html, tab(label, count));
  const places = views.map(([label]) => html.search(new RegExp(`role="tab"[^>]*>${label}<`)));
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
  assert.ok(html.includes("Northwind") && html.includes("3 of 5 linked") && html.includes("Shown 1 of 7"));
  assert.ok(html.indexOf(">All<") < html.indexOf("Northwind"));
  assert.doesNotMatch(html, /Load more|Invoice history by postman|<select/);
  assert.equal(asked, "2026");
});

test("without a year the views that need one are gone and every invoice can still be opened", t => {
  for (const year of ["", "global"]) {
    const html = page(t, { entries: [receipt({ checklist: checklist(0, 0) })], view: InboxView.NotFinished, year });
    assert.doesNotMatch(html, />Not finished<|>To approve</);
    assert.ok(html.includes("Shown 1 of 80") && html.includes(">Open</button>"));
    assert.equal(asked, "");
  }
});

test("the postman can be chosen only when there are more", t => {
  const html = page(t, { view: InboxView.All, channels: [channel("One"), channel("Two")] });
  assert.ok(html.includes(translate("postman-filter-history")));
});

test("an unreachable postman or a failed refresh leaves the invoices on the screen", t => {
  const problem = { kind: 5, message: "No answer", until: "", since: "2026-12-28T08:00:00Z" } as const;
  const html = page(t, { entries: [receipt()], view: InboxView.All, problem, listError: "The server is busy", outdated: true, older: "9" });
  for (const text of ["No answer", translate("received-only-new-missing"), "The server is busy", "Northwind", "Load more"]) assert.ok(html.includes(text), text);
});

test("an empty list says whether the filter is the reason and offers to clear it", t => {
  const none = page(t, { view: InboxView.ToApprove });
  assert.ok(none.includes(translate("received-empty-approve")) && !none.includes(translate("received-clear-filter")));
  useInbox.setState({ filter: { ...emptyFilter, text: "Lipa" } });
  const filtered = page(t, { view: InboxView.ToApprove });
  assert.ok(filtered.includes(translate("received-empty-match")) && filtered.includes(translate("received-clear-filter")));
  // Nothing is said to be missing before the answer came.
  const waiting = page(t, { view: InboxView.ToApprove, outdated: true });
  assert.ok(waiting.includes(translate("common-loading")) && !waiting.includes(translate("received-empty-match")));
  assert.doesNotMatch(page(t, {}), /role="tab"/);
});

test("a year that can not link anything is never told to be done", t => {
  const text = translate("received-empty-no-links", { year: "2026" });
  const none = page(t, { view: InboxView.NotFinished, noLinks: true });
  assert.ok(none.includes(text) && text.includes("2026") && !none.includes(translate("received-empty-open")));
  assert.ok(page(t, { view: InboxView.NotFinished }).includes(translate("received-empty-open")));
});

test("selected invoices can only be saved, they are approved one by one on their page", () => {
  const { BulkBar } = loadSource("modules/einvoicing/received/BulkActions") as typeof import("./BulkActions");
  const html = renderToStaticMarkup(createElement(BulkBar, { count: 2, busy: false, save() {}, clear() {} }));
  assert.ok(html.includes(translate("received-selected", { count: 2 })) && html.includes(translate("received-save-files")));
  assert.equal(html.match(/<button/g)!.length, 2);
});

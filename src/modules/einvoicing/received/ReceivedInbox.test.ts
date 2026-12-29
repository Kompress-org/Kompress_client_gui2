import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { beforeEach, type TestContext } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Channel, InboxCounts, ReceivedDocument, ReviewScope } from "../api";
import type { PostmanProblem } from "../postman/model";
import type { SourceReview } from "../../connect_tables/review/useSourceReviews";
import type { SourceState } from "../../connect_tables/review/sourceState";
import { receipt } from "./testDocument.ts";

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
const reviews = loadSource("modules/connect_tables/review/useSourceReviews") as typeof import("../../connect_tables/review/useSourceReviews");

const connection: SourceReview["connection"] = {
  profile: "2026", name: "Purchases", revision: 1, source: { id: 2, name: "received_invoices", global: true }, conditions: [], groups: [], year_dates: [],
};
const channel = (name: string): Channel => ({ ...emptyChannel("global"), name, protocol: Protocol.Ipostar, endpoint: "https://postman.test", disabled: false,
  participant_id: "0245:1", credentials: { api_key: "" } });
let asked: ReviewScope | null;
const counts: InboxCounts = { all: 80, to_approve: 12, rejected: 0, problem: 3, to_import: 7 };

function page(t: TestContext, { entries = [], view, connections = [connection], channels = [channel("One")], waiting = { kind: "waiting" }, ...list }: {
  entries?: ReceivedDocument[]; view?: 0 | 1 | 2 | 3 | 4; connections?: SourceReview["connection"][]; channels?: Channel[]; waiting?: SourceState;
  outdated?: boolean; problem?: PostmanProblem; listError?: string; older?: string;
}) {
  t.mock.method(authz, "permitsTable", () => true);
  t.mock.method(reviews, "useReviewSetup", () => ({ connections, pending: false }));
  t.mock.method(reviews, "useReviewStates", () => connections.map(connection => ({ connection, states: new Map([["98767", waiting]]) })));
  t.mock.method(lists, "useReceivedList", (options: Parameters<typeof lists.useReceivedList>[0]) => (asked = options.review, {
    entries, older: "0", counts, loaded: view !== undefined, outdated: false, problem: null, reading: false, receiving: false, listError: "", error: "",
    setError() {}, message: "", more: async () => {}, refresh: async () => {}, update() {}, reload: async () => {}, ...list,
  }));
  useInbox.setState({ scope: "me", profile: "global", view, place: { rows: 0, top: 0 } });
  // A static page would show the store as it was at first.
  type State = ReturnType<typeof useInbox.getState>;
  t.mock.method(inbox, "useInbox", Object.assign((select = (state: State): unknown => state) => select(useInbox.getState()), useInbox));
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(TooltipProvider, {}, createElement(ReceivedInbox, {
    scope: "me", profile: "global", active: true, channels, filter: "", onFilter() {}, openPostman() {},
  }))));
}
const tab = (label: string, count: number) => new RegExp(`role="tab"[^>]*>${label}<span[^>]*>${count}</span>`);

beforeEach(() => useInbox.setState(useInbox.getInitialState(), true));

test("the views are tabs with their counts and the rows stand below them", t => {
  const html = page(t, { entries: [receipt({ provider_approval: 2 })], view: InboxView.ToImport });
  for (const [label, count] of [["To import", 7], ["To approve", 12], ["Rejected", 0], ["Problems", 3], ["All", 80]] as const) assert.match(html, tab(label, count));
  assert.ok(html.includes("Northwind") && html.includes(">Import</button>") && html.includes("Shown 1 of 7"));
  assert.ok(html.indexOf(">All<") < html.indexOf("Northwind"));
  assert.doesNotMatch(html, /Load more|Invoice history by postman|<select/);
});

test("an invoice of a later year waits here too and its row says where it goes", t => {
  const html = page(t, { entries: [receipt({ provider_approval: 2 })], view: InboxView.ToImport, waiting: { kind: "waiting", year: "2027" } });
  assert.match(html, tab("To import", 7));
  assert.ok(html.includes("To import into 2027") && html.includes(">Import</button>") && !html.includes(translate("received-empty-import")));
});

test("without a connection there is no view of the import but every invoice still has its button", t => {
  const html = page(t, { entries: [receipt({ provider_approval: 2 })], view: InboxView.ToImport, connections: [] });
  assert.doesNotMatch(html, />To import</);
  assert.ok(html.includes("Shown 1 of 80") && html.includes(">Import</button>"));
});

test("the postman can be chosen only when there are more and all connections count together", t => {
  const html = page(t, { view: InboxView.All, channels: [channel("One"), channel("Two")], connections: [connection, { ...connection, name: "Services" }] });
  assert.ok(html.includes(translate("postman-filter-history")) && !html.includes("Services"));
  assert.deepEqual(asked, { profile: "2026", connections: ["Purchases", "Services"] });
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

test("selected invoices can only be saved, they are approved one by one on their page", () => {
  const { BulkBar } = loadSource("modules/einvoicing/received/BulkActions") as typeof import("./BulkActions");
  const html = renderToStaticMarkup(createElement(BulkBar, { count: 2, busy: false, save() {}, clear() {} }));
  assert.ok(html.includes(translate("received-selected", { count: 2 })) && html.includes(translate("received-save-files")));
  assert.equal(html.match(/<button/g)!.length, 2);
});

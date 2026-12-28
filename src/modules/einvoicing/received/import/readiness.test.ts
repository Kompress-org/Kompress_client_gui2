import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { Connection } from "../../../connect_tables/api";
import type { ReceivedDocument } from "../../api";
import type { Facts, Obstacle, Review } from "./readiness";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { chosenReview, readiness } = loadSource("modules/einvoicing/received/import/readiness") as typeof import("./readiness");
const { NotReady } = loadSource("modules/einvoicing/received/import/NotReady") as typeof import("./NotReady");
const { readReceived } = loadSource("modules/einvoicing/received/import/useReceived") as typeof import("./useReceived");
const { einvoicingApi } = loadSource("modules/einvoicing/api") as typeof import("../../api");
const { useAuth } = loadSource("auth/store") as typeof import("../../../../auth/store");
const selector = loadSource("workspace/ProfileSelector") as typeof import("../../../../workspace/ProfileSelector");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../../../../workspace/store");
const { translate: tr } = loadSource("i18n") as typeof import("../../../../i18n");

const item = { id: "9007199254740993", channel: "ipostar", record_id: "42", settled: true, not_fetched: false, import_error: "", kind: 2 } as ReceivedDocument;
const connection = (name: string) => ({ profile: "rok_2027", name, revision: 1, source: { id: 1, name: "received_invoices", global: true },
  conditions: [], groups: [], year_dates: [] }) as Connection;
const waiting: Review = { connection: connection("Goods"), state: { kind: "waiting" } };
const done: Review = { connection: connection("Services"), state: { kind: "done", records: [] } };
const taken: Review = { connection: connection("Goods"), state: { kind: "takenBy", year: "rok_2026" } };
const ready: Facts = { item, year: true, enabled: true, connections: [waiting.connection], reviews: [waiting] };
const kind = (facts: Partial<Facts>) => readiness({ ...ready, ...facts }).kind;

test("the first thing in the way is told, whatever else is missing behind it", () => {
  const nothing = { enabled: false, connections: [], reviews: [] };
  assert.equal(kind({ ...nothing, item: null }), "missing");
  assert.equal(kind({ ...nothing, item: { ...item, not_fetched: true, record_id: null, settled: false } }), "notFetched");
  assert.equal(kind({ ...nothing, item: { ...item, record_id: null, settled: false } }), "unfinished");
  assert.equal(kind({ ...nothing, item: { ...item, record_id: null } }), "refused");
  assert.equal(kind({ ...nothing, year: false }), "noYear");
  assert.equal(kind(nothing), "moduleOff");
  assert.equal(kind({ connections: [], reviews: [] }), "noConnection");
  assert.equal(kind({ reviews: [] }), "notTaken");
  assert.deepEqual(readiness({ ...ready, reviews: [taken] }), { kind: "taken", year: "rok_2026" });
  assert.deepEqual(readiness(ready), { kind: "ready", reviews: [waiting] });
});

test("what is still being read is never taken for a missing setup", () => {
  for (const missing of ["item", "enabled", "connections", "reviews"] as const) assert.equal(kind({ [missing]: undefined }), "loading", missing);
});

test("an invoice already written in the chosen year stays open, and a year with its own setup can be used", () => {
  assert.equal(kind({ reviews: [done] }), "ready");
  // The shared profile can have its own connection as well.
  assert.equal(kind({ year: false }), "ready");
});

test("the chosen way is kept and otherwise the first that still waits is offered", () => {
  assert.equal(chosenReview([done, waiting], ""), waiting);
  assert.equal(chosenReview([done, waiting], "Services"), done);
  assert.equal(chosenReview([done, waiting], "Deleted meanwhile"), waiting);
  assert.equal(chosenReview([done], ""), done);
});

const everything = [{ object: "struct:table", action: "manage" }, { object: "struct:profile", action: "manage" }];
function notice(obstacle: Obstacle, permissions = everything, props: Partial<ComponentProps<typeof NotReady>> = {}) {
  // Without a browser the stores answer with their initial state.
  Object.assign(useAuth.getInitialState(), { permissions });
  Object.assign(useWorkspace.getInitialState(), { profiles: ["rok_2026", "rok_2027"] });
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(NotReady, {
    obstacle, item, year: "rok_2027", mayImport: true, busy: false, failed: "", importAgain() {}, openYear() {}, back() {}, ...props,
  })));
}

test("every obstacle has its sentence and one button that leads out of it", t => {
  const refusedItem = { ...item, record_id: null, import_error: "Reason from the server" };
  const cases: [Obstacle, string, string, Partial<ComponentProps<typeof NotReady>>?][] = [
    [{ kind: "missing" }, tr("received-import-missing"), tr("received-import-back"), { item: null }],
    [{ kind: "notFetched" }, tr("received-import-not-fetched"), tr("postman-fetch-again"), { item: { ...refusedItem, not_fetched: true } }],
    [{ kind: "unfinished" }, tr("received-import-unfinished"), tr("postman-finish")],
    [{ kind: "refused" }, tr("received-import-refused"), tr("inbox-import-again"), { item: refusedItem }],
    [{ kind: "moduleOff" }, tr("received-import-module-off", { year: "rok_2027" }), tr("modules-open-settings")],
    [{ kind: "noConnection" }, tr("received-import-no-connection", { year: "rok_2027" }), tr("received-import-open-setup")],
    [{ kind: "notTaken" }, tr("received-import-not-taken", { year: "rok_2027", kind: tr("received-read-credit-note") }), tr("received-import-open-setup")],
    [{ kind: "taken", year: "rok_2026" }, tr("received-import-taken", { year: "rok_2026" }), tr("connect-review-open-year", { year: "rok_2026" })],
  ];
  for (const [obstacle, sentence, button, props] of cases) {
    const html = notice(obstacle, everything, props);
    assert.ok(html.includes(sentence), obstacle.kind);
    assert.equal(html.match(/<button/g)?.length, 1, obstacle.kind);
    assert.ok(html.includes(button), obstacle.kind);
    assert.equal(html.includes("Reason from the server"), obstacle.kind === "refused" || obstacle.kind === "notFetched", obstacle.kind);
  }
  t.mock.method(selector, "ProfileSelector", () => "the selection of the year");
  const year = notice({ kind: "noYear" });
  assert.ok(year.includes(tr("received-import-no-year")) && year.includes("the selection of the year"));
});

test("who may not solve it is told whom to ask instead of a button that would fail", () => {
  for (const [obstacle, ask] of [["moduleOff", "received-import-ask-module"], ["noConnection", "received-import-ask-setup"], ["notTaken", "received-import-ask-setup"]] as const) {
    const html = notice({ kind: obstacle }, []);
    assert.ok(html.includes(tr(ask)), obstacle);
    assert.doesNotMatch(html, /<button/, obstacle);
  }
  const html = notice({ kind: "refused" }, [], { mayImport: false, item: { ...item, record_id: null, import_error: "Reason" } });
  assert.ok(html.includes(tr("received-import-ask-import")) && html.includes("Reason"));
  assert.doesNotMatch(html, /<button/);
  // The reason of a new try takes the place of the older one.
  const again = notice({ kind: "refused" }, everything, { item: { ...item, record_id: null, import_error: "Reason" }, failed: "Still full" });
  assert.ok(again.includes(tr("received-import-failed-again", { reason: "Still full" })) && !again.includes("Reason"));
  // A year the person cannot open is named, but not offered.
  assert.doesNotMatch(notice({ kind: "taken", year: "rok_2020" }), /<button/);
});

test("one document is read by its id, also when that is larger than a safe number", async t => {
  const list = t.mock.method(einvoicingApi, "einvoicingReceived", async () => ({ documents: [item], next_before_id: "0", problem: null, counts: null }));
  assert.equal(await readReceived("global", item), item);
  const [query] = list.mock.calls[0].arguments;
  assert.deepEqual([query.profile_name, query.channel, query.before_id, query.view, query.review], ["global", "ipostar", "9007199254740994", 0, null]);
  // An older neighbour is not the document somebody asked for.
  assert.equal(await readReceived("global", { channel: "ipostar", id: "9007199254740995" }), null);
  for (const id of ["", "0", "-1", "abc", "1.5"]) assert.equal(await readReceived("global", { channel: "ipostar", id }), null);
  assert.equal(list.mock.callCount(), 2);
});

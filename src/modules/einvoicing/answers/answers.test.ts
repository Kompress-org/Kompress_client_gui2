import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Answers } from "./model";

const { choices, combined, ready, Reason, reasons, Status, Delivery, HistoryRead, View, summaryText } =
  loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { Confirmation, History } = loadSource("modules/einvoicing/answers/AnswerDialog.tsx") as typeof import("./AnswerDialog");
const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");

test("only permitted answers appear and writes never replay", () => {
  assert.deepEqual(choices(Object.values(Status)), {
    main: [Status.Accepted, Status.Disputed, Status.Rejected],
    more: [Status.Received, Status.InProcess, Status.Conditional, Status.Paid],
  });
  assert.deepEqual(choices([Status.Paid]), { main: [Status.Paid], more: [] });
  assert.deepEqual(choices([]), { main: [], more: [] });
  assert.equal(Object.keys(reasons).length, 14);
  assert.ok(combined(3, Status.Accepted) && !combined(0, Status.Rejected) && !combined(1, Status.Disputed));
  assert.ok(!ready({ status: Status.Disputed, reason_code: null, reason: "Price" }));
  assert.ok(!ready({ status: Status.Paid, reason_code: Reason.PartialPayment, reason: "  " }));
  assert.ok(ready({ status: Status.Paid, reason_code: Reason.PartialPayment, reason: "First payment" }));
  assert.ok(isReadCommand("einvoicing_get_answers"));
  assert.ok(!isReadCommand("einvoicing_send_answer") && !isReadCommand("einvoicing_resolve_answer"));
});

test("confirmation and history distinguish the decision from dispatch", () => {
  const view: Answers = {
    allowed: [Status.Rejected], revision: "a", state: View.LimitedHistory, history_read: HistoryRead.Incomplete, can_resolve: false,
    decision: { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "Check quantity" },
    summary: { environment: 2, latest: null, answer_by: "2026-12-04" },
    history: [{ answer: { status: Status.Rejected, reason_code: Reason.Quantity, reason: "Only two arrived." },
      created_at: "2026-12-01T10:00:00Z", delivery: Delivery.NotSupported, saved_decision: null, retry_after_seconds: null,
      resolution: null }],
  };
  const rendered = renderToStaticMarkup(createElement(History, { view }));
  for (const text of ["Anna", "Check quantity", "Only two arrived.", "Contact them another way", "history could not be read",
    "Please also contact the supplier directly."]) assert.ok(rendered.includes(text));
  const forbidden = renderToStaticMarkup(createElement(History, { view: { ...view, history_read: HistoryRead.Forbidden } }));
  assert.match(forbidden, /does not have permission/);
  const missing = renderToStaticMarkup(createElement(History, { view: { ...view, history_read: HistoryRead.NotOffered } }));
  assert.match(missing, /does not offer a history/);
  for (const state of [View.Offline, View.RateLimited]) {
    const temporary = renderToStaticMarkup(createElement(History, {
      view: { ...view, state, history_read: HistoryRead.TemporaryFailure, allowed: [] },
    }));
    assert.match(temporary, /iPoštár could not be checked.*try again/);
    assert.doesNotMatch(temporary, /does not offer a history/);
  }
  const preview = renderToStaticMarkup(createElement(Confirmation, { view, status: Status.Rejected, cancel() {}, send() {} }));
  assert.match(preview, /Confirm “Reject”/);
  assert.match(preview, />Send Reject<\/button>/);
  const dispute = renderToStaticMarkup(createElement(Confirmation, {
    view, status: Status.Disputed, cancel() {}, send() {},
  }));
  assert.match(dispute, /Confirm “Dispute”/);
  assert.match(dispute, />Send Dispute<\/button>/);
  const latest = { ...view.history[0], delivery: Delivery.Sandbox };
  const identical = { ...view, decision: { ...view.decision, note: latest.answer.reason }, history: [latest] };
  const history = renderToStaticMarkup(createElement(History, { view: identical }));
  assert.equal(history.split(latest.answer.reason).length, 2);
  assert.match(history, /whitespace-nowrap/);
  const line = summaryText({ ...view.summary, environment: 1, latest, answer_by: "" }, 3);
  assert.equal(line.split("Rejected").length, 2);
  assert.ok(line.includes("Test only"));
  assert.match(preview, /cannot be taken back/);
  assert.match(preview, /also rejects/);
  assert.doesNotMatch(preview, /Partial payment/);
  assert.match(summaryText({ ...view.summary, environment: 1 }, 1), /Test only · Answer by/);
});

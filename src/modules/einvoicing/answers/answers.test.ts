import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Answers } from "./model";

const { choices, combined, ready, submission, Reason, reasons, Status, Delivery, HistoryRead, View, summaryText } =
  loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { Confirmation, FindingPanel, History } = loadSource("modules/einvoicing/answers/AnswerDialog.tsx") as typeof import("./AnswerDialog");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");
const { formatLocalDateTime } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");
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
  assert.ok(!ready({ status: Status.Disputed, reason_code: null, reason: "  " }));
  assert.ok(!ready({ status: Status.Paid, reason_code: Reason.PartialPayment, reason: "  " }));
  assert.ok(ready({ status: Status.Paid, reason_code: Reason.PartialPayment, reason: "First payment" }));
  assert.ok(isReadCommand("einvoicing_get_answers"));
  assert.ok(!isReadCommand("einvoicing_send_answer") && !isReadCommand("einvoicing_resolve_answer"));
});

test("a private decision never forwards a note and a sentence supplies Other", () => {
  assert.deepEqual(choices([Status.Paid], true), {
    main: [Status.Accepted, Status.Rejected, Status.Paid], more: [],
  });
  const saved = submission(1, Status.Rejected, false, "For accounts", Reason.Price, "Wrong price");
  assert.deepEqual(saved, {
    answer: { status: Status.Rejected, reason_code: null, reason: "" },
    notifySupplier: false, approvalNote: "For accounts",
  });
  const accepted = submission(1, Status.Accepted, true, "Reviewed", null, "");
  assert.equal(accepted.approvalNote, "Reviewed");
  assert.equal(accepted.answer.reason, "");
  for (const status of [Status.Disputed, Status.Conditional, Status.Rejected]) {
    const sent = submission(1, status, true, "For accounts", null, "Wrong price");
    assert.ok(sent.notifySupplier);
    assert.equal(sent.approvalNote, "");
    assert.equal(sent.answer.reason_code, Reason.Other);
    assert.ok(ready(sent.answer));
    assert.ok(ready({ status, reason_code: null, reason: "Wrong price" }));
  }
  assert.ok(submission(0, Status.Rejected, false, "", Reason.Price, "").notifySupplier);
});

test("a waiting answer can be closed by hand and a refused decision says so", () => {
  const entry = (delivery: Answers["history"][number]["delivery"], status: Answers["allowed"][number], created_at: string) => ({
    answer: { status, reason_code: null, reason: "" }, created_at, delivery, saved_decision: null, resolution: null,
    retry_after_seconds: null as number | null, from_postman: false,
  });
  const queued = entry(Delivery.Queued, Status.Rejected, "2026-12-01T10:00:00Z");
  const view: Answers = {
    allowed: [], can_decide: false, revision: "a", state: View.Current, history_read: HistoryRead.Complete, can_resolve: true, problem: null,
    decision: { approval: 1, decided_at: "", decided_by: "", note: "" },
    summary: { environment: 2, latest: null, answer_by: "" }, history: [queued],
  };
  const panel = (props: Answers) => renderToStaticMarkup(createElement(FindingPanel, { view: props, record() {} }));
  const waiting = panel(view);
  assert.ok(waiting.includes(translate("postman-confirm-queued", {
    answer: "Rejected", date: formatLocalDateTime(queued.created_at, "minute"),
  })));
  assert.ok(waiting.includes(translate("postman-was-sent")) && waiting.includes(translate("postman-was-not-sent")));
  // An uncertain answer comes first, even when a later one waits.
  const unknown = entry(Delivery.Unknown, Status.Disputed, "2026-11-30T10:00:00Z");
  assert.match(panel({ ...view, history: [unknown, queued] }), /“Disputed”/);
  assert.equal(panel({ ...view, can_resolve: false }), "");
  // One sent from iPoštár’s website is not ours to close.
  const listed = { ...entry(Delivery.Queued, Status.Paid, "2026-12-02T10:00:00Z"), from_postman: true };
  assert.match(panel({ ...view, history: [queued, listed] }), /“Rejected”/);
  assert.equal(panel({ ...view, history: [listed] }), "");

  const history = (props: Partial<Answers>) => renderToStaticMarkup(createElement(History, { view: { ...view, ...props } }));
  const problem = { kind: 4, message: translate("server-postman-why-limit"), until: "", since: "" } as const;
  const website = history({ history: [listed] });
  assert.ok(website.includes(translate("postman-answer-listed")) && website.includes(translate("postman-answer-paid")));
  assert.ok(!waiting.includes(translate("postman-answer-listed")) && !history({}).includes(translate("postman-answer-listed")));
  // iPoštár did not tell the approval. The saved one stays in sight.
  const untold = history({ state: View.Incomplete });
  assert.ok(untold.includes(translate("postman-review-pending")) && untold.includes(translate("postman-answer-incomplete")));
  const unsaved = history({ state: View.DecisionNotSaved, problem });
  for (const text of ["postman-decision-not-saved", "server-postman-why-limit", "postman-review-pending"]) {
    assert.ok(unsaved.includes(translate(text)), text);
  }
  assert.ok(!unsaved.includes(translate("postman-answer-changed")));
  assert.ok(history({ state: View.DecisionUncertain }).includes(translate("postman-decision-uncertain")));
  // Our own pause stopped this answer. It never left.
  const paused = history({ history: [{ ...entry(Delivery.RateLimited, Status.Accepted, "2026-12-01T10:00:00Z"), retry_after_seconds: 90 }] });
  assert.ok(paused.includes(translate("postman-answer-limited")));
  assert.ok(paused.includes(translate("postman-answer-wait", { date: formatLocalDateTime("2026-12-01T10:02:00Z", "minute") })));
  assert.ok(!paused.includes(translate("postman-answer-unknown")));
});

test("confirmation and history distinguish the decision from dispatch", () => {
  const view: Answers = {
    allowed: [Status.Rejected, Status.Disputed], can_decide: true, revision: "a", state: View.LimitedHistory, history_read: HistoryRead.Incomplete, can_resolve: false, problem: null,
    decision: { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "Check quantity" },
    summary: { environment: 2, latest: null, answer_by: "2026-12-04" },
    history: [{ answer: { status: Status.Rejected, reason_code: Reason.Quantity, reason: "Only two arrived." },
      created_at: "2026-12-01T10:00:00Z", delivery: Delivery.NotSupported, saved_decision: null, retry_after_seconds: null, from_postman: false,
      resolution: null }],
  };
  const rendered = renderToStaticMarkup(createElement(History, { view }));
  for (const text of ["Anna", "Check quantity", "Only two arrived.", "Contact them another way", translate("postman-history-incomplete"),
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
  assert.match(preview, />Save “Reject”<\/button>/);
  assert.match(preview, /type="checkbox"/);
  assert.match(preview, /Tell the supplier/);
  assert.doesNotMatch(preview, /checked|cannot be taken back|also rejects/);
  assert.match(preview, /without sending a message/);
  const changed = renderToStaticMarkup(createElement(Confirmation, {
    view: { ...view, allowed: [] }, status: Status.Accepted, cancel() {}, send() {},
  }));
  assert.match(changed, /type="checkbox"[^>]*disabled/);
  assert.match(changed, /earlier answer to the supplier still stands/);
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
  assert.match(dispute, /cannot be taken back/);
  assert.match(dispute, /Choose a reason or explain it/);
  assert.doesNotMatch(dispute, /Tell the supplier/);
  assert.doesNotMatch(preview, /Partial payment/);
  assert.match(summaryText({ ...view.summary, environment: 1 }, 1), /Test only · Answer by/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Answers, Entry, Submission } from "./model";
import { receipt } from "../received/testDocument.ts";

const model = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { codeOf, Delivery, DoubtfulIban, HistoryRead, Reason, reasons, requestText, sentences, Status, subjects, summaryText, View } = model;
const { AnswersSection, FindingPanel, History, approvalLine, decisionNote } = loadSource("modules/einvoicing/answers/AnswerHistory") as typeof import("./AnswerHistory");
const { approvalNote, prepareApproval, prepareRejection, Silence, silenceText } =
  loadSource("modules/einvoicing/answers/decisions") as typeof import("./decisions");
const { translate: tr } = loadSource("i18n") as typeof import("../../../i18n");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");
const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");

const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"], changes: Partial<Entry> = {}): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null,
  retry_after_seconds: null, from_postman: false, ...changes,
});
const answers = (changes: Partial<Answers> = {}): Answers => ({
  allowed: Object.values(Status), can_decide: true, revision: "a", state: View.Current, history_read: HistoryRead.Complete, can_resolve: false, problem: null,
  decision: { approval: 1, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});
const idle = (view?: Answers) => ({ view, work: "" as const, error: "", current: () => ({ work: "" as const, error: "" }), read: async () => {}, send: async () => undefined, record: async () => undefined });
const account = { ibans: ["SK3112000000198742637541"], before: { ibans: ["SK0212000000009876545671"], number: "INV-1", date: "2026-11-01" } };

/** The checking rules T111 of Peppol, and that Other says what it means. */
function meetsRules({ answer: { status, reason_code, reason } }: Submission) {
  const clarified = status === Status.Rejected || status === Status.Disputed || status === Status.Conditional;
  assert.ok(!clarified || reason_code !== null, "R001");
  assert.ok(!clarified || reason_code !== Reason.NoIssue, "no problem is no reason");
  assert.ok(reason_code !== Reason.Other || !!reason.trim(), "R002");
  assert.ok(reason_code !== Reason.PartialPayment || (status === Status.Paid && !!reason.trim()), "R004 and R005");
}

test("whatever a person fills in meets the rules of Peppol or can not be sent yet", () => {
  const item = receipt({ provider_approval: 1 });
  const inbox = receipt({ provider_approval: 0 });
  let sent = 0;
  const check = ({ request, missing }: { request: Submission; missing?: string }) => {
    if (missing) return;
    sent++;
    if (request.notifySupplier) meetsRules(request);
    else assert.deepEqual([request.answer.reason_code, request.answer.reason], [null, ""]);
  };
  for (const document of [item, inbox]) for (const text of ["", "  ", "Only two arrived"]) for (const subject of [undefined, ...subjects]) {
    for (const tell of [true, false]) for (const kind of [1, 2, 3] as const) check(prepareRejection({ ...document, kind }, undefined, null, { tell, subject, text }));
  }
  assert.ok(sent > 100);
});

test("a rejection offers the reasons of iPoštár's own page, and every other one can still be read", () => {
  assert.equal(Object.keys(reasons).length, 14);
  const never: number[] = [Reason.NoIssue, Reason.PartialPayment, Reason.FinanceTerms];
  assert.deepEqual(new Set(subjects.map(codeOf)), new Set(Object.values(Reason).filter(code => !never.includes(code))));
  assert.equal(subjects.at(-1), Reason.Other);
  assert.equal(codeOf(DoubtfulIban), Reason.Other);
});

test("a rejection asks for what the kind and the reason need, in one readable message", () => {
  const corrected = "Please cancel the invoice with a credit note and send a corrected one.", credit = "Please cancel the invoice with a credit note.", document = "Please send a corrected document.";
  assert.deepEqual([null, Reason.Price, DoubtfulIban, Reason.UnknownRecipient, Reason.UnrecognizedTransaction].map(subject => requestText(1, subject as typeof Reason.Price)),
    [corrected, corrected, corrected, credit, credit]);
  assert.deepEqual([null, Reason.UnknownRecipient].map(subject => requestText(2, subject)), [document, document]);
  assert.equal(sentences(" Agreed was 10 EUR ", "", "Why twice?"), "Agreed was 10 EUR. Why twice?");
});

test("a rejection tells the supplier by default, needs a reason and shows exactly what they read", () => {
  const start = { tell: true, text: "" };
  const empty = prepareRejection(receipt(), undefined, null, start);
  assert.ok(empty.told && empty.subject === null && empty.missing === tr("answer-missing-reason") && empty.words === "");
  const other = prepareRejection(receipt(), undefined, null, { ...start, subject: Reason.Other });
  assert.equal(other.missing, tr("answer-missing-message"));
  const price = prepareRejection(receipt(), undefined, null, { tell: true, subject: Reason.Price, text: "Agreed was 10 EUR" });
  const message = "Agreed was 10 EUR. Please cancel the invoice with a credit note and send a corrected one.";
  assert.deepEqual([price.missing, price.words], [undefined, `Incorrect price. ${message}`]);
  assert.deepEqual(price.request, { answer: { status: Status.Rejected, reason_code: Reason.Price, reason: message }, notifySupplier: true, approvalNote: "" });
  // A changed account is the reason already.
  const iban = prepareRejection(receipt(), undefined, account, start);
  assert.ok(iban.subject === DoubtfulIban && !iban.missing && iban.request.answer.reason.startsWith("Incorrect or unverified IBAN. Please cancel"));
  assert.equal(iban.words, iban.request.answer.reason);
  // The person can still say that it is about something else.
  assert.equal(prepareRejection(receipt(), undefined, account, { ...start, subject: Reason.Price }).subject, Reason.Price);
});

test("a rejection nobody is told about keeps the reason and the text with the decision", () => {
  const silent = (input: Parameters<typeof prepareRejection>[3], change: typeof account | null = null) => prepareRejection(receipt(), undefined, change, input);
  const price = silent({ tell: false, subject: Reason.Price, text: "Too much" });
  assert.deepEqual(price.request, { answer: { status: Status.Rejected, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "Incorrect price. Too much." });
  assert.equal(silent({ tell: false, text: "" }, account).request.approvalNote, "Incorrect or unverified IBAN.");
  const nothing = silent({ tell: false, text: "" });
  assert.deepEqual([nothing.missing, nothing.request.approvalNote], [undefined, ""]);
});

test("without an approval at the account a rejection is only a message", () => {
  const alone = prepareRejection(receipt({ provider_approval: 0 }), undefined, null, { tell: false, subject: Reason.Price, text: "" });
  assert.ok(!alone.decides && alone.told && alone.request.notifySupplier && alone.request.approvalNote === "");
});

test("without an approval at the account accepting is a message too, and a changed account needs its tick there as well", () => {
  const inbox = receipt({ provider_approval: 0 });
  const plain = prepareApproval(inbox, undefined, { account: null, details: null }, { tell: false, verified: false });
  assert.ok(plain.told && !plain.decides && !plain.missing);
  assert.deepEqual(plain.request, { answer: { status: Status.Accepted, reason_code: null, reason: "" }, notifySupplier: true, approvalNote: "" });
  const changed = prepareApproval(inbox, undefined, { account, details: null }, { verified: false });
  assert.deepEqual([changed.missing, changed.seen], [tr("answer-missing-verified"), false]);
});

test("what iPoštár does not have any more is decided with us and says so", () => {
  const gone = answers({ state: View.NotFound, allowed: [], decision: { approval: 0, decided_at: "", decided_by: "", note: "" } });
  const approve = prepareApproval(receipt(), gone, { account, details: { vatId: "", contact: [], asksResponse: true } }, { tell: true, verified: true });
  assert.deepEqual([approve.silence, approve.canTell, approve.request.notifySupplier, approve.request.approvalNote], [Silence.Gone, false, false, "New account verified: SK3112000000198742637541"]);
  const reject = prepareRejection(receipt(), gone, null, { tell: true, subject: Reason.Price, text: "" });
  assert.deepEqual([reject.silence, reject.request], [Silence.Gone, { answer: { status: Status.Rejected, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "Incorrect price." }]);
  assert.equal(silenceText(Silence.Gone, true, { side: "supplier", kind: "invoice" }), tr("answer-gone", { kind: "invoice" }));
  const kept = entry(Status.Rejected, Delivery.NotFound, { saved_decision: { approval: 3, decided_at: "", decided_by: "Anna", note: "" } });
  const history = renderToStaticMarkup(createElement(History, { view: { ...gone, history: [kept] } }));
  assert.ok(history.includes(tr("answer-kept-here")) && !history.includes(tr("postman-answer-missing")));
  // It is no message, so it alone takes no line on the page.
  const section = (history: Entry[]) => renderToStaticMarkup(createElement(AnswersSection, { item: receipt(), asksResponse: false, mayAnswer: true, record() {},
    answers: idle({ ...gone, decision: kept.saved_decision!, history, summary: { environment: 2, latest: history.at(-1)!, answer_by: "" } }) }));
  assert.equal(section([kept]), "");
  assert.match(section([entry(Status.Disputed, Delivery.Sent), kept]), /Question/);
});

test("a changed decision about an invoice whose content iPoštár deleted does not speak of messages nobody sent", () => {
  const kept = entry(Status.Rejected, Delivery.NotFound, { saved_decision: { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "" } });
  const emptied = (history: Entry[]) => answers({ allowed: [], decision: kept.saved_decision!, history });
  const approve = (history: Entry[]) => prepareApproval(receipt({ provider_approval: 3 }), emptied(history), { account: null, details: null }, { tell: true, verified: false });
  assert.deepEqual([approve([kept]).silence, approve([kept]).canTell, approve([kept]).request.notifySupplier], [Silence.Gone, false, false]);
  assert.equal(prepareRejection(receipt(), emptied([kept]), null, { tell: true, text: "" }).silence, Silence.Gone);
  assert.equal(approve([entry(Status.Rejected, Delivery.Sent), kept]).silence, Silence.AlreadyAnswered);
});

test("a decision of iPoštár that ours outweighs is no message that failed", () => {
  const listed = entry(Status.Rejected, Delivery.NotSent, { from_postman: true, saved_decision: { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Boris", note: "Too much" } });
  const kept = entry(Status.Accepted, Delivery.NotFound, { created_at: "2026-12-02T10:00:00Z", saved_decision: { approval: 2, decided_at: "2026-12-02T10:00:00Z", decided_by: "Anna", note: "" } });
  const section = (history: Entry[], latest = history.at(-1)!, asksResponse = false) => renderToStaticMarkup(createElement(AnswersSection, { item: receipt(), asksResponse, mayAnswer: true, record() {},
    answers: idle(answers({ decision: kept.saved_decision!, history, summary: { environment: 2, latest, answer_by: "2026-12-29" } })) }));
  // Neither of the two is a message, wherever it stands. The older one stays in sight all the same, the present one is on the page already.
  assert.equal(section([kept]), "");
  for (const history of [[listed], [listed, kept], [kept, listed]]) {
    const older = section(history);
    assert.match(older.slice(0, older.indexOf("</summary>")).replace(/<[^>]*>/g, ""), /^Earlier decisions · Rejected at iPoštár$/);
    assert.ok(older.includes("Boris") && older.includes("Too much") && !older.includes(tr("answer-section", { side: "supplier" })));
  }
  // The same when iPoštár decided later and ours is the older one.
  const later = renderToStaticMarkup(createElement(AnswersSection, { item: receipt(), asksResponse: false, mayAnswer: true, record() {},
    answers: idle(answers({ decision: { ...listed.saved_decision!, decided_at: "2026-12-03T10:00:00Z" }, history: [kept] })) }));
  assert.ok(later.includes(tr("answer-earlier")) && later.includes("Approved in Kompress") && later.includes("Anna"));
  assert.ok(section([listed, kept], kept, true).replace(/<[^>]*>/g, "").includes(tr("answer-asked-by", { side: "supplier", date: formatTemporal("2026-12-29") })));
  const asked = section([entry(Status.Disputed, Delivery.Sent), listed]);
  assert.match(asked.slice(0, asked.indexOf("</summary>")), /Question/);
  // The history tells only who decided what.
  const history = renderToStaticMarkup(createElement(History, { view: answers({ decision: kept.saved_decision!, history: [listed] }) }));
  for (const text of [tr("postman-review-rejected"), "Boris", "Too much"]) assert.ok(history.includes(text), text);
  for (const text of [tr("postman-answer-not-sent"), tr("postman-answer-listed"), "<strong>"]) assert.ok(!history.includes(text), text);
  // A message that was not sent stays one.
  assert.ok(renderToStaticMarkup(createElement(History, { view: answers({ history: [{ ...listed, saved_decision: null }] }) })).includes(tr("postman-answer-not-sent")));
});

test("a decision only Kompress knows is never called one of iPoštár", () => {
  const ours = { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "" } as const;
  const kept = entry(Status.Rejected, Delivery.NotFound, { saved_decision: ours });
  const theirs = { ...ours, approval: 2, decided_at: "2026-12-03T10:00:00Z", decided_by: "Boris" } as const;
  const line = (view: Answers) => approvalLine(receipt({ provider_approval: view.decision.approval }), view).split(" · ")[0];
  const history = (view: Answers) => renderToStaticMarkup(createElement(History, { view }));
  assert.equal(line(answers({ decision: ours, history: [kept] })), "Rejected in Kompress");
  assert.equal(line(answers({ decision: { ...ours, approval: 2 }, history: [{ ...kept, saved_decision: { ...ours, approval: 2 } }] })), "Approved in Kompress");
  const alone = history(answers({ decision: ours, history: [kept] }));
  assert.ok(alone.includes("Rejected in Kompress") && !alone.includes("Rejected at iPoštár"));
  // Both stand beside each other when iPoštár decided later, or when ours outweighs it.
  const later = answers({ decision: theirs, history: [kept] });
  assert.equal(line(later), "Approved at iPoštár");
  assert.ok(history(later).includes("Approved at iPoštár") && history(later).includes("Rejected in Kompress"));
  const outweighed = history(answers({ decision: ours, history: [entry(Status.Accepted, Delivery.NotSent, { from_postman: true, saved_decision: theirs }), kept] }));
  assert.ok(outweighed.includes("Rejected in Kompress") && outweighed.includes("Approved at iPoštár"));
  // At an account without approvals the message goes out, but the decision still stays here. It has the time of its entry.
  assert.equal(line(answers({ decision: ours, history: [entry(Status.Rejected, Delivery.Sent, { saved_decision: ours })] })), "Rejected in Kompress");
  // iPoštár saved this one together with the message and told its own time.
  const together = { ...ours, decided_at: "2026-12-01T10:00:02Z" };
  assert.equal(line(answers({ decision: together, history: [entry(Status.Rejected, Delivery.Sent, { saved_decision: together })] })), "Rejected at iPoštár");
});

test("an account without approvals is never told that a decision can be saved", () => {
  const said = answers({ allowed: [], can_decide: false, decision: { approval: 0, decided_at: "", decided_by: "", note: "" }, history: [entry(Status.Rejected, Delivery.Sent)] });
  const inbox = receipt({ provider_approval: 0 });
  const args = { side: "supplier", kind: "invoice" } as const;
  for (const { silence, decides } of [prepareRejection(inbox, said, null, { tell: true, text: "" }), prepareApproval(inbox, said, { account: null, details: null }, { verified: false })]) {
    assert.deepEqual([silence, silenceText(silence, decides, args)], [Silence.AlreadyAnswered, tr("answer-nothing-left", args)]);
  }
  assert.equal(silenceText(Silence.AlreadyAnswered, true, args), tr("answer-only-decision", args));
});

test("a supplier who heard that we accept is not told of a rejection any more", () => {
  const told = (status: Entry["answer"]["status"], view?: Answers) => prepareRejection(receipt({ provider_approval: 2,
    answer_summary: { environment: 2, latest: entry(status, Delivery.Sent), answer_by: "" } }), view, null, { tell: true, text: "" });
  assert.deepEqual([told(Status.Accepted).silence, told(Status.Accepted).told], [Silence.AlreadyAccepted, false]);
  assert.equal(told(Status.Paid).silence, Silence.AlreadyAccepted);
  assert.equal(told(Status.Rejected).silence, Silence.AlreadyAnswered);
  assert.equal(told(Status.Disputed).silence, Silence.Possible);
  // An acceptance that never left was not heard by anybody.
  assert.equal(told(Status.Rejected, answers({ allowed: [], history: [entry(Status.Accepted, Delivery.Failed), entry(Status.Rejected, Delivery.Sent)] })).silence, Silence.AlreadyAnswered);
  // The postman knows more than our summary.
  assert.equal(told(Status.Received, answers({ allowed: [Status.Paid], history: [entry(Status.Accepted, Delivery.Sent)] })).silence, Silence.AlreadyAccepted);
  // A message whose end is not known holds everything, but it does not mean that the supplier was told.
  assert.equal(told(Status.Received, answers({ allowed: [], can_decide: false, can_resolve: true, history: [entry(Status.Accepted, Delivery.Unknown)] })).silence, Silence.Possible);
});

test("approving tells nobody by itself and a changed account needs its tick", () => {
  const known = { account: null, details: null };
  const input = { verified: false };
  const plain = prepareApproval(receipt(), answers(), known, input);
  assert.deepEqual([plain.canTell, plain.told, plain.missing], [true, false, undefined]);
  assert.deepEqual(plain.request, { answer: { status: Status.Accepted, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "" });
  assert.ok(prepareApproval(receipt(), answers(), known, { ...input, tell: true }).request.notifySupplier);
  // Only the sender of a “billing with response” invoice asks for an answer.
  const asks = { account: null, details: { vatId: "", contact: [], asksResponse: true } };
  assert.ok(prepareApproval(receipt(), answers(), asks, input).told && !prepareApproval(receipt(), answers(), asks, { ...input, tell: false }).told);
  const changed = { account, details: null };
  assert.equal(prepareApproval(receipt(), answers(), changed, input).missing, tr("answer-missing-verified"));
  const verified = prepareApproval(receipt(), answers(), changed, { ...input, verified: true });
  assert.equal(verified.missing, undefined);
  assert.ok(!verified.seen && prepareApproval(receipt(), answers(), changed, { tell: true, verified: true }).seen, "the supplier may read it too");
  assert.equal(verified.request.approvalNote, "New account verified: SK3112000000198742637541");
  assert.equal(approvalNote(null), "");
  const paper = prepareApproval(receipt({ sender_participant_id: "" }), answers(), asks, { ...input, tell: true });
  assert.deepEqual([paper.silence, paper.told, paper.request.notifySupplier], [Silence.NotPeppol, false, false]);
  assert.equal(prepareApproval(receipt(), answers({ allowed: [Status.Paid] }), known, input).silence, Silence.AlreadyAnswered);
  // The supplier can not hear the same twice.
  assert.ok(!prepareApproval(receipt(), answers({ allowed: [Status.Paid] }), asks, input).told);
});

test("writes never replay", () => {
  assert.ok(isReadCommand("einvoicing_get_answers"));
  assert.ok(!isReadCommand("einvoicing_send_answer") && !isReadCommand("einvoicing_resolve_answer"));
});

test("a waiting answer can be closed by hand and a refused decision says so", () => {
  const queued = entry(Status.Rejected, Delivery.Queued);
  const view = answers({ allowed: [], can_decide: false, can_resolve: true, history: [queued] });
  const panel = (props: Answers) => renderToStaticMarkup(createElement(FindingPanel, { view: props, record() {} }));
  const waiting = panel(view);
  assert.ok(waiting.includes(tr("postman-confirm-queued", { answer: "Rejected", date: formatLocalDateTime(queued.created_at, "minute") })));
  assert.ok(waiting.includes(tr("postman-was-sent")) && waiting.includes(tr("postman-was-not-sent")));
  // An uncertain answer comes first, even when a later one waits.
  const unknown = entry(Status.Disputed, Delivery.Unknown, { created_at: "2026-11-30T10:00:00Z" });
  assert.match(panel({ ...view, history: [unknown, queued] }), /“Question”/);
  assert.equal(panel({ ...view, can_resolve: false }), "");
  // One sent from iPoštár’s website is not ours to close.
  const listed = entry(Status.Paid, Delivery.Queued, { created_at: "2026-12-02T10:00:00Z", from_postman: true });
  assert.match(panel({ ...view, history: [queued, listed] }), /“Rejected”/);
  assert.equal(panel({ ...view, history: [listed] }), "");

  const history = (props: Partial<Answers>) => renderToStaticMarkup(createElement(History, { view: { ...view, ...props } }));
  const problem = { kind: 4, message: tr("server-postman-why-limit"), until: "", since: "" } as const;
  assert.ok(history({ history: [listed] }).includes(tr("postman-answer-listed")) && !history({}).includes(tr("postman-answer-listed")));
  // iPoštár did not tell the approval. The saved one stays in sight.
  const untold = history({ state: View.Incomplete });
  assert.ok(untold.includes(tr("postman-review-pending")) && untold.includes(tr("postman-answer-incomplete")));
  const unsaved = history({ state: View.DecisionNotSaved, problem });
  for (const text of ["postman-decision-not-saved", "server-postman-why-limit", "postman-review-pending"]) assert.ok(unsaved.includes(tr(text)), text);
  assert.ok(!unsaved.includes(tr("postman-answer-changed")));
  assert.ok(history({ state: View.DecisionUncertain }).includes(tr("postman-decision-uncertain")));
  // Our own pause stopped this answer. It never left.
  const paused = history({ history: [entry(Status.Accepted, Delivery.RateLimited, { retry_after_seconds: 90 })] });
  assert.ok(paused.includes(tr("postman-answer-limited")) && paused.includes(tr("postman-answer-wait", { date: formatLocalDateTime("2026-12-01T10:02:00Z", "minute") })));
});

test("the history says who decided, what was sent and why some of it may be missing", () => {
  const sent = entry(Status.Rejected, Delivery.NotSupported, { answer: { status: Status.Rejected, reason_code: Reason.Quantity, reason: "Only two arrived." } });
  const view = answers({ state: View.LimitedHistory, history_read: HistoryRead.Incomplete, history: [sent],
    decision: { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "Check quantity" } });
  const render = (props: Partial<Answers> = {}) => renderToStaticMarkup(createElement(History, { view: { ...view, ...props } }));
  for (const text of ["Anna", "Check quantity", "Only two arrived.", "Contact them another way", tr("postman-history-incomplete")]) assert.ok(render().includes(text), text);
  assert.match(render({ history_read: HistoryRead.Forbidden }), /does not have permission/);
  assert.match(render({ history_read: HistoryRead.NotOffered }), /does not offer a history/);
  assert.match(render({ state: View.Offline, history_read: HistoryRead.TemporaryFailure, allowed: [] }), /iPoštár could not be checked.*try again/);
  // The note that went out with the decision stands there once.
  const once = render({ decision: { ...view.decision, note: sent.answer.reason } });
  assert.equal(once.split(sent.answer.reason).length, 2);
  assert.equal(approvalLine(receipt({ provider_approval: 3 }), view), `${tr("postman-review-rejected")} · Anna · ${formatLocalDateTime("2026-12-01T10:00:00Z", "minute")}`);
  // The page says why, unless a message to the supplier already does.
  assert.deepEqual([decisionNote(receipt({ provider_approval: 3 }), view), decisionNote(receipt())], ["Check quantity", ""]);
  assert.equal(decisionNote(receipt({ provider_approval: 3 }), { ...view, decision: { ...view.decision, note: sent.answer.reason } }), "");
  assert.equal(approvalLine(receipt({ provider_approval: 2 })), tr("postman-review-approved"));
  assert.equal(approvalLine(receipt({ provider_approval: 0 })), "");
});

test("the answers take a line only when there is one or the sender requires it", () => {
  const section = (item: ReturnType<typeof receipt>, asksResponse = false) => renderToStaticMarkup(createElement(AnswersSection, {
    item, asksResponse, mayAnswer: true, record() {}, answers: idle(),
  }));
  assert.equal(section(receipt()), "");
  assert.equal(section(receipt({ answer_summary: null }), true), "");
  assert.ok(section(receipt(), true).replace(/<[^>]*>/g, "").includes(tr("answer-asked-by", { side: "supplier", date: formatTemporal("2026-12-29") })));
  const told = section(receipt({ answer_summary: { environment: 2, latest: entry(Status.Disputed, Delivery.Sent), answer_by: "" } }));
  assert.ok(told.includes(tr("answer-section", { side: "supplier" })) && told.includes(tr("postman-answer-disputed")));
});

test("the last answer is told in one line without a deadline the law does not know", () => {
  const latest = entry(Status.Rejected, Delivery.Sandbox);
  const line = summaryText({ environment: 1, latest, answer_by: "2026-12-04" }, 3);
  assert.equal(line.split("Rejected").length, 2);
  assert.ok(line.includes("Test only") && !line.includes("2026"));
  assert.equal(summaryText({ environment: 2, latest: null, answer_by: "2026-12-04" }, 1), "");
});

test("the texts stand in four languages without a semicolon or a dash and nobody is called a supplier on a self-billed document", () => {
  const supplier = { en: /supplier/i, sk: /dodávateľ/i, cs: /dodavatel/i, hu: /szállító/i };
  const args = { number: "INV-4", date: "2026-12-04", iban: "SK31", text: "x", kind: "invoice", pays: "no", why: "off", year: "rok_2026" };
  for (const [locale, word] of Object.entries(supplier)) {
    const source = readFileSync(new URL(`./locales/${locale}.ftl`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /[;—–]/, locale);
    const bundle = new FluentBundle(locale, { useIsolating: false });
    assert.deepEqual(bundle.addResource(new FluentResource(source)), [], locale);
    for (const [, key] of source.matchAll(/^([a-z0-9-]+) = /gm)) {
      const say = (side: string) => {
        const errors: Error[] = [];
        const text = bundle.formatPattern(bundle.getMessage(key)!.value!, { ...args, side }, errors);
        assert.deepEqual(errors, [], `${locale}.${key}`);
        return text;
      };
      // These stand only on a document the supplier wrote.
      if (!/^answer-(iban|new)/.test(key)) assert.doesNotMatch(say("customer"), word, `${locale}.${key}`);
      say("supplier");
    }
  }
});

test("the two dialogs hold only what the decision needs", t => {
  const frame = loadSource("modules/einvoicing/answers/AnswerFrame") as typeof import("./AnswerFrame");
  const { ApproveInvoice } = loadSource("modules/einvoicing/answers/ApproveInvoice") as typeof import("./ApproveInvoice");
  const { RejectInvoice } = loadSource("modules/einvoicing/answers/RejectInvoice") as typeof import("./RejectInvoice");
  // A dialog is drawn only in a browser, its content does not need one.
  let copy: string | undefined;
  t.mock.method(frame, "AnswerFrame", (props: Parameters<typeof frame.AnswerFrame>[0]) => { copy = props.copy; return createElement("div", {}, props.children); });
  const props = { profile: "global", item: receipt(), facts: { details: null, account: null, vouched: null, settled: true, error: "", retry() {} }, done() {}, onClose() {},
    answers: idle(answers()) };
  const approve = renderToStaticMarkup(createElement(ApproveInvoice, props));
  assert.ok(approve.includes(tr("answer-approve-tell", { side: "supplier", pays: "yes" })) && copy === undefined);
  assert.doesNotMatch(approve, /<textarea|role="combobox"/);
  const reject = renderToStaticMarkup(createElement(RejectInvoice, props));
  assert.deepEqual([reject.match(/<textarea/g)!.length, reject.match(/role="combobox"/g)!.length], [1, 1]);
  assert.ok(copy!.startsWith("We reject invoice INV-4."));
});

test("telling the supplier of an approval that is already there needs no other click", t => {
  const frame = loadSource("modules/einvoicing/answers/AnswerFrame") as typeof import("./AnswerFrame");
  const { ApproveInvoice } = loadSource("modules/einvoicing/answers/ApproveInvoice") as typeof import("./ApproveInvoice");
  let shown!: Parameters<typeof frame.AnswerFrame>[0];
  t.mock.method(frame, "AnswerFrame", (props: typeof shown) => { shown = props; return createElement("div", {}, props.children); });
  const open = (approval: 1 | 2, view?: Answers) => {
    const html = renderToStaticMarkup(createElement(ApproveInvoice, { profile: "global", item: receipt({ provider_approval: approval }), answers: idle(view), done() {}, onClose() {},
      facts: { details: null, account: null, vouched: null, settled: true, error: "", retry() {} } }));
    return [html.includes('data-state="checked"'), shown.request.notifySupplier, shown.pointless];
  };
  // The message failed the first time. Before the postman answers it is known from our own data.
  const approved = answers({ decision: { approval: 2, decided_at: "", decided_by: "", note: "" }, history: [entry(Status.Accepted, Delivery.RateLimited)] });
  assert.deepEqual([open(2, approved), open(2), open(1, approved)], [[true, true, false], [true, true, false], [true, true, false]]);
  // An invoice that waits is still approved without a word.
  assert.deepEqual(open(1, answers()), [false, false, false]);
});

/** The texts of the dialogs and of the page as one person reads them. */
function reader(locale: string) {
  const bundle = new FluentBundle(locale, { useIsolating: false });
  for (const path of [`./locales/${locale}.ftl`, `../received/import/locales/${locale}.ftl`]) bundle.addResource(new FluentResource(readFileSync(new URL(path, import.meta.url), "utf8")));
  return (key: string, kind: string) => bundle.formatPattern(bundle.getMessage(key)!.value!, { kind, side: "supplier", iban: "SK31", why: "off", year: "rok_2026" });
}

test("in Hungarian a bank account is never called only “számla”, which is also an invoice", () => {
  const say = reader("hu");
  for (const key of ["answer-iban-changed", "answer-iban-verified", "answer-missing-verified", "answer-iban-note", "answer-iban-not-ours", "answer-iban-list", "answer-iban-help", "answer-iban-seen", "answer-iban-unknown",
    "received-import-approve-verified", "received-import-not-compared", "received-import-compare-failed"]) for (const kind of ["invoice", "credit"]) assert.match(say(key, kind), /bankszámlá|bankszámla/i, key);
});

test("the page says in every language that iPoštár lost the invoice or that the key may not see it", () => {
  for (const [locale, both, kept] of [["sk", /už nemá alebo (ju|ho) tento kľúč nesmie vidieť\./, "Rozhodnutie zostane uložené u vás."], ["cs", /už nemá nebo (ji|ho) tento klíč nesmí vidět\./, "Rozhodnutí zůstane uložené u vás."],
    ["en", /no longer has this (invoice|credit note) or this key is not allowed to see it\./, "The decision stays saved with you."], ["hu", /már nincs meg ez a (jóváíró )?számla, vagy ez a kulcs nem láthatja\./, "A döntés Önnél marad elmentve."]] as const) {
    const say = reader(locale);
    for (const kind of ["invoice", "credit"]) assert.ok(both.test(say("answer-gone", kind)) && say("answer-gone", kind).endsWith(kept), locale);
    // The message that did not go out gives the same reason.
    assert.match(readFileSync(new URL(`../postman/locales/${locale}.ftl`, import.meta.url), "utf8").match(/^postman-answer-missing = (.*)$/m)![1], both);
  }
});

test("every language says where a decision was saved", () => {
  for (const [locale, approved, rejected] of [["sk", "Schválené v Kompresse", "Odmietnuté v Kompresse"], ["cs", "Schváleno v Kompressu", "Odmítnuto v Kompressu"],
    ["en", "Approved in Kompress", "Rejected in Kompress"], ["hu", "Jóváhagyva a Kompress programban", "Elutasítva a Kompress programban"]] as const) {
    const say = reader(locale);
    assert.deepEqual([say("answer-approved-here", "invoice"), say("answer-rejected-here", "invoice")], [approved, rejected], locale);
  }
});

test("a credit note is not spoken of as an invoice", () => {
  const say = reader("sk");
  for (const [key, invoice, credit] of [["answer-decision-approved", "Schválená.", "Schválený."], ["answer-decision-rejected", "Odmietnutá.", "Odmietnutý."],
    ["answer-change-approved", "Zmeniť na schválenú", "Zmeniť na schválený"], ["answer-change-rejected", "Zmeniť na odmietnutú", "Zmeniť na odmietnutý"],
    ["answer-reject-accepted", "Dodávateľovi ste už oznámili, že ju prijímate. Kontaktujte ho priamo.", "Dodávateľovi ste už oznámili, že ho prijímate. Kontaktujte ho priamo."],
    ["received-import-approve-too", "Zároveň schváliť faktúru", "Zároveň schváliť dobropis"], ["received-import-approve-verified", "Nový účet je overený, zároveň schváliť faktúru", "Nový účet je overený, zároveň schváliť dobropis"]]) {
    assert.deepEqual([say(key, "invoice"), say(key, "credit")], [invoice, credit], key);
  }
  assert.doesNotMatch(say("answer-end-not-peppol", "credit"), /faktúra/i);
});

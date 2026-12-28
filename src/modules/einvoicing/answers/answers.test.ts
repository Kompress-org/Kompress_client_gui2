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
const { codeOf, combined, defaultWanted, Delivery, DoubtfulIban, finishedMessage, HistoryRead, Reason, reasons, Status, subjects,
  summaryText, View, Wanted, wantedChoices } = model;
const { AnswersSection, FindingPanel, History, approvalLine } = loadSource("modules/einvoicing/answers/AnswerHistory") as typeof import("./AnswerHistory");
const { approvalNote, prepareApproval, prepareRejection, Silence } =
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
    for (const tell of [true, false]) for (const wanted of [undefined, ...Object.values(Wanted)]) {
      check(prepareRejection(document, undefined, null, { tell, note: "for us", subject, wanted, text }));
    }
  }
  assert.ok(sent > 200);
});

test("reasons that mean nothing wrong or a partial payment are never offered for a rejection", () => {
  assert.equal(Object.keys(reasons).length, 14);
  assert.deepEqual(new Set(subjects.map(codeOf)), new Set(Object.values(Reason).filter(code => code !== Reason.NoIssue && code !== Reason.PartialPayment)));
  assert.equal(subjects.at(-1), Reason.Other);
  assert.equal(codeOf(DoubtfulIban), Reason.Other);
});

test("a rejection asks for what the kind and the reason need, in one readable message", () => {
  assert.equal(defaultWanted(1, null), Wanted.Corrected);
  assert.equal(defaultWanted(1, Reason.UnknownRecipient), Wanted.Credit);
  assert.equal(defaultWanted(1, Reason.UnrecognizedTransaction), Wanted.Credit);
  assert.equal(defaultWanted(2, Reason.UnknownRecipient), Wanted.Document);
  assert.ok(!wantedChoices(2).includes(Wanted.Corrected) && wantedChoices(1).includes(Wanted.Part));
  assert.equal(finishedMessage(Reason.Price, " Agreed was 10 EUR ", Wanted.Corrected),
    "Agreed was 10 EUR. Please cancel the invoice with a credit note and send a corrected one.");
  assert.equal(finishedMessage(DoubtfulIban, "", Wanted.Nothing), "Incorrect or unverified IBAN.");
  assert.equal(finishedMessage(Reason.Other, "Why twice?", Wanted.Nothing), "Why twice?");
});

test("a rejection tells the supplier by default, needs a reason and never sends a note for us", () => {
  const start = { tell: true, note: "Boss said no", text: "" };
  const empty = prepareRejection(receipt(), undefined, null, start);
  assert.ok(empty.told && empty.subject === null && empty.missing === tr("answer-missing-reason"));
  const other = prepareRejection(receipt(), undefined, null, { ...start, subject: Reason.Other });
  assert.equal(other.missing, tr("answer-missing-message"));
  const price = prepareRejection(receipt(), undefined, null, { ...start, subject: Reason.Price });
  assert.equal(price.missing, undefined);
  assert.deepEqual(price.request, { answer: { status: Status.Rejected, reason_code: Reason.Price, reason: price.message }, notifySupplier: true, approvalNote: "" });
  // A changed account is the reason already.
  const iban = prepareRejection(receipt(), undefined, account, start);
  assert.ok(iban.subject === DoubtfulIban && !iban.missing && iban.message.startsWith("Incorrect or unverified IBAN. Please cancel"));
  // The person can still say that it is about something else.
  assert.equal(prepareRejection(receipt(), undefined, account, { ...start, subject: Reason.Price }).subject, Reason.Price);
  const silent = prepareRejection(receipt(), undefined, null, { ...start, tell: false, subject: Reason.Price, text: "Too much" });
  assert.deepEqual(silent.request, { answer: { status: Status.Rejected, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "Boss said no" });
  assert.equal(silent.missing, undefined);
});

test("without an approval at the account a rejection is only a message", () => {
  const alone = prepareRejection(receipt({ provider_approval: 0 }), undefined, null, { tell: false, note: "x", subject: Reason.Price, text: "" });
  assert.ok(!alone.decides && alone.told && alone.request.notifySupplier && alone.request.approvalNote === "");
});

test("a supplier who heard that we accept is not told of a rejection any more", () => {
  const told = (status: Entry["answer"]["status"], view?: Answers) => prepareRejection(receipt({ provider_approval: 2,
    answer_summary: { environment: 2, latest: entry(status, Delivery.Sent), answer_by: "" } }), view, null, { tell: true, note: "", text: "" });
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
  const input = { note: " Checked ", verified: false };
  const plain = prepareApproval(receipt(), answers(), known, input);
  assert.deepEqual([plain.canTell, plain.told, plain.missing], [true, false, undefined]);
  assert.deepEqual(plain.request, { answer: { status: Status.Accepted, reason_code: null, reason: "" }, notifySupplier: false, approvalNote: "Checked" });
  assert.ok(prepareApproval(receipt(), answers(), known, { ...input, tell: true }).request.notifySupplier);
  // Only the sender of a “billing with response” invoice asks for an answer.
  const asks = { account: null, details: { vatId: "", contact: [], asksResponse: true } };
  assert.ok(prepareApproval(receipt(), answers(), asks, input).told && !prepareApproval(receipt(), answers(), asks, { ...input, tell: false }).told);
  const changed = { account, details: null };
  assert.equal(prepareApproval(receipt(), answers(), changed, input).missing, tr("answer-missing-verified"));
  const verified = prepareApproval(receipt(), answers(), changed, { ...input, verified: true });
  assert.equal(verified.missing, undefined);
  assert.equal(verified.request.approvalNote, "New account verified: SK3112000000198742637541\nChecked");
  assert.equal(approvalNote(null, ""), "");
  const paper = prepareApproval(receipt({ sender_participant_id: "" }), answers(), asks, { ...input, tell: true });
  assert.deepEqual([paper.silence, paper.told, paper.request.notifySupplier], [Silence.NotPeppol, false, false]);
  assert.equal(prepareApproval(receipt(), answers({ allowed: [Status.Paid] }), known, input).silence, Silence.AlreadyAnswered);
  // The supplier can not hear the same twice.
  assert.ok(!prepareApproval(receipt(), answers({ allowed: [Status.Paid] }), asks, input).told);
});

test("writes never replay", () => {
  assert.ok(isReadCommand("einvoicing_get_answers"));
  assert.ok(!isReadCommand("einvoicing_send_answer") && !isReadCommand("einvoicing_resolve_answer"));
  assert.ok(combined(3, Status.Accepted) && !combined(0, Status.Rejected) && !combined(1, Status.Disputed));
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
  assert.equal(approvalLine(receipt({ provider_approval: 2 })), tr("postman-review-approved"));
  assert.equal(approvalLine(receipt({ provider_approval: 0 })), "");
});

test("the answers take a line only when there is one or the sender requires it", () => {
  const section = (item: ReturnType<typeof receipt>, asksResponse = false) => renderToStaticMarkup(createElement(AnswersSection, {
    item, asksResponse, mayAnswer: true, record() {}, answers: { work: "", error: "", current: () => ({ work: "", error: "" }), read: async () => {}, send: async () => undefined, record: async () => undefined },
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
  const args = { number: "INV-4", date: "2026-12-04", iban: "SK31", text: "x", kind: "invoice", pays: "no" };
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

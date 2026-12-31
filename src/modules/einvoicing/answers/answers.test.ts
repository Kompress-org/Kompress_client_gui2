import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Deciding } from "./decisions";
import type { Answers, Entry } from "./model";
import type { InvoiceFacts } from "./useInvoiceFacts";
import { checklist, receipt } from "../received/testDocument.ts";

const model = loadSource("modules/einvoicing/answers/model") as typeof import("./model");
const { codeOf, Delivery, DoubtfulIban, HistoryRead, Reason, reasons, requestText, sentences, Status, subjects, summaryText, View } = model;
const { AnswersSection, decisionLine, FindingPanel, History } = loadSource("modules/einvoicing/answers/AnswerHistory") as typeof import("./AnswerHistory");
const { approvalNote, prepareApproval, prepareRejection, Silence, silenceText } =
  loadSource("modules/einvoicing/answers/decisions") as typeof import("./decisions");
const { UncomparedAccount } = loadSource("modules/einvoicing/answers/InvoiceFacts") as typeof import("./InvoiceFacts");
const { finishedMessage } = loadSource("modules/einvoicing/answers/Undelivered") as typeof import("./Undelivered");
const { translate: tr } = loadSource("i18n") as typeof import("../../../i18n");
const { formatLocalDateTime, formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");
const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");

const entry = (status: Entry["answer"]["status"], delivery: Entry["delivery"], changes: Partial<Entry> = {}): Entry => ({
  answer: { status, reason_code: null, reason: "" }, created_at: "2026-12-01T10:00:00Z", delivery, saved_decision: null, resolution: null,
  retry_after_seconds: null, from_postman: false, decision_only: false, ...changes,
});
const answers = (changes: Partial<Answers> = {}): Answers => ({
  allowed: Object.values(Status), can_decide: true, revision: "a", state: View.Current, history_read: HistoryRead.Complete, can_resolve: false, problem: null,
  decision: { approval: 1, decided_at: "", decided_by: "", note: "" }, summary: { environment: 2, latest: null, answer_by: "" }, history: [], ...changes,
});
const idle = (view?: Answers) => ({ view, work: "" as const, error: "", read: async () => {}, record: async () => undefined });
const plainFacts = { account: null, details: null };
const asking = { account: null, details: { vatId: "", contact: [], asksResponse: true } };
const section = (view: Answers | undefined, item = receipt(), facts: Parameters<typeof AnswersSection>[0]["facts"] = plainFacts) =>
  renderToStaticMarkup(createElement(AnswersSection, { item, facts, mayAnswer: true, record() {}, answers: idle(view) }));
const sure = { account: null, uncompared: false };
const account = { ibans: ["SK3112000000198742637541"], before: { ibans: ["SK0212000000009876545671"], number: "INV-1", date: "2026-11-01" } };
const changed = { account, uncompared: false };

/** The checking rules T111 of Peppol, and that Other says what it means. */
function meetsRules({ status, reason_code, reason }: NonNullable<Deciding["tellSupplier"]>) {
  const clarified = status === Status.Rejected || status === Status.Disputed || status === Status.Conditional;
  assert.ok(!clarified || reason_code !== null, "R001");
  assert.ok(!clarified || reason_code !== Reason.NoIssue, "no problem is no reason");
  assert.ok(reason_code !== Reason.Other || !!reason.trim(), "R002");
  assert.ok(reason_code !== Reason.PartialPayment || (status === Status.Paid && !!reason.trim()), "R004 and R005");
}

test("whatever a person fills in meets the rules of Peppol or can not be sent yet", () => {
  let sent = 0;
  for (const text of ["", "  ", "Only two arrived"]) for (const subject of [undefined, ...subjects]) for (const tell of [true, false]) for (const kind of [1, 2, 3] as const) {
    const { request, missing } = prepareRejection(receipt({ kind }), undefined, null, { tell, subject, text });
    if (missing) continue;
    sent++;
    assert.equal(!!request.tellSupplier, tell);
    if (request.tellSupplier) meetsRules(request.tellSupplier);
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

test("a rejection told to the supplier needs a reason and shows exactly what they read", () => {
  const start = { tell: true, text: "" };
  const empty = prepareRejection(receipt(), undefined, null, start);
  assert.ok(empty.told && empty.subject === null && empty.missing === tr("answer-missing-reason") && empty.words === "");
  const other = prepareRejection(receipt(), undefined, null, { ...start, subject: Reason.Other });
  assert.equal(other.missing, tr("answer-missing-message"));
  const price = prepareRejection(receipt(), undefined, null, { tell: true, subject: Reason.Price, text: "Agreed was 10 EUR" });
  const message = "Agreed was 10 EUR. Please cancel the invoice with a credit note and send a corrected one.";
  assert.deepEqual([price.missing, price.words], [undefined, `Incorrect price. ${message}`]);
  // The same words stay with our own decision.
  assert.deepEqual(price.request, { approval: 3, note: price.words, tellSupplier: { status: Status.Rejected, reason_code: Reason.Price, reason: message }, verifiedIbans: [] });
  // A changed account is the reason already.
  const iban = prepareRejection(receipt(), undefined, account, start);
  assert.ok(iban.subject === DoubtfulIban && !iban.missing && iban.words.startsWith("Incorrect or unverified IBAN. Please cancel"));
  assert.equal(iban.words, iban.request.tellSupplier!.reason);
  // The person can still say that it is about something else.
  assert.equal(prepareRejection(receipt(), undefined, account, { ...start, subject: Reason.Price }).subject, Reason.Price);
});

test("a rejection nobody is told about keeps the reason and the text with the decision", () => {
  const silent = (input: Parameters<typeof prepareRejection>[3], change: typeof account | null = null) => prepareRejection(receipt(), undefined, change, input);
  const price = silent({ tell: false, subject: Reason.Price, text: "Too much" });
  assert.deepEqual(price.request, { approval: 3, note: "Incorrect price. Too much.", tellSupplier: null, verifiedIbans: [] });
  assert.equal(silent({ tell: false, text: "" }, account).request.note, "Incorrect or unverified IBAN.");
  const nothing = silent({ tell: false, text: "" });
  assert.deepEqual([nothing.missing, nothing.request.note], [undefined, ""]);
});

test("a decision is saved with us whatever iPoštár says, only the message depends on it", () => {
  const quiet = { approval: 3, note: "Incorrect price.", tellSupplier: null, verifiedIbans: [] };
  const input = { tell: true, subject: Reason.Price, text: "" };
  const kept = entry(Status.Rejected, Delivery.NotFound, { saved_decision: { approval: 3, decided_at: "", decided_by: "Anna", note: "" } });
  const said = [entry(Status.Received, Delivery.Sent)];
  for (const [silence, item, view] of [
    [Silence.Gone, receipt(), answers({ state: View.NotFound, allowed: [] })],
    // iPoštár deleted the content and keeps only the row.
    [Silence.Gone, receipt(), answers({ allowed: [], history: [kept] })],
    [Silence.NotPeppol, receipt({ sender_participant_id: "" }), undefined],
    [Silence.NoAnswers, receipt({ answer_summary: null }), undefined],
    // It can not tell yet what its postman passes on.
    [Silence.NotHere, receipt({ answer_summary: null, not_fetched: true }), undefined], [Silence.NotHere, receipt({ answer_summary: null, settled: false }), undefined],
    [Silence.AlreadyAnswered, receipt(), answers({ allowed: [Status.Paid], history: said })],
    [Silence.Unknown, receipt(), answers({ allowed: [], can_decide: false, can_resolve: true, history: [entry(Status.Accepted, Delivery.Unknown)] })],
  ] as [Exclude<typeof Silence[keyof typeof Silence], "">, ReturnType<typeof receipt>, Answers | undefined][]) {
    const rejection = prepareRejection(item, view, null, input), approval = prepareApproval(item, view, sure, { tell: true, verified: false });
    assert.deepEqual([rejection.silence, rejection.request, rejection.missing], [silence, quiet, undefined], silence);
    assert.deepEqual([approval.silence, approval.told, approval.request], [silence, false, { approval: 2, note: "", tellSupplier: null, verifiedIbans: [] }], silence);
    assert.doesNotMatch(silenceText(silence, { side: "supplier", kind: "invoice" }), /⟪/);
  }
  // A postman nobody reaches now is no reason either, our own data say what is likely.
  assert.ok(prepareRejection(receipt(), answers({ state: View.Offline, allowed: [], can_decide: false }), null, input).told);
  assert.ok(prepareApproval(receipt(), undefined, sure, { tell: true, verified: false }).told);
});

test("only a message takes a line on the page, a decision alone does not", () => {
  const saved = (approval: 2 | 3, decided_at: string, changes: Partial<Entry> = {}) => entry(approval === 2 ? Status.Accepted : Status.Rejected, Delivery.NotSent, {
    created_at: decided_at, decision_only: true, saved_decision: { approval, decided_at, decided_by: approval === 2 ? "Anna" : "Boris", note: approval === 3 ? "Too much" : "" }, ...changes });
  const older = saved(3, "2026-12-01T10:00:00Z"), present = saved(2, "2026-12-28T10:00:00Z");
  const item = receipt({ checklist: checklist(4, 4, 2, { decision: { ...present.saved_decision!, approval: 2, postman_waiting: false, postman_refused: "", verified_ibans: [] } }) });
  const view = (...history: Entry[]) => answers({ decision: present.saved_decision!, history });
  assert.equal(section(view(present), item), "");
  // An older decision stays in sight, wherever it was made. The present one stands on the page already.
  for (const other of [older, { ...older, decision_only: false, from_postman: true }, { ...older, decision_only: false, delivery: Delivery.NotFound }]) {
    const html = section(view(other, present), item);
    assert.ok(html.includes(tr("answer-earlier")) && html.includes("Boris") && html.includes("Too much") && !html.includes("Anna"));
    assert.ok(!html.includes(tr("answer-section", { side: "supplier" })) && !html.includes(tr("postman-answer-not-sent")));
  }
  assert.match(section(view(entry(Status.Disputed, Delivery.Sent), older, present), item), /Question/);
  // A message that was not sent stays one.
  assert.ok(section(view(entry(Status.Rejected, Delivery.NotSent), present), item).includes(tr("postman-answer-not-sent")));
});

test("a decision only Kompress knows is never called one of iPoštár", () => {
  const ours = { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "" } as const, theirs = { ...ours, approval: 2, decided_by: "Boris" } as const;
  const history = (...entries: Entry[]) => renderToStaticMarkup(createElement(History, { view: answers({ history: entries }) }));
  for (const changes of [{ decision_only: true }, { delivery: Delivery.NotFound }]) assert.match(history(entry(Status.Rejected, Delivery.NotSent, { saved_decision: ours, ...changes })), /Rejected in Kompress/);
  const both = history(entry(Status.Accepted, Delivery.NotSent, { from_postman: true, saved_decision: theirs }), entry(Status.Rejected, Delivery.NotSent, { saved_decision: ours, decision_only: true }));
  assert.ok(both.includes("Rejected in Kompress") && both.includes("Approved at iPoštár"));
});

test("the page says what was decided, by whom and when, as far as it is known", () => {
  const line = (approval: 2 | 3, changes = {}, kind: 1 | 2 = 1) => { const summary = checklist(4, 4, approval); return decisionLine(receipt({ kind, checklist: { ...summary, decision: { ...summary.decision!, ...changes } } })); };
  const date = formatLocalDateTime("2026-12-28T10:00:00Z", "minute");
  assert.equal(line(2), `Approved. Jana Hronská · ${date}`);
  // One made at iPoštár or long ago may miss the name and the time.
  assert.deepEqual([line(3, { decided_by: "", decided_at: "" }), line(3, { decided_by: "" })], ["Rejected.", `Rejected. ${date}`]);
  assert.equal(decisionLine(receipt()), "");
});

test("a supplier who does not know the decision is told of on the page, with the whole message to hand over", () => {
  const rejection = (delivery: Entry["delivery"], changes: Partial<Entry> = {}) => entry(Status.Rejected, delivery, { answer: { status: Status.Rejected, reason_code: Reason.Price, reason: "Agreed was 10 EUR." }, ...changes });
  const facts = { account: null, details: { vatId: "", contact: ["+421 900 000 133"], asksResponse: false } };
  const shown = (message: Entry, item = receipt()) => section(answers({ history: [message], summary: { environment: 2, latest: message, answer_by: "" } }), item, facts);
  assert.equal(finishedMessage(receipt(), rejection(Delivery.NotSupported)), "We reject invoice INV-4. Incorrect price. Agreed was 10 EUR.");
  const alone = shown(rejection(Delivery.NotSupported));
  assert.ok(alone.startsWith("<details open") && alone.includes("We reject invoice INV-4.") && alone.includes("+421 900 000 133"));
  // Whoever changed the account may have written the contact too.
  const doubtful = shown(rejection(Delivery.NotSupported), receipt({ warnings: [{ kind: { ProviderWarning: { code: 1, severity: 1, unknown_code: "", message: "" } } }] }));
  assert.ok(!doubtful.includes("+421 900 000 133") && doubtful.includes(tr("answer-contact-known")));
  const failed = shown(rejection(Delivery.Failed));
  assert.ok(failed.startsWith("<details open") && failed.includes("The supplier was not told, the message did not go out.") && !failed.includes("We reject"));
  for (const calm of [rejection(Delivery.Sent), rejection(Delivery.Queued), rejection(Delivery.NotSent, { resolution: { finding: 2, recorded_by: "Anna", recorded_at: "2026-12-02T10:00:00Z" } })]) assert.doesNotMatch(shown(calm), /^<details open/);
  assert.match(shown(rejection(Delivery.Unknown)), /^<details open/);
  // Another decision counts by now, so nobody has to do anything about it.
  const never = rejection(Delivery.NotSent);
  assert.ok(shown(never).startsWith("<details open") && shown(never, receipt({ checklist: checklist(4, 4, 3) })).startsWith("<details open"));
  assert.match(shown(never, receipt({ checklist: checklist(4, 4, 2) })), /^<details class/);
});

test("a supplier who heard that we accept is not told of a rejection any more", () => {
  const told = (status: Entry["answer"]["status"], view?: Answers) => prepareRejection(receipt({ checklist: checklist(0, 4, 2),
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
  assert.equal(told(Status.Received, answers({ allowed: [], can_decide: false, can_resolve: true, history: [entry(Status.Accepted, Delivery.Unknown)] })).silence, Silence.Unknown);
});

test("approving tells nobody by itself and a changed account needs its tick", () => {
  const input = { tell: false, verified: false };
  const plain = prepareApproval(receipt(), answers(), sure, input);
  assert.deepEqual([plain.silence, plain.told, plain.missing], [Silence.Possible, false, undefined]);
  assert.deepEqual(plain.request, { approval: 2, note: "", tellSupplier: null, verifiedIbans: [] });
  assert.deepEqual(prepareApproval(receipt(), answers(), sure, { ...input, tell: true }).request.tellSupplier, { status: Status.Accepted, reason_code: null, reason: "" });
  assert.equal(prepareApproval(receipt(), answers(), changed, input).missing, tr("answer-missing-verified"));
  const verified = prepareApproval(receipt(), answers(), changed, { ...input, verified: true });
  assert.equal(verified.missing, undefined);
  assert.ok(!verified.seen && prepareApproval(receipt(), answers(), changed, { tell: true, verified: true }).seen, "the supplier may read it too");
  assert.equal(verified.request.note, "New account verified: SK3112000000198742637541");
  assert.deepEqual(verified.request.verifiedIbans, account.ibans);
  assert.equal(approvalNote(receipt(), sure), "");
  // When nobody could compare the account the person can go on too, with a tick and a note of its own.
  const uncompared = { account: null, uncompared: true };
  assert.equal(prepareApproval(receipt(), answers(), uncompared, input).missing, tr("answer-missing-verified"));
  const checked = prepareApproval(receipt(), answers(), uncompared, { ...input, verified: true });
  assert.deepEqual([checked.missing, checked.request.note, checked.request.verifiedIbans], [undefined, "Account verified: SK3112000000198742637541", receipt().ibans]);
  assert.equal(prepareApproval(receipt(), answers({ allowed: [Status.Paid] }), sure, input).silence, Silence.AlreadyAnswered);
  // The supplier can not hear the same twice.
  assert.ok(!prepareApproval(receipt(), answers({ allowed: [Status.Paid] }), sure, { ...input, tell: true }).told);
});

test("writes never replay", () => {
  assert.ok(isReadCommand("einvoicing_get_answers"));
  assert.ok(isReadCommand("einvoicing_get_checklist"));
  for (const write of ["einvoicing_decide", "einvoicing_create_missing", "einvoicing_set_item_needed", "einvoicing_resolve_answer"]) assert.ok(!isReadCommand(write), write);
});

test("a waiting answer can be closed by hand", () => {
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
  assert.ok(history({ history: [listed] }).includes(tr("postman-answer-listed")) && !history({}).includes(tr("postman-answer-listed")));
  assert.ok(history({ state: View.Incomplete }).includes(tr("postman-answer-incomplete")));
  // Our own pause stopped this answer. It never left.
  const paused = history({ history: [entry(Status.Accepted, Delivery.RateLimited, { retry_after_seconds: 90 })] });
  assert.ok(paused.includes(tr("postman-answer-limited")) && paused.includes(tr("postman-answer-wait", { date: formatLocalDateTime("2026-12-01T10:02:00Z", "minute") })));
});

test("the history says who decided, what was sent and why some of it may be missing", () => {
  const sent = entry(Status.Rejected, Delivery.NotSupported, { answer: { status: Status.Rejected, reason_code: Reason.Quantity, reason: "Only two arrived." } });
  const view = answers({ state: View.LimitedHistory, history_read: HistoryRead.Incomplete, history: [sent],
    decision: { approval: 3, decided_at: "2026-12-01T10:00:00Z", decided_by: "Anna", note: "Check quantity" } });
  const render = (props: Partial<Answers> = {}) => renderToStaticMarkup(createElement(History, { view: { ...view, ...props } }));
  for (const text of ["Only two arrived.", "Contact them another way", tr("postman-history-incomplete")]) assert.ok(render().includes(text), text);
  assert.match(render({ history_read: HistoryRead.Forbidden }), /does not have permission/);
  assert.match(render({ history_read: HistoryRead.NotOffered }), /does not offer a history/);
  assert.match(render({ state: View.Offline, history_read: HistoryRead.TemporaryFailure, allowed: [] }), /iPoštár could not be checked.*try again/);
});

test("the answers take a line only when there is one or the sender requires it", () => {
  assert.equal(section(undefined), "");
  assert.equal(section(undefined, receipt({ answer_summary: null }), asking), "");
  assert.ok(section(undefined, receipt(), asking).replace(/<[^>]*>/g, "").includes(tr("answer-asked-by", { side: "supplier", date: formatTemporal("2026-12-29") })));
  const told = section(undefined, receipt({ answer_summary: { environment: 2, latest: entry(Status.Disputed, Delivery.Sent), answer_by: "" } }));
  assert.ok(told.includes(tr("answer-section", { side: "supplier" })) && told.includes(tr("postman-answer-disputed")));
});

test("the last answer is told in one line", () => {
  assert.equal(summaryText(entry(Status.Rejected, Delivery.Sandbox), 1), "Rejected · Test only");
});

test("the texts stand in four languages without a semicolon or a dash and nobody is called a supplier on a self-billed document", () => {
  const supplier = { en: /supplier/i, sk: /dodávateľ/i, cs: /dodavatel/i, hu: /szállító/i };
  const args = { number: "INV-4", date: "2026-12-04", iban: "SK31", text: "x", kind: "invoice", pays: "no", count: 2, reason: "x" };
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

/** A dialog is drawn only in a browser, its content does not need one. */
function dialog(t: TestContext, name: "ApproveInvoice" | "RejectInvoice", item = receipt(), { view, open = 0, facts }: { view?: Answers; open?: number; facts?: Partial<InvoiceFacts> } = {}) {
  const frame = loadSource("modules/einvoicing/answers/AnswerFrame") as typeof import("./AnswerFrame");
  const { ApproveInvoice } = loadSource("modules/einvoicing/answers/ApproveInvoice") as typeof import("./ApproveInvoice");
  const { RejectInvoice } = loadSource("modules/einvoicing/answers/RejectInvoice") as typeof import("./RejectInvoice");
  let shown!: Parameters<typeof frame.AnswerFrame>[0];
  t.mock.method(frame, "AnswerFrame", (props: typeof shown) => { shown = props; return createElement("div", {}, props.children); });
  const html = renderToStaticMarkup(createElement({ ApproveInvoice, RejectInvoice }[name], { profile: "global", item, view, open, decide: async () => {}, done() {}, onClose() {},
    facts: { details: null, account: null, settled: true, error: "", retry() {}, ...facts } }));
  return { html, shown };
}

test("the two dialogs hold only what the decision needs", t => {
  const approve = dialog(t, "ApproveInvoice").html;
  assert.ok(approve.includes(tr("answer-approve-tell", { side: "supplier", pays: "yes" })));
  assert.doesNotMatch(approve, /<textarea|role="combobox"|data-state="checked"/);
  const reject = dialog(t, "RejectInvoice").html;
  assert.deepEqual([reject.match(/<textarea/g)!.length, reject.match(/role="combobox"/g)!.length], [1, 1]);
  assert.doesNotMatch(reject, /data-state="checked"/);
});

test("rejecting tells nobody by itself, and telling of a rejection that is already there needs no other click", t => {
  const open = (item: ReturnType<typeof receipt>) => {
    const { html, shown } = dialog(t, "RejectInvoice", item);
    return [html.includes('role="checkbox"'), html.includes('data-state="checked"'), !!shown.request.tellSupplier, shown.pointless, shown.label];
  };
  assert.deepEqual(open(receipt()), [true, false, false, false, "Reject"]);
  assert.ok(dialog(t, "RejectInvoice").html.includes(tr("answer-reject-silent", { side: "supplier" })));
  // A rejection that changes an approval is silent too.
  assert.deepEqual(open(receipt({ checklist: checklist(4, 4, 2) })), [true, false, false, false, "Change to rejected"]);
  // The person chose the message on the page, so there is nothing left to tick.
  assert.deepEqual(open(receipt({ checklist: checklist(4, 4, 3) })), [false, false, true, false, "Tell the supplier"]);
});

test("approving with open things asks first, rejecting does not", t => {
  const { html, shown } = dialog(t, "ApproveInvoice", receipt(), { open: 2 });
  assert.ok(html.includes("2 things are not linked. Approve anyway?") && shown.label === "Approve anyway" && !shown.pointless);
  assert.ok(dialog(t, "ApproveInvoice", receipt(), { open: 1 }).html.includes("1 thing is not linked."));
  assert.deepEqual([dialog(t, "ApproveInvoice").shown.label, dialog(t, "RejectInvoice", receipt(), { open: 2 }).shown.label], ["Approve", "Reject"]);
  assert.doesNotMatch(dialog(t, "RejectInvoice", receipt(), { open: 2 }).html, /not linked/);
});

test("a dialog says what is decided already, also when a colleague was faster", t => {
  const decided = (approval: 2 | 3, note: string) => receipt({ checklist: checklist(4, 4, approval, { decision: { approval, decided_at: "2026-12-28T10:00:00Z", decided_by: "Peter Lipták", note, postman_waiting: false, postman_refused: "", verified_ibans: [] } }) });
  for (const [name, item, label] of [["ApproveInvoice", decided(3, "The goods did not arrive"), "Change to approved"], ["RejectInvoice", decided(2, "Checked with the store"), "Change to rejected"]] as const) {
    const { html, shown } = dialog(t, name, item);
    for (const text of [decisionLine(item), "Peter Lipták", item.checklist!.decision!.note]) assert.ok(html.includes(text), text);
    // The other decision is not to be overlooked.
    assert.ok(html.includes("bg-warning-surface") && shown.label === label);
  }
  // The same decision informs only, and without one there is nothing to say.
  assert.ok(!dialog(t, "RejectInvoice", decided(3, "Too much")).html.includes("bg-warning-surface"));
  assert.ok(!dialog(t, "ApproveInvoice").html.includes("Hronsk"));
});

test("approving is never blocked because earlier invoices can not be read", t => {
  const { shown } = dialog(t, "ApproveInvoice", receipt(), { facts: { error: "The server did not answer." } });
  assert.ok(shown.verified && !shown.verified.checked && !shown.waiting && shown.missing === tr("answer-missing-verified"));
  const box = (verified?: typeof shown.verified) => renderToStaticMarkup(createElement(UncomparedAccount, { error: "The server did not answer.", retry() {}, verified }));
  for (const text of [tr("received-page-compare-failed"), "The server did not answer.", tr("answer-iban-checked")]) assert.ok(box(shown.verified).includes(text), text);
  assert.ok(!box().includes(tr("answer-iban-checked")));
  // Only a comparison that still runs is waited for.
  assert.ok(dialog(t, "ApproveInvoice", receipt(), { facts: { settled: false } }).shown.waiting);
});

test("the promise to pay is never ticked by the program, also when the supplier asks for an answer", t => {
  const { html, shown } = dialog(t, "ApproveInvoice", receipt(), { facts: { details: { vatId: "", contact: [], asksResponse: true } } });
  assert.ok(html.includes(tr("answer-approve-tell", { side: "supplier", kind: "invoice", pays: "yes" })) && !html.includes('data-state="checked"') && !shown.request.tellSupplier);
});

test("telling the supplier of an approval that is already there needs no other click", t => {
  const open = (item: ReturnType<typeof receipt>, view?: Answers) => {
    const { html, shown } = dialog(t, "ApproveInvoice", item, { view, open: 2 });
    return [html.includes('data-state="checked"'), !!shown.request.tellSupplier, shown.pointless, shown.label, html.includes("not linked")];
  };
  // The message failed the first time. Before the postman answers it is known from our own data.
  const approved = receipt({ checklist: checklist(2, 4, 2) }), failed = answers({ history: [entry(Status.Accepted, Delivery.RateLimited)] });
  for (const view of [failed, undefined]) assert.deepEqual(open(approved, view), [false, true, false, "Tell the supplier", false]);
  // An invoice nobody decided about is still approved without a word.
  assert.deepEqual(open(receipt(), answers()), [false, false, false, "Approve anyway", true]);
  // One that changed since is approved again, and the supplier is told only when the person wants it.
  assert.deepEqual(open(receipt({ checklist: checklist(4, 4, 2, { changed_since_decision: true }) }), answers()), [false, false, false, "Approve anyway", true]);
});

/** The texts of the dialogs and of the page as one person reads them. */
function reader(locale: string) {
  const bundle = new FluentBundle(locale, { useIsolating: false });
  for (const path of [`./locales/${locale}.ftl`, `../received/page/locales/${locale}.ftl`]) bundle.addResource(new FluentResource(readFileSync(new URL(path, import.meta.url), "utf8")));
  return (key: string, kind: string) => bundle.formatPattern(bundle.getMessage(key)!.value!, { kind, side: "supplier", iban: "SK31" });
}

test("in Hungarian a bank account is never called only “számla”, which is also an invoice", () => {
  const say = reader("hu");
  for (const key of ["answer-iban-changed", "answer-iban-verified", "answer-missing-verified", "answer-iban-note", "answer-iban-not-ours", "answer-iban-list", "answer-iban-help", "answer-iban-seen",
    "answer-comparing", "received-page-compare-failed"]) for (const kind of ["invoice", "credit"]) assert.match(say(key, kind), /bankszámlá|bankszámla/i, key);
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
    ["answer-reject-accepted", "Dodávateľovi ste už oznámili, že ju prijímate. Kontaktujte ho priamo.", "Dodávateľovi ste už oznámili, že ho prijímate. Kontaktujte ho priamo."]]) {
    assert.deepEqual([say(key, "invoice"), say(key, "credit")], [invoice, credit], key);
  }
  assert.doesNotMatch(say("answer-end-not-peppol", "credit"), /faktúra/i);
});

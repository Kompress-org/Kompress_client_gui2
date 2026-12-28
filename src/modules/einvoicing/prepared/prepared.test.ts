import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { PreparedInvoice } from "../api";
import type { Customer } from "./customer";

const { PreparedLine, sendConfirmation } = loadSource("modules/einvoicing/prepared/PreparedInvoices") as typeof import("./PreparedInvoices");
const { accountProblem, checkCustomer, customer, customerOf, CustomerState, forgetAccountProblem, mayCheckCustomers } =
  loadSource("modules/einvoicing/prepared/customer") as typeof import("./customer");
const { emptyChannel, ProblemKind, ProviderCapability, ProviderEnvironment } =
  loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { CheckFindings } = loadSource("modules/einvoicing/CheckFindings") as typeof import("../CheckFindings");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");
const { formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");

const invoice: PreparedInvoice = {
  record_id: "9007199254740993", number: "27101", customer: "Northwind", total: { amount: "1200.50", currency: "EUR" },
  issue_date: "2027-01-05", recipient_participant_id: "0245:1234567890", unreadable: false,
  suggestion: 1, templates: [], source_profile: "",
};
const channel = {
  ...emptyChannel("global"), name: "ipostar-test", capabilities: [ProviderCapability.ParticipantLookup],
  account: { id: "7", environment: ProviderEnvironment.Sandbox, first_document: "", until: "", sent: null, received: null,
    may_lookup_participant: true, may_read_account: false, activated: false },
};
const line = (state?: Customer, open = false, sandbox = false, row = invoice) => renderToStaticMarkup(createElement(PreparedLine, {
  invoice: row, customer: state, sandbox, open, disabled: false, onChoose() {}, children: "Check and Send",
}));

test("a prepared invoice is recognized without its record ID and opens Check and Send", () => {
  const html = line();
  for (const text of ["27101", "Northwind", "1200.50 EUR", formatTemporal("2027-01-05")]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /9007199254740993|Check and Send/);
  assert.match(line(undefined, true), /aria-expanded="true".*Check and Send/s);
});

test("only a customer who cannot receive stands out and sending stays possible", () => {
  const reachable = customerOf({ registered: true, receives_invoices: true, access_point: "Postman X" });
  const quiet = line(reachable);
  assert.match(quiet, /<svg[^>]*aria-label="[^"]*Postman X/);
  assert.doesNotMatch(quiet, /role="alert"/);
  const unregistered = line(customerOf({ registered: false, receives_invoices: null, access_point: null }), true);
  assert.ok(unregistered.includes(translate("postman-not-registered", { name: "Northwind" })));
  assert.match(unregistered, /role="alert".*Check and Send/s);
  const closed = customerOf({ registered: true, receives_invoices: false, access_point: null });
  assert.equal(closed.state, CustomerState.CannotReceive);
  // The register did not answer. That never means the customer is missing from it.
  for (const answer of [{ registered: null, receives_invoices: null }, { registered: true, receives_invoices: null }]) {
    const html = line(customerOf({ ...answer, access_point: null }));
    assert.ok(html.includes(translate("postman-customer-unknown", { name: "Northwind" })));
    assert.doesNotMatch(html, /not registered|<svg[^>]*aria-label/);
  }
});

test("the answers of 28 December 2026 are read as they came", async t => {
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  // As the server hands them over. A company without a card has no name, and the server
  // passes on a "no" of iPoštár only for Slovak customers.
  const answers: Record<string, object> = {
    "0245:2020123456": { registered: true, receives_invoices: true, access_point: "Postman X", problem: null },
    "0245:2020123457": { registered: false, receives_invoices: false, access_point: null, problem: null },
    "9925:be0123456789": { registered: null, receives_invoices: null, access_point: null, problem: null },
  };
  t.mock.method(transport, "invoke", async (_command: string, args: Record<string, unknown>) => {
    const answer = answers[args.participantId as string];
    if (answer) return answer;
    throw JSON.stringify({ kind: "grpc", code: 3, message_key: "server-postman-lookup-id" });
  });
  const shown = async (id: string) => {
    await checkCustomer(channel, id);
    return line(customer(channel, id), false, false, { ...invoice, recipient_participant_id: id });
  };
  const registered = await shown("0245:2020123456");
  assert.match(registered, /<svg[^>]*class="[^"]*text-green-800/);
  assert.ok(registered.includes(`aria-label="${translate("postman-can-receive-via", { name: "Postman X" })}"`));
  assert.doesNotMatch(registered, /role="alert"/);
  assert.ok((await shown("0245:2020123457")).includes(translate("postman-not-registered", { name: "Northwind" })));
  const foreign = await shown("9925:be0123456789");
  assert.ok(foreign.includes(translate("postman-customer-foreign", { name: "Northwind" })));
  // A mistyped tax number is a mistake to correct, not a customer to send to anyway.
  const mistyped = await shown("0245:202012345");
  assert.ok(mistyped.includes(translate("server-postman-lookup-id")));
  for (const html of [foreign, mistyped]) assert.ok(!/role="alert"|text-green-800/.test(html) && !html.includes(translate("postman-not-registered", { name: "Northwind" })));
});

test("nothing is issued in the sandbox and an unreadable invoice keeps its line", () => {
  for (const [answer, issued, tried] of [
    [{ registered: false, receives_invoices: null }, "postman-not-registered", "postman-not-registered-test"],
    [{ registered: true, receives_invoices: false }, "postman-cannot-receive", "postman-cannot-receive-test"],
  ] as const) {
    const html = line(customerOf({ ...answer, access_point: null }), false, true);
    assert.ok(html.includes(translate(tried, { name: "Northwind" })) && !html.includes(translate(issued, { name: "Northwind" })));
  }
  const broken = line(undefined, true, false,
    { ...invoice, customer: "", total: null, issue_date: "", recipient_participant_id: "", unreadable: true });
  assert.ok(broken.includes("27101") && broken.includes(translate("postman-unreadable")));
  assert.match(broken, /Check and Send/);
});

test("Send first names the document, the customer and the total and says what it means", () => {
  const real = sendConfirmation(invoice, false);
  assert.equal(real.title, translate("postman-confirm-send", { number: "27101" }));
  assert.equal(real.confirmLabel, translate("einvoicing-send"));
  const html = renderToStaticMarkup(real.description);
  assert.ok(html.includes("Northwind · 1200.50 EUR") && html.includes(translate("postman-confirm-send-help")));
  const tried = renderToStaticMarkup(sendConfirmation(invoice, true).description);
  assert.ok(tried.includes(translate("postman-confirm-send-test")) && !tried.includes(translate("postman-confirm-send-help")));
});

test("a problem of the account stops the questions and is forgotten with its connection", async t => {
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  const problem = { kind: ProblemKind.Key, message: "Key refused", until: "", since: "" };
  const asked: string[] = [];
  let refused = true;
  t.mock.method(transport, "invoke", async (_command: string, args: Record<string, unknown>) => {
    asked.push(args.participantId as string);
    return refused ? { registered: null, receives_invoices: null, access_point: null, problem }
      : { registered: true, receives_invoices: true, access_point: null, problem: null };
  });
  for (const id of ["0245:8", "0245:9"]) await checkCustomer(channel, id);
  assert.deepEqual(asked, ["0245:8"]);
  assert.equal(accountProblem(channel), problem);
  assert.equal(customer(channel, "0245:8"), undefined);
  refused = false;
  const reconnected = { ...channel };
  assert.equal(accountProblem(reconnected), undefined);
  await checkCustomer(reconnected, "0245:8");
  assert.equal(customer(reconnected, "0245:8")?.state, CustomerState.Reachable);
  forgetAccountProblem(channel);
  assert.equal(accountProblem(channel), undefined);
  assert.ok(!mayCheckCustomers({ ...channel, account: { ...channel.account, activated: true } }));
});

test("each customer is asked once an hour and again after five minutes without an answer", async t => {
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  let now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => now);
  const asked: string[] = [];
  t.mock.method(transport, "invoke", async (command: string, args: Record<string, unknown>) => {
    assert.equal(command, "einvoicing_lookup");
    assert.deepEqual(args.account, { profile_name: "global", channel: "ipostar-test", channel_id: "7" });
    asked.push(args.participantId as string);
    if (args.participantId === "0245:1") return { registered: true, receives_invoices: true, access_point: null, problem: null };
    if (args.participantId === "0245:2") return { registered: null, receives_invoices: null, access_point: null, problem: null };
    // Tauri hands over a refusal as text.
    throw JSON.stringify({ kind: "grpc", code: 3, message_key: "server-postman-lookup-id" });
  });
  const askAll = () => Promise.all(["0245:1", "0245:1", "0245:2", "wrong"].map(id => checkCustomer(channel, id)));
  await askAll();
  assert.deepEqual(asked, ["0245:1", "0245:2", "wrong"]);
  assert.equal(customer(channel, "0245:1")?.state, CustomerState.Reachable);
  assert.ok(customer(channel, "wrong")?.error.includes(translate("server-postman-lookup-id")));
  now += 6 * 60_000;
  await askAll();
  assert.deepEqual(asked.slice(3), ["0245:2", "wrong"]);
  now += 60 * 60_000;
  await askAll();
  assert.deepEqual(asked.slice(5), ["0245:1", "0245:2", "wrong"]);
  assert.ok(mayCheckCustomers(channel));
  assert.ok(!mayCheckCustomers({ ...channel, account: { ...channel.account, may_lookup_participant: false } }));
});

test("a customer outside the Slovak register is not called unregistered", async t => {
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  t.mock.method(transport, "invoke", async () => ({ registered: null, receives_invoices: null, access_point: null, problem: null }));
  for (const id of ["0208:0467189018", "0245:3"]) await checkCustomer(channel, id);
  assert.equal(customer(channel, "0208:0467189018")?.error, translate("postman-customer-foreign"));
  assert.equal(customer(channel, "0245:3")?.error, "");
});

test("a finding names the problem and keeps its XML path under Advanced", () => {
  const html = renderToStaticMarkup(createElement(CheckFindings, { check: { provider_findings_omitted: 0, issues: [
    { severity: 1, path: "cac:AccountingCustomerParty/cac:Party/cbc:EndpointID", message: "Northwind has no address" },
  ] } }));
  const advanced = html.indexOf(translate("postman-advanced"));
  assert.ok(html.indexOf("Northwind has no address") < advanced && html.indexOf("cbc:EndpointID") > advanced);
  assert.match(html, /aria-expanded="false"/);
});

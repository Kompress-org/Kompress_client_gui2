import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { registerInteractionDialogHandler, requestConfirm } from "../../shared/utils/confirmService.ts";
import { runGuardedAction } from "../../shared/utils/guardedAction.ts";
import { DeliveryResolution, DeliveryStatus } from "./delivery.ts";
import { emptyChannel, Protocol, ProviderEnvironment, type Channel, type Provider } from "./postman/model.ts";
import { Change, Waiting } from "./postman/setup.ts";
import { SlovakPreset } from "./presets.ts";

const { accountSelection, approveDelivery, channelConfirmation, saveReviewedChannel, deliveryConfirmation, deliveryReviewFields } =
  loadSource("modules/einvoicing/confirmations") as typeof import("./confirmations");
const account = {
  id: "9007199254740993", environment: ProviderEnvironment.Production, first_document: "", until: "",
  sent: null, received: null, may_lookup_participant: false, may_read_account: false, activated: false,
};
const live: Channel = {
  ...emptyChannel("Books"), name: "Billing", disabled: false, endpoint: "https://service.invalid", account,
  credentials: { client_id: "", client_secret: "" }, headers: { Authorization: "" },
};
const sandbox: Channel = {
  ...live, name: "Training", protocol: Protocol.Ipostar, participant_id: "0245:1234567890", credentials: { api_key: "" },
  account: { ...account, id: "2", environment: ProviderEnvironment.Sandbox },
};
const custom: Channel = {
  ...emptyChannel("Books"), name: "New provider", credentials: { client_id: "private-name", client_secret: "private-key" },
  headers: { Authorization: "private-header" }, endpoint: "https://private-name:private-pass@new.invalid/private-path?private-query",
};
const preset = { name: "Billing", description: "", blueprint_json: "private-blueprint", withoutChannel: "private-blueprint",
  route: { mapping: "Ledger", format: "XML", layouts: [] } };
const unexpected = async (): Promise<never> => assert.fail("Unexpected preparation or channel change");
afterEach(() => registerInteractionDialogHandler(null));

test("switching postmen names all displaced accounts and hides credentials, headers and URL secrets", async () => {
  for (const choice of ["cancel", null]) {
    let prompts = 0;
    registerInteractionDialogHandler(async dialog => {
      prompts++;
      assert.match(String(dialog.title), /Switch postman.*New provider.*Environment unknown/);
      assert.match(String(dialog.description), /Books.*https:\/\/new.invalid.*real invoices.*Billing.*Production.*Training.*Sandbox.*stop sending.*2.*XML/);
      assert.doesNotMatch(JSON.stringify(dialog), /private-/);
      assert.equal(dialog.buttons[1].label, "Switch postman");
      return choice;
    });
    await saveReviewedChannel(custom, Change.Connect, [live, sandbox], [], {
      current: () => true, reviewed: () => true, confirm: requestConfirm, prepare: unexpected, put: unexpected, preset,
    });
    assert.equal(prompts, 1);
    assert.equal(custom.credentials.client_secret, "private-key");
  }
});

test("dismissing Change key prevents even the first channel write", async () => {
  const draft = { ...live, credentials: { client_secret: "private-key" } };
  registerInteractionDialogHandler(async dialog => {
    assert.match(String(dialog.title), /Change key.*Billing.*Production/);
    assert.match(String(dialog.description), /replace.*saved/);
    assert.doesNotMatch(JSON.stringify(dialog), /private-key|stop sending/);
    return null;
  });
  await saveReviewedChannel(draft, Change.ChangeKey, [live], [], {
    current: () => true, reviewed: () => true, confirm: requestConfirm, prepare: unexpected, put: unexpected,
  });
  assert.equal(draft.credentials.client_secret, "private-key");
});

test("Go Live and Use again distinguish production from sandbox history before changing accounts", async () => {
  const activated = { ...sandbox, account: { ...sandbox.account!, activated: true } };
  const draft = { ...activated, name: "Trading", credentials: { api_key: "private-key" } };
  const previous = { ...live, disabled: true };
  for (const change of [Change.GoLive, Change.UseAgain]) {
    let prompts = 0;
    const goLive = change === Change.GoLive;
    await saveReviewedChannel(goLive ? draft : previous, change, [goLive ? activated : sandbox, previous], [], {
      current: () => true, reviewed: () => true, prepare: unexpected, put: unexpected,
      confirm: async request => {
        prompts++;
        assert.match(String(request.title), goLive ? /Connect for real sending.*Trading.*Production/ : /Use again.*Billing.*Production/);
        assert.match(String(request.description), /real invoices.*Training.*Sandbox.*stop sending/);
        if (goLive) assert.match(String(request.description), /Sandbox invoices will stay.*Training/);
        assert.doesNotMatch(JSON.stringify(request), /private-key/);
        return false;
      },
    });
    assert.equal(prompts, 1);
  }
});

test("a rename and an initial built-in sandbox account stay quiet while an unknown endpoint requires review", () => {
  const provider: Provider = {
    name: "Test", protocol: Protocol.SapiSk, endpoint: "https://test.invalid", capabilities: [],
    description: "", documentation_url: "", credential_names: [], test_participant_id: "",
    test_credentials: { client_id: "demo", client_secret: "sample" },
  };
  const trial = { ...emptyChannel("Books"), endpoint: provider.endpoint, credentials: provider.test_credentials, name: "Trial" };
  assert.equal(channelConfirmation({ ...live, name: "Invoices" }, Change.Rename, [live], []), null);
  assert.equal(channelConfirmation(trial, Change.Connect, [], [provider]), null);
  assert.ok(channelConfirmation(trial, Change.Connect, [], [provider], preset));
  const placeholder = { ...trial, ...preset.route, disabled: true, endpoint: "" };
  const warehouse = { ...preset, name: SlovakPreset.Warehouse };
  const approval = channelConfirmation(trial, Change.Connect, [placeholder], [provider], warehouse);
  assert.match(String(approval?.description), /Warehouse and sales 2.*XML/);
  assert.doesNotMatch(JSON.stringify(approval), /private-blueprint/);
  assert.ok(channelConfirmation({ ...trial, credentials: custom.credentials }, Change.Connect, [], [provider]));
  const review = channelConfirmation(trial, Change.Connect, [live], [provider]);
  assert.match(String(review?.title), /Trial.*Sandbox/);
  assert.match(String(review?.description), /Billing.*Production.*stop sending/);
  assert.match(String(channelConfirmation(custom, Change.Connect, [], [])?.description), /may send real invoices/);
});

test("postman approval precedes preparation and leaves the pending inbox decision separate", async () => {
  for (const allow of [false, true]) {
    const calls: string[] = [];
    await saveReviewedChannel(custom, Change.Connect, [live], [], {
      current: () => true, reviewed: () => true, preset,
      prepare: async () => { calls.push("prepare"); },
      confirm: async request => {
        calls.push(String(request.confirmLabel));
        return calls.length === 1 || allow;
      },
      put: async (draft, change, expected, waiting) => {
        assert.equal(draft, custom);
        assert.equal(change, Change.Connect);
        assert.deepEqual(expected, [account.id]);
        calls.push(waiting === Waiting.Fetch ? "collect" : "switch");
        return waiting === Waiting.Fetch ? { InboxPending: {} } : { Saved: { channel: draft, test: null } };
      },
    });
    assert.deepEqual(calls, ["Switch postman", "prepare", "collect", "Switch anyway", ...(allow ? ["switch"] : [])]);
  }
});

test("a stale postman review cannot prepare a preset or submit a changed selection", async () => {
  await assert.rejects(saveReviewedChannel(live, Change.UseAgain, [sandbox], [], {
    current: () => true, reviewed: () => true, confirm: unexpected, prepare: unexpected, put: unexpected,
  }), /account could not be verified/);
  for (const expire of ["review", "preparation"]) {
    let current = true;
    await saveReviewedChannel(custom, Change.Connect, [live], [], {
      current: () => current, reviewed: () => true, preset,
      confirm: async () => { current = expire !== "review"; return true; },
      prepare: async () => { assert.equal(expire, "preparation"); current = false; }, put: unexpected,
    });
  }
});

test("delivery decisions distinguish final acceptance from permission to submit again", () => {
  const delivery = { id: "D7", record_id: "R4", channel: "Invoices", protocol: Protocol.Ipostar };
  const accepted = deliveryConfirmation(delivery, DeliveryResolution.Accepted);
  const rejected = deliveryConfirmation(delivery, DeliveryResolution.NotAccepted);
  assert.match(String(accepted.title), /D7.*R4.*Invoices/);
  assert.match(String(accepted.description), /retrieve.*permanently.*prevents resubmission/);
  assert.match(String(rejected.description), /permanently.*submit it again/);
  assert.doesNotMatch(String(rejected.description), /retrieve/);
  assert.notEqual(accepted.confirmLabel, rejected.confirmLabel);
});

test("dismissing either uncertain delivery decision preserves the evidence and never reconciles", async () => {
  const delivery = { id: "D7", record_id: "R4", channel: "Invoices", protocol: Protocol.Ipostar };
  for (const resolution of [DeliveryResolution.Accepted, DeliveryResolution.NotAccepted]) {
    registerInteractionDialogHandler(async () => null);
    let evidence = "provider response";
    const ran = await runGuardedAction(() => true, deliveryConfirmation(delivery, resolution), () => { evidence = ""; });
    assert.equal(ran, false);
    assert.equal(evidence, "provider response");
  }
});

test("equivalent postman reloads during setup and submission preserve every account outcome", async () => {
  const channels = [live, sandbox];
  const selection = accountSelection(channels);
  for (const result of [{ Rejected: { reason: "refused" } }, { ParticipantRequired: {} }, { Saved: { channel: custom, test: null } }]) {
    let latest = channels;
    let prompts = 0;
    const calls: number[] = [];
    const outcome = await saveReviewedChannel(custom, Change.Connect, channels, [], {
      current: () => true, reviewed: () => selection === accountSelection(latest), preset,
      confirm: async () => { prompts++; return true; },
      prepare: async () => { latest = [{ ...sandbox }, { ...live, account: { ...account, received: 9 } }]; },
      put: async (_, _change, _expected, waiting) => {
        calls.push(waiting);
        latest = channels.map(item => ({ ...item }));
        if (waiting === Waiting.Fetch) return { InboxPending: {} };
        latest = [custom];
        return result;
      },
    });
    assert.equal(prompts, 2);
    assert.deepEqual(calls, [Waiting.Fetch, Waiting.SwitchAnyway]);
    assert.equal(outcome, result);
  }
});

test("a real account change stops preparation or the pending inbox override with a visible refusal", async () => {
  for (const expire of [1, 2]) {
    let prompts = 0;
    let writes = 0;
    let latest = [live];
    await assert.rejects(saveReviewedChannel(custom, Change.Connect, [live], [], {
      current: () => true, reviewed: () => accountSelection(latest) === accountSelection([live]),
      confirm: async () => { if (++prompts === expire) latest = [sandbox]; return true; },
      prepare: async () => { assert.equal(expire, 2); },
      put: async () => { writes++; return { InboxPending: {} }; },
    }), /account could not be verified/);
    assert.equal(writes, expire - 1);
  }
});

test("delivery review survives an equivalent refresh but tracks status, document and reconciliation changes", () => {
  const delivery = { id: "D7", channel: "Invoices", record_id: "R4", protocol: Protocol.Ipostar,
    status: DeliveryStatus.Pending, document_sha256: "a", can_reconcile: true, retried: false,
    submission_origin: "origin", submission_key: "key", reconciliation: null };
  const reviewed = deliveryReviewFields(delivery);
  assert.deepEqual(deliveryReviewFields({ ...delivery }), reviewed);
  for (const change of [{ id: "D8" }, { status: DeliveryStatus.Failed }, { retried: true }, { can_reconcile: false },
    { document_sha256: "b" }, { reconciliation: { previous_status: DeliveryStatus.Pending, evidence: "", decided_at: "", decided_by: "" } }]) {
    assert.notDeepEqual(deliveryReviewFields({ ...delivery, ...change }), reviewed);
  }
});

test("an obsolete delivery approval warns instead of reconciling and cancellation stays quiet", async () => {
  const request = deliveryConfirmation({ id: "D7", record_id: "R4", channel: "Invoices", protocol: Protocol.Ipostar }, DeliveryResolution.Accepted);
  for (const choice of ["cancel", null, "confirm"]) {
    let current = true;
    const notices: string[] = [];
    registerInteractionDialogHandler(async () => { current = false; return choice; });
    const ran = await runGuardedAction(() => current,
      valid => approveDelivery(request, valid, requestConfirm, message => notices.push(message)), () => assert.fail());
    assert.equal(ran, false);
    if (choice === "confirm") assert.match(notices[0], /changed during review.*No decision was saved/);
    else assert.deepEqual(notices, []);
  }
});

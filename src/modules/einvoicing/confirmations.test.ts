import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { registerInteractionDialogHandler } from "../../shared/utils/confirmService.ts";
import { runGuardedAction } from "../../shared/utils/guardedAction.ts";
import { DeliveryResolution } from "./delivery.ts";
import { emptyChannel, Protocol, type Channel } from "./postman/model.ts";
import { changeKey, type ChannelActions } from "./postman/setup.ts";

const { channelEditConfirmation, disableChannelConfirmation, deliveryConfirmation } =
  loadSource("modules/einvoicing/confirmations") as typeof import("./confirmations");
const live: Channel = {
  ...emptyChannel("Books"), name: "Billing", disabled: false, endpoint: "https://service.invalid",
  credentials: { client_id: "", client_secret: "" }, headers: { Authorization: "" },
};
afterEach(() => registerInteractionDialogHandler(null));

test("live channel reviews distinguish masked credentials from replacements and implicit switch-off", () => {
  const disable = disableChannelConfirmation(live);
  assert.match(String(disable.title), /Billing/);
  assert.match(String(disable.description), /Books.*unable to exchange/);
  assert.equal(channelEditConfirmation(live, { ...live, mapping: "changed" }, false, false), null);
  assert.ok(channelEditConfirmation(live, { ...live, headers: {} }, false, false));
  assert.ok(channelEditConfirmation(live, { ...live, headers: { Authorization: "private-header" } }, false, false));
  const draft = { ...live, disabled: true, credentials: { client_secret: "private-key" },
    endpoint: "https://private-name:private-pass@new.invalid/private-path?private-query" };
  for (const testConnection of [true, false]) {
    const request = channelEditConfirmation(live, draft, false, testConnection);
    assert.ok(request);
    assert.match(String(request.description), /Books.*https:\/\/new.invalid.*unable to exchange/);
    assert.doesNotMatch(JSON.stringify(request), /private-/);
  }
});

test("dismissing Change key prevents even the first channel write", async () => {
  const draft = { ...live, disabled: true, credentials: { client_secret: "private-key" } };
  const actions: ChannelActions = {
    current: () => true, put: async () => assert.fail("unexpected write"), test: async () => assert.fail("unexpected test"),
  };
  registerInteractionDialogHandler(async dialog => {
    assert.match(String(dialog.description), /may stay off/);
    assert.doesNotMatch(JSON.stringify(dialog), /private-key/);
    return null;
  });
  const review = channelEditConfirmation(live, draft, true, true);
  assert.equal(await runGuardedAction({ current: false }, actions.current, review,
    () => changeKey(draft, live, undefined, actions)), false);
  assert.equal(draft.credentials.client_secret, "private-key");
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

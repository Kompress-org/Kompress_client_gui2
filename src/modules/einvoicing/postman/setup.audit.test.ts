import assert from "node:assert/strict";
import test from "node:test";
import { emptyChannel, ipostarEndpoint, Protocol, ProviderEnvironment, type Channel } from "./model.ts";
import { changeKey, type ChannelActions } from "./setup.ts";

const id = "0245:1234567890";
const active: Channel = {
  ...emptyChannel("global"), name: "test", endpoint: ipostarEndpoint, protocol: Protocol.Ipostar,
  participant_id: id, credentials: { api_key: "" }, disabled: false,
};
const account = { environment: ProviderEnvironment.Production, company_name: "Example", company_id: "123",
  participant_id: id, token_seconds: 0, inbox_readable: true };

/**
 * Change key saves the channel as off and then turns it on again. If the second save fails, the
 * server has it off while the screen shows it as on, and sent invoices are no longer followed.
 * The screen shows the returned channel, or the previous one after an error. Either a single save
 * or an answer that says the channel is off is fine.
 */
test("D-17 a key change that stops half way does not leave the channel off behind the user's back", async () => {
  let server = active;
  let refused = false;
  const actions: ChannelActions = {
    current: () => true,
    put: async (draft, connect) => {
      if (refused && !draft.disabled) throw new Error("connection lost");
      server = { ...draft, credentials: { api_key: "" } };
      return { channel: server, result: connect ? account : null };
    },
    test: async () => account,
  };
  const draft = { ...active, credentials: { api_key: "example" } };
  const shown = async () => (await changeKey(draft, active, account, actions).catch(() => undefined))?.channel ?? active;

  assert.equal((await shown()).disabled, false, "setup: a successful change keeps the channel on");
  assert.equal(server.disabled, false, "setup: the server has the channel on");
  refused = true;
  server = active;
  assert.equal((await shown()).disabled, server.disabled, "D-17: the screen must not show a channel as on that the server has off");
});

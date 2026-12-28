import assert from "node:assert/strict";
import test from "node:test";
import {
  channelForSave, emptyChannel, ipostarEndpoint, Protocol, selectProvider, type Channel, type Provider,
} from "./model.ts";

const ipostar: Provider = {
  protocol: Protocol.Ipostar, name: "iPoštár", endpoint: ipostarEndpoint, documentation_url: "", description: "",
  capabilities: [], credential_names: ["api_key"], test_credentials: {}, test_participant_id: "",
};
/** What the server receives when an administrator adds the channel. It stores the layouts as they come. */
const saved = (channel: Channel) =>
  channelForSave({ ...selectProvider(channel, ipostar), name: "Production", credentials: { api_key: "example" } }, "");

/**
 * A production channel added next to the sandbox one writes credit notes and self-billed invoices
 * as ordinary invoices, and the postman refuses them. A new channel may start without a mapping,
 * but one that is filled in with the Slovak setup must bring all of its layouts.
 */
test("D-2 a new channel filled in with the Slovak setup knows its credit note and self-billing layouts", () => {
  const credit = { type_codes: ["381", "396"], format: "Credit note", mapping: "Credits" };
  assert.deepEqual(saved({ ...emptyChannel("global"), layouts: [credit] }).layouts, [credit], "setup: saving keeps the layouts");
  const named = (...names: string[]) => names.map(name => ({ name }));
  const channel = saved(emptyChannel("global",
    named("Peppol BIS Billing 3.0 (SK eFaktúra 2027)", "Peppol BIS Billing 3.0 credit note (SK eFaktúra 2027)",
      "Peppol BIS Self-Billing 3.0 (SK eFaktúra 2027)", "Peppol BIS Self-Billing 3.0 credit note (SK eFaktúra 2027)"),
    named("Peppol invoice", "Peppol credit note", "Peppol self-billing invoice", "Peppol self-billing credit note")));
  const covered = channel.layouts.flatMap(layout => layout.type_codes);
  const missing = channel.mapping ? ["381", "396", "389", "527", "261"].filter(code => !covered.includes(code)) : [];
  assert.deepEqual(missing, [], "D-2: these document types would be written as ordinary invoices");
});

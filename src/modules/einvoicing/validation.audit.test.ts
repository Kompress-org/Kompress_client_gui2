import assert from "node:assert/strict";
import test from "node:test";
import { checkActions, RowFreezeState } from "./validation.ts";

/**
 * An invoice prepared from an order cannot be sent. Check says it is ready, but Send stays grey.
 * The server leaves such an invoice open on purpose until it is sent, and it accepts the send
 * (`check_with_validator` and `lock_source`). As long as it answers like this, Send must be offered.
 */
test("D-1 a ready invoice that still follows its order can be sent", () => {
  const ready = {
    freeze_state: RowFreezeState.Open, can_send: true, already_sent: false, requires_provider_validation: true,
  };
  assert.equal(checkActions({ ...ready, freeze_state: RowFreezeState.Frozen }, true).canSend, true, "setup: a locked invoice can be sent");
  assert.equal(checkActions({ ...ready, can_send: false }, true).canSend, false, "setup: the server refuses the invoice");
  assert.equal(checkActions(ready, false).canSend, false, "setup: the channel is off");
  assert.equal(checkActions(ready, true).canSend, true, "D-1: Send must be offered for an open invoice the server is ready to send");
});

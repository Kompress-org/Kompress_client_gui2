import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  CANCEL_BUTTON_ID,
  CONFIRM_BUTTON_ID,
  confirmToInteractionRequest,
  registerInteractionDialogHandler,
  requestConfirm,
  type InteractionDialogRequest,
} from "./confirmService.ts";

afterEach(() => {
  registerInteractionDialogHandler(null, () => ({ confirmLabel: "Confirm", cancelLabel: "Cancel" }));
});

describe("confirmService", () => {
  it("routes requestConfirm through the shared interaction dialog handler", async () => {
    let seen: InteractionDialogRequest | null = null;
    registerInteractionDialogHandler(
      async (req) => {
        seen = req;
        return CONFIRM_BUTTON_ID;
      },
      () => ({ confirmLabel: "Yes", cancelLabel: "No" }),
    );

    const confirmed = await requestConfirm({
      title: "Delete record?",
      description: "This cannot be undone.",
      destructive: true,
    });

    assert.equal(confirmed, true);
    assert.ok(seen);
    const req = seen as InteractionDialogRequest;
    assert.equal(req.tone, "danger");
    assert.deepEqual(
      req.buttons.map((b) => ({ id: b.id, label: b.label, variant: b.variant })),
      [
        { id: CANCEL_BUTTON_ID, label: "No", variant: "outline" },
        { id: CONFIRM_BUTTON_ID, label: "Yes", variant: "destructive" },
      ],
    );
  });

  it("returns false when cancelled, dismissed, or unregistered", async () => {
    assert.equal(await requestConfirm({ title: "Unregistered" }), false);

    registerInteractionDialogHandler(async () => CANCEL_BUTTON_ID);
    assert.equal(await requestConfirm({ title: "Cancelled" }), false);

    registerInteractionDialogHandler(async () => null);
    assert.equal(await requestConfirm({ title: "Dismissed" }), false);
  });

  it("preserves explicit tone, labels, and busy/disabled button flags", () => {
    const req = confirmToInteractionRequest(
      {
        title: "Date outside period",
        confirmLabel: "Save anyway",
        cancelLabel: "Back",
        tone: "warning",
        busy: true,
      },
      { confirmLabel: "Confirm", cancelLabel: "Cancel" },
    );

    assert.equal(req.tone, "warning");
    assert.equal(req.busy, true);
    assert.equal(req.buttons[0].disabled, true);
    assert.equal(req.buttons[1].busy, true);
    assert.equal(req.buttons[1].disabled, true);
    assert.equal(req.buttons[1].variant, "default");
  });
});

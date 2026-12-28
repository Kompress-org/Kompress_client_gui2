import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { confirmEnumPosting } = loadSource("records/enumPosting/confirm") as typeof import("./confirm");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const { configureDateOrder, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal");
const dateOrder = getDateOrder();
const choice = {
  profile: "Year", table: "Orders", id: "9007199254740993", timezone: "Europe/Bratislava",
  permissions: ["read", "update"].map(action => ({ object: "data:Year/Decisions", action })),
  posting: { table: "Decisions", link: "Order", date: "Day", value: "Choice", options: ["Open", "Closed"] },
  value: "Open", option: "Closed",
};

afterEach(() => {
  registerInteractionDialogHandler(null);
  configureDateOrder(dateOrder);
});

const named = {
  ...choice.posting, options: ["o", "c", "f", "missing"], choices: [
    { state: "o", value: "Open", reserved: false },
    { state: "c", value: "Cancelled", reserved: false },
    { state: "f", value: "Issued", reserved: true },
  ],
};

test("a named independent posting asks once for the public value and local date", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T23:30:00Z") });
  configureDateOrder("day-month-year");
  let asks = 0;
  registerInteractionDialogHandler(async dialog => {
    asks++;
    assert.equal(dialog.title, "Post “Cancelled” for 27-12-2026?");
    return "confirm";
  });
  assert.equal(await confirmEnumPosting({ ...choice, posting: named, value: "o", option: "c" }, () => true), true);
  assert.equal(asks, 1);
});

const manual = { ...choice, posting: { ...named, overridable: true }, value: "o", option: "c" };

test("manual exceptions and automatic resets each ask once and keep the existing date", async () => {
  for (const option of ["c", null]) {
    for (const answer of ["confirm", "cancel", null]) {
      let asks = 0;
      registerInteractionDialogHandler(async dialog => {
        asks++;
        assert.equal(dialog.title, option ? "Set “Cancelled” until you return to automatic?"
          : "Remove the manual value and return to automatic calculation?");
        assert.match(String(dialog.description), /Year.*Decisions.*Orders #9007199254740993.*keeps its date.*Discard.*won’t undo/);
        assert.deepEqual(dialog.buttons.map(button => button.label), ["Cancel", option ? "Set manually" : "Return to automatic"]);
        return answer;
      });
      assert.equal(await confirmEnumPosting({ ...manual, option }, () => true), answer === "confirm");
      assert.equal(asks, 1);
    }
    let current = true;
    registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
    assert.equal(await confirmEnumPosting({ ...manual, option }, () => current), false);
  }
});

test("stale, reserved and unauthorized posting choices never open a dialog", async () => {
  registerInteractionDialogHandler(async () => assert.fail("unexpected posting prompt"));
  for (const option of ["c", null]) {
    const request = { ...manual, option };
    assert.equal(await confirmEnumPosting(request, () => false), false);
    assert.equal(await confirmEnumPosting({ ...request, value: "f" }, () => true), false);
    assert.equal(await confirmEnumPosting({ ...request, permissions: choice.permissions.slice(0, 1) }, () => true), false);
  }
  for (const option of ["o", "f", "missing", null]) {
    assert.equal(await confirmEnumPosting({ ...manual, posting: named, option }, () => true), false);
  }
  assert.equal(await confirmEnumPosting({ ...manual, posting: named, permissions: [] }, () => true), false);
});

test("posting shows the independent write, record and local day in the configured date order", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T23:30:00Z") });
  for (const [order, displayed] of [["day-month-year", "27-12-2026"], ["year-month-day", "2026-12-27"]]) {
    configureDateOrder(order);
    registerInteractionDialogHandler(async dialog => {
      assert.equal(dialog.title, `Post “Closed” for ${displayed}?`);
      assert.match(String(dialog.description), /Year.*Decisions.*Orders #9007199254740993.*Discard.*won’t undo/);
      assert.deepEqual(dialog.buttons.map(button => button.label), ["Cancel", "Post now"]);
      return "confirm";
    });
    assert.equal(await confirmEnumPosting(choice, () => true), true);
  }
});

test("ordinary edits, new records, unchanged values and unknown options never ask to post", async () => {
  registerInteractionDialogHandler(async () => assert.fail("unexpected posting prompt"));
  for (const change of [{ posting: undefined }, { id: "" }, { option: "Open" }, { option: "Unknown" }]) {
    assert.equal(await confirmEnumPosting({ ...choice, ...change }, () => true), false);
  }
});

test("posting declines cancellation, dismissal, a stale target and a changed local day", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T22:59:59Z") });
  for (const answer of ["cancel", null]) {
    registerInteractionDialogHandler(async () => answer);
    assert.equal(await confirmEnumPosting(choice, () => true), false);
  }
  let current = true;
  registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
  assert.equal(await confirmEnumPosting(choice, () => current), false);
  registerInteractionDialogHandler(async () => { t.mock.timers.tick(1000); return "confirm"; });
  assert.equal(await confirmEnumPosting(choice, () => true), false);
});

import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";

const transport = loadSource("shared/api/transport") as typeof import("../../shared/api/transport");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const { configureDateOrder, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal");
const { confirmDates, outsidePeriodNote } = loadSource("records/outsidePeriod/confirmDates") as typeof import("./confirmDates");

const order = getDateOrder();
const dates = [{ label: "Issued", value: "2026-12-31" }, { label: "Due", value: "2027-01-03" }];
const answer = { period_start: "2026-01-01", period_end: "2026-12-31", outside: [1] };

beforeEach(() => configureDateOrder("day-month-year"));
afterEach(() => {
  registerInteractionDialogHandler(null);
  configureDateOrder(order);
});

test("a date outside the accounting period is saved only after the person agrees", async t => {
  const calls: unknown[] = [];
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => { calls.push([command, args]); return answer; });
  for (const choice of ["confirm", "cancel", null]) {
    registerInteractionDialogHandler(async dialog => {
      assert.equal(dialog.title, "Date outside the accounting period");
      assert.match(String(dialog.description), /from 01-01-2026 through 31-12-2026\. This date is outside it\. Save it anyway\?/);
      const shown = renderToStaticMarkup(createElement("div", null, dialog.children));
      assert.ok(shown.includes("Due: 03-01-2027"));
      assert.ok(!shown.includes("Issued"));
      assert.deepEqual(dialog.buttons.map(button => button.label), ["Cancel", "Save anyway"]);
      return choice;
    });
    assert.equal(await confirmDates("Year", dates, () => true), choice === "confirm");
  }
  assert.deepEqual(calls[0], ["dates_outside_accounting_period", { profileName: "Year", dates: ["2026-12-31", "2027-01-03"] }]);
});

test("nothing is asked inside the period, without a period or without a date", async t => {
  registerInteractionDialogHandler(async () => assert.fail("unexpected question"));
  const invoke = t.mock.method(transport, "invoke", async () => null);
  assert.equal(await confirmDates("Year", dates, () => true), true);
  assert.equal(invoke.mock.callCount(), 1);
  assert.equal(await confirmDates("Year", [], () => true), true);
  assert.equal(await confirmDates("global", dates, () => true), true);
  assert.equal(invoke.mock.callCount(), 1);
});

test("a screen left during the check or the question saves nothing", async t => {
  t.mock.method(transport, "invoke", async () => answer);
  registerInteractionDialogHandler(async () => assert.fail("unexpected question"));
  assert.equal(await confirmDates("Year", dates, () => false), false);
  let current = true;
  registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
  assert.equal(await confirmDates("Year", dates, () => current), false);
});

test("a dialog that already asks about a day only gets a sentence", async t => {
  registerInteractionDialogHandler(async () => assert.fail("unexpected question"));
  let reply: unknown = { ...answer, outside: [0] };
  t.mock.method(transport, "invoke", async () => reply);
  assert.equal(await outsidePeriodNote("Year", "2027-01-03"),
    "This date is outside the accounting period, which is from 01-01-2026 through 31-12-2026.");
  reply = null;
  assert.equal(await outsidePeriodNote("Year", "2026-12-31"), null);
});

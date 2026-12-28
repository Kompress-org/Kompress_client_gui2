import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { registerInteractionDialogHandler } from "../../../shared/utils/confirmService.ts";
import { runGuardedAction } from "../../../shared/utils/guardedAction.ts";
import type { CarryLine } from "./carryForwardStreams.ts";
import type { Period } from "./singleEntryAccounting.ts";

const { carryReview, postingReview, removeLineReview, settingsImpact, setupReview, snapshotReview } =
  loadSource("modules/accounting/lib/ledgerConfirmation") as typeof import("./ledgerConfirmation");
const { newPosting } = loadSource("modules/accounting/lib/singleEntryDrafts") as typeof import("./singleEntryDrafts");
const { configureDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");
const period: Period = { id: "14", starts_on: "2026-01-01", ends_on: "2026-12-31", state: 1, closed_at: "" };
const fields = { document_number: "INV-4", counterparty: "Acme", booked_on: "2026-03-26", exchange_rate: "0.91" };
const pending = { current: false };
afterEach(() => {
  registerInteractionDialogHandler(null);
  configureDateOrder("day-month-year");
});

test("carry-forward removal discloses every condition and dismissal preserves the line editor", async () => {
  const line: CarryLine = {
    row: {
      id: "45", revision: "8", transferId: "7", label: "", kind: "query", groupBy: "account", take: "rest", takeAmount: "", takeQuantity: "",
      whenSign: "any", targetMode: "fixed", targetAccountId: "9", targetNumber: "431", counterAccountId: "", counterNumber: "", rewriteFrom: "",
    },
    conditions: ["501", "502"].map(value => ({ id: value, revision: "1" as const, lineId: "45", attribute: "account", operator: "under", value })),
    shape: { kind: "simple", source: { kind: "accounts", accounts: ["501", "502"] }, except: [], sign: "any", target: { kind: "account", number: "431" } },
  };
  const review = removeLineReview("books", line, "501, 502 → 431");
  let editing = true;
  for (const choice of ["cancel", null]) {
    registerInteractionDialogHandler(async dialog => {
      assert.match(String(dialog.description), /#45.*501, 502 → 431.*books.*conditions \(2\)/);
      assert.equal(dialog.buttons[1].variant, "destructive");
      return choice;
    });
    await runGuardedAction(pending, () => true, review, () => { editing = false; });
    assert.ok(editing);
  }
});

test("starting carry-forward and adding a balance sheet rule each require one approval before writes", async () => {
  for (const transfer of [undefined, { id: "7", source: "books-2025" }]) {
    const review = carryReview("books-2026", transfer);
    let prompts = 0;
    const writes: string[] = [];
    registerInteractionDialogHandler(async dialog => {
      prompts++;
      assert.match(String(dialog.description), /books-2026/);
      if (transfer) assert.match(String(dialog.description), /#7.*books-2025/);
      assert.deepEqual(writes, []);
      return prompts === 1 ? "cancel" : "confirm";
    });
    const save = () => runGuardedAction(pending, () => true, review, () => {
      if (!transfer) writes.push("transfer");
      writes.push("rule");
    });
    assert.equal(await save(), false);
    assert.deepEqual(writes, []);
    assert.equal(await save(), true);
    assert.equal(prompts, 2);
    assert.deepEqual(writes, transfer ? ["rule"] : ["transfer", "rule"]);
  }
});

test("reopening policy and transit line changes combine draft loss with the accounting decision", async () => {
  const saved = { revision: "12", allow_reopening: false, transit_line_id: "3" };
  const label = (id: string) => id === "3" ? "Current assets" : "Transit";
  assert.equal(settingsImpact("books", saved, saved, label), null);
  for (const [next, expected] of [
    [{ ...saved, allow_reopening: true }, /reopen closed periods in books/],
    [{ ...saved, transit_line_id: "4" }, /Current assets.*Transit/],
    [{ ...saved, transit_line_id: "" }, /Current assets.*Not selected/],
  ] as const) {
    const impact = settingsImpact("books", saved, next, label)!;
    let prompts = 0;
    registerInteractionDialogHandler(async dialog => {
      prompts++;
      assert.match(String(dialog.description), expected);
      assert.match(String(dialog.description), /discard unsaved edits/);
      return null;
    });
    const review = setupReview(impact.label, impact.change, true);
    assert.equal(await runGuardedAction(pending, () => true, review, () => assert.fail()), false);
    assert.equal(prompts, 1);
  }
});

test("a financial snapshot identifies the period and basis and rejects stale approval", async () => {
  const source = { id: "14", profile_name: "books", period_type: 1, period_start: period.starts_on, period_end: period.ends_on,
    previous_period_id: "13", status: 2, closed_at: "2027-01-01", closed_by_user_id: "1" };
  const review = snapshotReview({ period: source, periods: [source], currency: "EUR", account_catalogue: "chart", account_catalogue_id: "2", basis: 2, closing_journals: [] });
  let current = true;
  registerInteractionDialogHandler(async dialog => {
    assert.match(String(dialog.description), /books.*31-12-2026.*EUR.*Before technical closing.*all three reports/);
    current = false;
    return "confirm";
  });
  assert.equal(await runGuardedAction(pending, () => current, review, () => assert.fail()), false);
});

test("only obligations with posting lines require posting approval and a refusal preserves the draft", async () => {
  assert.equal(postingReview({ kind: "obligation" }, "books", period, fields, 0, 1, false), null);
  assert.equal(postingReview({ kind: "account" }, "books", period, fields, 0, 1, false), null);
  const review = postingReview({ kind: "obligation" }, "books", period, fields, 2, 1, false);
  assert.equal(review?.confirmLabel, "Save and post");
  assert.match(String(review?.description), /INV-4.*Acme.*books.*26-03-2026.*\(2\)/);
  registerInteractionDialogHandler(async () => "cancel");
  assert.equal(await runGuardedAction(pending, () => true, review, () => assert.fail()), false);
});

test("posting, reversal and revaluation identify the document, target and applicable date", () => {
  configureDateOrder("year-month-day");
  const post = postingReview({ kind: "posting" }, "books", period, fields, 3, 2, false);
  assert.match(String(post?.description), /INV-4.*books.*2026-03-26.*Opening balance.*\(3\)/);
  const posting = { ...newPosting(period.id, 1, []), id: "98", document_number: "ORIGINAL" };
  const reverse = postingReview({ kind: "reverse", posting }, "books", period, fields, 0, 1, false);
  assert.match(String(reverse?.description), /ORIGINAL.*#98.*books.*INV-4.*2026-03-26/);
  const revalue = { kind: "revalue", target: 1, id: "23", label: "Bank · USD" } as const;
  const manual = postingReview(revalue, "books", period, fields, 0, 1, false);
  assert.match(String(manual?.description), /Bank · USD.*2026-12-31.*0\.91.*INV-4/);
  const automatic = postingReview(revalue, "books", period, fields, 0, 1, true);
  assert.match(String(automatic?.description), /Rate from the rate source/);
  assert.doesNotMatch(String(automatic?.description), /0\.91/);
});

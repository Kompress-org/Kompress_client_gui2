import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isReadCommand } from "../../connection_management/recovery.ts";
import { postingDecision, postingMenu } from "../../records/enumPosting/save.ts";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { DispatchState } from "./api";

const { dispatchCandidate, DispatchControl, DispatchDifferences } =
  loadSource("modules/warehouse_dispatch/DispatchButton") as typeof import("./DispatchButton");
const { buildRecordFieldDefinitions } = loadSource("records/lib/recordFields") as typeof import("../../records/lib/recordFields");

test("dispatch only queries enabled profiles with a state ledger and never automatically retries a write", () => {
  const states = [{ enum_options: ["ready", "shipped"] }];
  assert.equal(dispatchCandidate([], states), false);
  assert.equal(dispatchCandidate(["warehouse_dispatch"], [{}]), false);
  assert.equal(dispatchCandidate(["warehouse_dispatch"], states), true);
  assert.equal(isReadCommand("warehouse_dispatch_status"), true);
  assert.equal(isReadCommand("warehouse_dispatch"), false);
});

test("dispatch is enabled only on a clean ready order with no pending request", () => {
  const button = (state: DispatchState, disabled = false, pending = false) => renderToStaticMarkup(
    createElement(DispatchControl, { state, disabled, pending, onIssue: () => {} }),
  );
  assert.equal(button("Unavailable"), "");
  assert.doesNotMatch(button("Ready"), / disabled=/);
  assert.match(button("Ready"), /Issue goods/);
  assert.match(button("Ready", true), / disabled=/);
  assert.match(button("Ready", false, true), / disabled=/);
  assert.match(button("Disabled"), / disabled=/);
  assert.doesNotMatch(button("Disabled"), />Issued</);
  assert.match(button("Issued"), / disabled=/);
  assert.match(button("Issued"), /Issued/);
});

test("dispatch lists all short cards and distinguishes earlier issues from available stock", () => {
  const rows = [
    { cardId: "1", card: "0042", product: "Chair", required: "6.125", available: "4", missing: "2.125" },
    { cardId: "9007199254740993", card: "", product: "Table", required: "10", available: "8", missing: "2" },
  ];
  const shortage = renderToStaticMarkup(createElement(DispatchDifferences, { refusal: { outcome: "Shortage", discrepancies: rows } }));
  assert.match(shortage, /In stock.*Shortfall.*Chair.*0042.*6\.125.*4.*2\.125.*Table.*#9007199254740993/s);
  const mismatch = renderToStaticMarkup(createElement(DispatchDifferences, { refusal: {
    outcome: "Mismatch", discrepancies: [{ ...rows[1], available: "11", missing: "-1" }],
  } }));
  assert.match(mismatch, /Already issued.*Difference.*Table.*11.*-1/s);
  assert.doesNotMatch(mismatch, /Shortfall/);
});

test("dispatch state can be left manually but cannot be chosen or reset like an ordinary override", () => {
  const column = {
    name: "State", enum_options: ["ready", "shipped", "cancelled", "sent"], final_options: ["sent"],
    enum_posting: { table: "Decisions", link: "Order", value: "Choice", date: "Date", overridable: true, choices: [
      { state: "ready", value: "Ready", reserved: false },
      { state: "shipped", value: "Dispatched", reserved: true },
      { state: "cancelled", value: "Cancelled", reserved: false },
      { state: "sent", value: "Sent", reserved: true },
    ] },
  };
  const [field] = buildRecordFieldDefinitions([column], { tables: [{ name: "Orders", columns: [column] }] }, "Orders");
  const posting = field.enumPosting!;
  assert.deepEqual([...postingMenu(posting, "Automatic").keys()], ["Ready", "Cancelled", "Automatic"]);
  assert.equal(postingDecision(posting, "ready", "shipped"), null);
  assert.equal(postingDecision(posting, "shipped", null), null);
  assert.deepEqual(postingDecision(posting, "shipped", "cancelled"), { mode: "manual", value: "Cancelled" });
  assert.equal(postingDecision(posting, "sent", "cancelled"), null);
});

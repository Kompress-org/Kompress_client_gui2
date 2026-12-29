import assert from "node:assert/strict";
import test from "node:test";
import {
  canGoBack,
  canGoForward,
  goBack,
  goForward,
  INITIAL_NAVIGATION_HISTORY,
  navigationHistoryStore,
  pushEntry,
  savedNewEntry,
  updateEntryLabel,
} from "./navigationHistory.ts";

test("back and forward keep adjacent int64 versions separate and reject invalid saved targets", () => {
  const record = { profile: "books", table: "invoices", recordId: "12" };
  const first = { ...record, version: "9223372036854775806" };
  const second = { ...record, version: "9223372036854775807" };
  let state = pushEntry(INITIAL_NAVIGATION_HISTORY, first);
  state = pushEntry(state, second);
  assert.deepEqual(state.entries, [first, second]);
  const back = goBack(state);
  assert.deepEqual(back.entry, first);
  assert.deepEqual(goForward(back.state).entry, second);
  assert.equal(pushEntry(state, { ...record, version: "9223372036854775808" }), state);
  assert.equal(pushEntry(state, { ...record, version: "0" }), state);
});

test("pushEntry deduplicates consecutive identical visits and updates label in place", () => {
  let state = INITIAL_NAVIGATION_HISTORY;
  state = pushEntry(state, { profile: "books", table: "invoices", recordId: "12" });
  state = pushEntry(state, { profile: "books", table: "invoices", recordId: "12" });
  assert.equal(state.entries.length, 1);
  assert.equal(state.index, 0);

  state = pushEntry(state, { profile: "books", table: "invoices", recordId: "12", label: "INV-2026-012" });
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].label, "INV-2026-012");
});

test("back and forward traverse stack and new push truncates forward branch", () => {
  let state = INITIAL_NAVIGATION_HISTORY;
  state = pushEntry(state, { profile: "books", table: "invoices", recordId: "1" });
  state = pushEntry(state, { profile: "books", table: "customers", recordId: "5" });
  state = pushEntry(state, { profile: "books", table: "orders", recordId: "9" });

  assert.equal(canGoBack(state), true);
  assert.equal(canGoForward(state), false);

  const stepBack = goBack(state);
  assert.ok(stepBack.entry && "table" in stepBack.entry);
  assert.equal(stepBack.entry?.table, "customers");
  assert.equal(stepBack.entry?.recordId, "5");
  state = stepBack.state;
  assert.equal(canGoForward(state), true);

  const stepForward = goForward(state);
  assert.ok(stepForward.entry && "table" in stepForward.entry);
  assert.equal(stepForward.entry?.table, "orders");
  assert.equal(stepForward.entry?.recordId, "9");

  const branched = pushEntry(state, { profile: "books", table: "payments", recordId: "3" });
  assert.equal(branched.entries.length, 3);
  assert.deepEqual(branched.entries.map((entry) => "table" in entry && entry.table), ["invoices", "customers", "payments"]);
  assert.equal(canGoForward(branched), false);
});

test("history stack respects maximum entry bound", () => {
  let state = INITIAL_NAVIGATION_HISTORY;
  for (let i = 1; i <= 60; i += 1) {
    state = pushEntry(state, { profile: "books", table: "invoices", recordId: String(i) }, 50);
  }
  assert.equal(state.entries.length, 50);
  assert.ok("table" in state.entries[0] && "table" in state.entries[49]);
  assert.equal(state.entries[0].recordId, "11");
  assert.equal(state.entries[49].recordId, "60");
  assert.equal(state.index, 49);
});

test("store withoutRecording prevents duplicate entries during back/forward traversal", () => {
  navigationHistoryStore.getState().reset();
  navigationHistoryStore.getState().push({ profile: "books", table: "invoices", recordId: "1" });
  navigationHistoryStore.getState().push({ profile: "books", table: "customers", recordId: "2" });

  const previous = navigationHistoryStore.getState().back();
  assert.ok(previous && "table" in previous);
  assert.equal(previous?.recordId, "1");
  navigationHistoryStore.getState().withoutRecording(() => {
    navigationHistoryStore.getState().push({ profile: "books", table: "invoices", recordId: "1" });
    navigationHistoryStore.getState().push({ profile: "books", table: "invoices" });
  });
  assert.equal(navigationHistoryStore.getState().entries.length, 2);
  assert.equal(navigationHistoryStore.getState().canForward, true);

  const labeled = updateEntryLabel(
    navigationHistoryStore.getState(),
    { profile: "books", table: "invoices", recordId: "1" },
    "INV-001",
  );
  assert.equal(labeled.entries[0].label, "INV-001");
  navigationHistoryStore.getState().reset();
});

test("back and forward revisit a named route and keep the way of the record", () => {
  const first = { profile: "2026", table: "Orders", recordId: "9" };
  const invoice = { route: "/einvoicing/received?channel=a&id=7", label: "E-554",
    way: [{ label: "#9", to: { profile: first.profile, table: first.table, id: "9" } }] };
  const record = { profile: "2026", table: "Bills", recordId: "901", way: [{ label: invoice.label, to: invoice.route }] };
  const state = pushEntry(pushEntry(pushEntry(INITIAL_NAVIGATION_HISTORY, first), invoice), record);
  const back = goBack(state);
  assert.deepEqual(back.entry, invoice);
  const refreshed = pushEntry(back.state, { ...invoice, label: "E-555" });
  assert.equal(refreshed.entries[1].label, "E-555");
  assert.deepEqual(goForward(refreshed).entry, record);
  assert.deepEqual(goBack(refreshed).entry, first);
  const ordinary = { profile: "2026", table: "Bills", recordId: "901" };
  assert.deepEqual(pushEntry(state, ordinary).entries[2], ordinary);
});

test("back after saving a new entry opens the saved row with its way", () => {
  const history = navigationHistoryStore.getState();
  history.reset();
  const invoice = { route: "/einvoicing/received?id=7", label: "E-554" };
  const entry = { profile: "2026", table: "Bills", way: [{ label: invoice.label, to: invoice.route }] };
  history.push(invoice);
  history.push(entry);
  savedNewEntry(entry.profile, entry.table, "901");
  history.push(invoice);
  assert.deepEqual(history.back(), { ...entry, recordId: "901" });
  assert.deepEqual(history.back(), invoice);
  history.reset();
});

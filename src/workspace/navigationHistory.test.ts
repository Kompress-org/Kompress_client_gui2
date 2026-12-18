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
  assert.equal(stepBack.entry?.table, "customers");
  assert.equal(stepBack.entry?.recordId, "5");
  state = stepBack.state;
  assert.equal(canGoForward(state), true);

  const stepForward = goForward(state);
  assert.equal(stepForward.entry?.table, "orders");
  assert.equal(stepForward.entry?.recordId, "9");

  const branched = pushEntry(state, { profile: "books", table: "payments", recordId: "3" });
  assert.equal(branched.entries.length, 3);
  assert.deepEqual(branched.entries.map((entry) => entry.table), ["invoices", "customers", "payments"]);
  assert.equal(canGoForward(branched), false);
});

test("history stack respects maximum entry bound", () => {
  let state = INITIAL_NAVIGATION_HISTORY;
  for (let i = 1; i <= 60; i += 1) {
    state = pushEntry(state, { profile: "books", table: "invoices", recordId: String(i) }, 50);
  }
  assert.equal(state.entries.length, 50);
  assert.equal(state.entries[0].recordId, "11");
  assert.equal(state.entries[49].recordId, "60");
  assert.equal(state.index, 49);
});

test("store withoutRecording prevents duplicate entries during back/forward traversal", () => {
  navigationHistoryStore.getState().reset();
  navigationHistoryStore.getState().push({ profile: "books", table: "invoices", recordId: "1" });
  navigationHistoryStore.getState().push({ profile: "books", table: "customers", recordId: "2" });

  const previous = navigationHistoryStore.getState().back();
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

import assert from "node:assert/strict";
import test from "node:test";
import {
  parseRecordViewPreference,
  readRecordViewPreference,
  resolveInitialRecordView,
  writeRecordViewPreference,
} from "./recordViewPreference.ts";

test("resolveInitialRecordView respects explicit search param, phones, stored preference, and wide desktop default", () => {
  assert.equal(resolveInitialRecordView({ searchParam: "grid", stored: "split", isPhone: false, isWideDesktop: true }), "grid");
  assert.equal(resolveInitialRecordView({ searchParam: "form", stored: "split", isPhone: false, isWideDesktop: true }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "form", isPhone: false, isWideDesktop: true }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: null, isPhone: false, isWideDesktop: true }), "split");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: null, isPhone: false, isWideDesktop: false }), "form");

  // Phones never enter split view.
  assert.equal(resolveInitialRecordView({ searchParam: "split", stored: "split", isPhone: true, isWideDesktop: false }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "split", isPhone: true, isWideDesktop: false }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "grid", isPhone: true, isWideDesktop: false }), "grid");
  assert.equal(resolveInitialRecordView({ searchParam: "grid", stored: "form", isPhone: true, isWideDesktop: false }), "grid");
});

test("read and write record view preference per owner, profile, and table", () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
  };
  writeRecordViewPreference("srv:u1", "books", "invoices", "split", storage);
  assert.equal(readRecordViewPreference("srv:u1", "books", "invoices", storage), "split");
  assert.equal(readRecordViewPreference("srv:u1", "books", "orders", storage), null);
  assert.equal(parseRecordViewPreference("invalid"), null);
});

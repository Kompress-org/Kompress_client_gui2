import assert from "node:assert/strict";
import test from "node:test";
import {
  parseRecordInspectorPreference,
  parseRecordViewPreference,
  readRecordInspectorPreference,
  readRecordViewPreference,
  resolveInitialInspectorOpen,
  resolveInitialRecordView,
  writeRecordInspectorPreference,
  writeRecordViewPreference,
} from "./recordViewPreference.ts";

test("resolveInitialRecordView defaults to form and respects explicit params, stored preference, and phones", () => {
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: null, isPhone: false }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "split", isPhone: false }), "split");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "grid", isPhone: false }), "grid");
  assert.equal(resolveInitialRecordView({ searchParam: "grid", stored: "form", isPhone: false }), "grid");
  assert.equal(resolveInitialRecordView({ searchParam: "form", stored: "split", isPhone: false }), "form");

  // Phones never enter split view.
  assert.equal(resolveInitialRecordView({ searchParam: "split", stored: "split", isPhone: true }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "split", isPhone: true }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "grid", isPhone: true }), "grid");
  assert.equal(resolveInitialRecordView({ searchParam: "grid", stored: "form", isPhone: true }), "grid");
});

test("resolveInitialInspectorOpen defaults to collapsed and respects stored desktop preference", () => {
  assert.equal(resolveInitialInspectorOpen({ stored: null, isPhone: false }), false);
  assert.equal(resolveInitialInspectorOpen({ stored: true, isPhone: false }), true);
  assert.equal(resolveInitialInspectorOpen({ stored: false, isPhone: false }), false);
  assert.equal(resolveInitialInspectorOpen({ stored: true, isPhone: true }), false);
});

test("read and write global record view and inspector preferences", () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
  };
  assert.equal(readRecordViewPreference(storage), null);
  writeRecordViewPreference("split", storage);
  assert.equal(readRecordViewPreference(storage), "split");
  assert.equal(parseRecordViewPreference("invalid"), null);

  assert.equal(readRecordInspectorPreference(storage), null);
  writeRecordInspectorPreference(true, storage);
  assert.equal(readRecordInspectorPreference(storage), true);
  writeRecordInspectorPreference(false, storage);
  assert.equal(readRecordInspectorPreference(storage), false);
  assert.equal(parseRecordInspectorPreference("maybe"), null);
});

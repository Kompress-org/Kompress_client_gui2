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

test("record views default to Form and only Form and Grid can override the preference", () => {
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: null }), "form");
  assert.equal(resolveInitialRecordView({ searchParam: null, stored: "grid" }), "grid");
  assert.equal(resolveInitialRecordView({ searchParam: "grid", stored: "form" }), "grid");
  assert.equal(resolveInitialRecordView({ searchParam: "form", stored: "grid" }), "form");
});

test("a saved Rows view or URL cannot open the list on startup", () => {
  const stored = readRecordViewPreference({ getItem: () => "split" });
  assert.equal(stored, null);
  assert.equal(resolveInitialRecordView({ searchParam: "split", stored }), "form");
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
  writeRecordViewPreference("grid", storage);
  assert.equal(readRecordViewPreference(storage), "grid");
  assert.equal(parseRecordViewPreference("invalid"), null);

  assert.equal(readRecordInspectorPreference(storage), null);
  writeRecordInspectorPreference(true, storage);
  assert.equal(readRecordInspectorPreference(storage), true);
  writeRecordInspectorPreference(false, storage);
  assert.equal(readRecordInspectorPreference(storage), false);
  assert.equal(parseRecordInspectorPreference("maybe"), null);
});

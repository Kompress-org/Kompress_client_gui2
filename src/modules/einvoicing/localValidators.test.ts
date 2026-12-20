import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isReadCommand } from "../../connection_management/recovery.ts";
import {
  LocalValidatorStatus as Status, canSaveSelection, orderedValidators, selectionChanged, testValidators, validatorOrder, validatorStatusMessage,
  validSelection, validValidatorSettings, type LocalValidatorSettings, type TestLocalValidatorResponse,
} from "./localValidators.ts";

const settings: LocalValidatorSettings = {
  enabled: false,
  ordered_ids: ["a", "b"],
  validators: [
    { id: "c", name: "Other", status: Status.NotExecutable },
    { id: "b", name: "Backup", status: Status.Available },
    { id: "a", name: "Primary", status: Status.Missing },
  ],
  rules_version: "3.0.20",
  revision: "opaque",
  using_server_defaults: false,
};

test("local validator server defaults can be explicitly saved without edits, then require a real change", () => {
  const defaults = { ...settings, enabled: true, using_server_defaults: true };
  assert.equal(selectionChanged(defaults, defaults), false);
  assert.equal(canSaveSelection(defaults, defaults), true);
  assert.equal(canSaveSelection(defaults, { enabled: true, ordered_ids: [] }), false);
  assert.equal(canSaveSelection({ ...defaults, validators: [] }, { enabled: false, ordered_ids: [] }), false);
  assert.equal(canSaveSelection(settings, settings), false);
  assert.equal(canSaveSelection(settings, { ...settings, enabled: true }), true);
  assert.equal(canSaveSelection(settings, { ...settings, ordered_ids: ["b", "a"] }), true);
});

test("local validator selection preserves an ordered subset while disabled and requires a primary when enabled", () => {
  assert.ok(validValidatorSettings(settings));
  assert.ok(validSelection({ enabled: true, ordered_ids: ["a"] }, settings.validators));
  assert.ok(validSelection({ enabled: false, ordered_ids: [] }, settings.validators));
  for (const ordered_ids of [[], ["a", "a"], ["/untrusted/path"]]) {
    assert.equal(validSelection({ enabled: true, ordered_ids }, settings.validators), false);
  }
  assert.equal(validValidatorSettings({ ...settings, revision: "" }), false);
  assert.equal(validValidatorSettings({ ...settings, validators: [...settings.validators, settings.validators[0]] }), false);
  for (const status of [Status.Passed, 0, "available", 99]) {
    const validators = settings.validators.map(v => ({ ...v, status: status as Status }));
    assert.equal(validValidatorSettings({ ...settings, validators }), false, "file discovery cannot certify a working helper");
  }
});

test("local validator ordering promotes backups and retains unselected programs after them", () => {
  const { ordered_ids, validators } = settings;
  const promoted = validatorOrder(ordered_ids, "b", "up");
  assert.deepEqual(promoted, ["b", "a"]);
  assert.deepEqual(orderedValidators(validators, promoted).map(v => v.id), ["b", "a", "c"]);
  assert.deepEqual(validatorOrder(promoted, "b", "down"), ordered_ids);
  assert.deepEqual(validatorOrder(promoted, "b", "up"), promoted);
  assert.deepEqual(validatorOrder(promoted, "a", "down"), promoted);
  assert.deepEqual(validatorOrder(promoted, "c", "up"), promoted);
  assert.deepEqual(validatorOrder(promoted, "b", "select"), promoted);
  assert.deepEqual(validatorOrder(promoted, "c", "select"), ["b", "a", "c"]);
  assert.deepEqual(validatorOrder(promoted, "b", "remove"), ["a"]);
  assert.deepEqual(ordered_ids, ["a", "b"]);
});

test("local validator Test all runs sequentially including unselected programs while disabled", async () => {
  const ids = orderedValidators(settings.validators, settings.ordered_ids).map(v => v.id);
  const events: string[] = [];
  const outcome = await testValidators(ids, settings.rules_version, async id => {
    await Promise.resolve();
    return { id, status: id === "a" ? Status.Missing : id === "b" ? Status.Passed : Status.NotExecutable,
      rules_version: settings.rules_version };
  }, () => true, id => events.push("start " + id), result => events.push(result.id + " " + result.status));
  assert.equal(outcome, "complete");
  assert.deepEqual(events, ["start a", "a 2", "start b", "b 4", "start c", "c 3"]);
});

test("local validator tests stop on session change without attaching results to a new session", async () => {
  let current = true;
  const started: string[] = [];
  const outcome = await testValidators(["a", "b"], settings.rules_version, async id => {
    current = false;
    return { id, status: Status.Passed, rules_version: settings.rules_version };
  }, () => current, id => started.push(id), () => assert.fail("stale result"));
  assert.equal(outcome, "cancelled");
  assert.deepEqual(started, ["a"]);
});

test("local validator tests reject mismatched IDs, versions, file-only status and unknown outcomes", async () => {
  const passed = { id: "a", status: Status.Passed, rules_version: settings.rules_version };
  for (const changes of [{ id: "b" }, { rules_version: "3.0.1" }, { status: Status.Available }, { status: 0 }, { status: 99 }]) {
    const outcome = await testValidators(["a"], settings.rules_version,
      async () => ({ ...passed, ...changes } as TestLocalValidatorResponse),
      () => true, () => {}, () => assert.fail("untrusted test result"));
    assert.equal(outcome, "stale");
  }
});

test("local validator recovery may retry discovery only", () => {
  assert.equal(isReadCommand("einvoicing_get_local_validator_settings"), true);
  assert.equal(isReadCommand("einvoicing_set_local_validator_settings"), false);
  assert.equal(isReadCommand("einvoicing_test_local_validator"), false);
});

test("local validator controls and all typed results are localized with matching parameters", () => {
  const panel = readFileSync(new URL("./LocalValidatorSettingsPanel.tsx", import.meta.url), "utf8");
  const controls = [...panel.matchAll(/"(validator-[a-z-]+)"/g)].map(match => match[1]);
  const keys = new Set(["validator-title", ...controls, ...Object.values(validatorStatusMessage)]);
  const english = new Map<string, string[]>();
  for (const language of ["en", "sk", "cs", "hu"]) {
    const source = readFileSync(new URL(`../../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8");
    const messages = new Map([...source.matchAll(/^(validator-[a-z-]+) = (.+)$/gm)].map(([, key, value]) => [key, value]));
    for (const key of keys) {
      const value = messages.get(key);
      assert.ok(value, language + " " + key);
      assert.doesNotMatch(value, /[;—–]/);
      const params = value.match(/\$\w+/g) ?? [];
      if (language === "en") english.set(key, params);
      else assert.deepEqual(params, english.get(key), language + " " + key);
    }
  }
});

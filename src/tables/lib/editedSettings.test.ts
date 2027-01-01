import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import {
  keepEditedSettings, openSettings, outdateSettings, refreshSettings, settingsBehind, settingsCurrent, settingsDirty, takeSavedSettings,
  type SettingsRules,
} from "./editedSettings.ts";

const { SettingsConflict, SettingsOutdated } = loadSource("tables/components/SettingsConflict") as typeof import("../components/SettingsConflict");
const { getLanguage, initializeLanguage } = loadSource("i18n") as typeof import("../../i18n/index.ts");

type Saved = { revision: string; column: string };
const rules: SettingsRules<Saved, string> = { revision: saved => saved.revision, draft: saved => saved.column, same: (left, right) => left === right };
// As JavaScript numbers these two revisions are the same.
const before: Saved = { revision: "9007199254740992", column: "IBAN" };
const later = (column: string): Saved => ({ revision: "9007199254740993", column });
const edited = { ...openSettings(rules, before), draft: "Account" };

test("a later revision alone never becomes the one a save is based on", () => {
  assert.equal(settingsBehind(rules, edited, later("IBAN").revision), true);
  assert.equal(settingsBehind(rules, edited, before.revision), false);
  const outdated = outdateSettings(edited);
  assert.equal(outdated.saved.revision, before.revision);
  assert.equal(outdated.draft, "Account");
  assert.equal(settingsCurrent(outdated), false, "nothing is saved before the settings were read again");
});

test("without edits the current settings are shown", () => {
  const view = refreshSettings(rules, outdateSettings(openSettings(rules, before)), later("Account"));
  assert.deepEqual(view, openSettings(rules, later("Account")));
  assert.equal(settingsCurrent(view), true);
});

test("edits go on when something else of the table changed", () => {
  const view = refreshSettings(rules, outdateSettings(edited), later("IBAN"));
  assert.deepEqual(view, { saved: later("IBAN"), draft: "Account", outdated: false, conflict: null });
  assert.equal(settingsCurrent(view) && settingsDirty(rules, view), true);
});

test("edits of settings that somebody else changed wait for the person", () => {
  const view = refreshSettings(rules, outdateSettings(edited), later("Reference"));
  assert.deepEqual([view.draft, view.saved, view.conflict], ["Account", before, later("Reference")]);
  assert.equal(settingsCurrent(view), false);
  const kept = keepEditedSettings(view);
  assert.deepEqual(kept, { saved: later("Reference"), draft: "Account", outdated: false, conflict: null });
  assert.equal(settingsDirty(rules, kept), true, "keeping the edits does not save them");
  assert.deepEqual(takeSavedSettings(rules, view), openSettings(rules, later("Reference")));
});

test("the same change by two people is no conflict", () => {
  assert.deepEqual(refreshSettings(rules, outdateSettings(edited), later("Account")), openSettings(rules, later("Account")));
});

test("another change during a conflict has to be read before either choice can be saved", () => {
  const conflict = refreshSettings(rules, edited, later("Reference"));
  assert.equal(settingsBehind(rules, conflict, later("").revision), false, "this one was read already");
  const again = outdateSettings(conflict);
  for (const view of [keepEditedSettings(again), takeSavedSettings(rules, again)]) assert.equal(settingsCurrent(view), false);
});

test("an answer older than the last save is ignored", () => {
  const saved = openSettings(rules, later("Account"));
  assert.equal(refreshSettings(rules, saved, before), saved);
});

test("the warning names both values and offers both ways in every language", () => {
  const nothing = () => {};
  const language = getLanguage();
  const document = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });
  const unset = { en: "not set", sk: "nenastavené", cs: "nenastaveno", hu: "nincs beállítva" } as const;
  try {
    for (const [locale, none] of Object.entries(unset)) {
      initializeLanguage(locale);
      const html = renderToStaticMarkup(createElement(SettingsConflict, {
        differences: [{ name: "IBAN", saved: "Reference", edited: "" }], onTakeSaved: nothing, onKeepEdited: nothing,
      }));
      for (const text of ["IBAN", "Reference", none]) assert.ok(html.includes(text), `${locale}: ${text}`);
      assert.equal(html.match(/<button/g)?.length, 2, locale);
      assert.ok(!html.includes("⟪"), `${locale} has every text`);
      assert.ok(!renderToStaticMarkup(createElement(SettingsOutdated, { reading: false, onRefresh: async () => {} })).includes("⟪"), locale);
    }
  } finally {
    initializeLanguage(language);
    if (document) Object.defineProperty(globalThis, "document", document);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

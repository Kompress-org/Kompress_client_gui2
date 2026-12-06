import assert from "node:assert/strict";
import test from "node:test";

import {
  accountNumberDraftCanonical,
  editAccountNumberDraft,
  formatAccountNumberDisplay,
} from "./accountNumberInput.ts";

test("formatAccountNumberDisplay puts a slash after 3 digits", () => {
  assert.equal(formatAccountNumberDisplay(""), "");
  assert.equal(formatAccountNumberDisplay("31"), "31");
  assert.equal(formatAccountNumberDisplay("311"), "311");
  assert.equal(formatAccountNumberDisplay("3110"), "311/0");
  assert.equal(formatAccountNumberDisplay("311100"), "311/100");
  assert.equal(formatAccountNumberDisplay("013/1"), "013/1");
  assert.equal(formatAccountNumberDisplay("311a"), "311a");
});

test("typing 3 digits automatically inserts a slash and moves caret past it", () => {
  const s1 = editAccountNumberDraft("", "3", 1);
  assert.deepEqual(s1, { display: "3", caret: 1, canonical: "3" });

  const s2 = editAccountNumberDraft(s1.display, "31", 2);
  assert.deepEqual(s2, { display: "31", caret: 2, canonical: "31" });

  const s3 = editAccountNumberDraft(s2.display, "311", 3);
  assert.deepEqual(s3, { display: "311/", caret: 4, canonical: "311" });
  assert.equal(accountNumberDraftCanonical(s3.display), "311");

  const s4 = editAccountNumberDraft(s3.display, "311/1", 5);
  assert.deepEqual(s4, { display: "311/1", caret: 5, canonical: "3111" });

  const s5 = editAccountNumberDraft(s4.display, "311/100", 7);
  assert.deepEqual(s5, { display: "311/100", caret: 7, canonical: "311100" });
});

test("typing a manual slash after the auto-inserted slash does not double it", () => {
  const next = editAccountNumberDraft("311/", "311//", 5);
  assert.deepEqual(next, { display: "311/", caret: 4, canonical: "311" });
});

test("backspacing through the slash does not get stuck", () => {
  const afterDigitDelete = editAccountNumberDraft("311/0", "311/", 4);
  assert.deepEqual(afterDigitDelete, { display: "311/", caret: 4, canonical: "311" });

  const afterSlashDelete = editAccountNumberDraft("311/", "311", 3);
  assert.deepEqual(afterSlashDelete, { display: "311", caret: 3, canonical: "311" });

  const afterThirdDigitDelete = editAccountNumberDraft("311", "31", 2);
  assert.deepEqual(afterThirdDigitDelete, { display: "31", caret: 2, canonical: "31" });

  // Typing a 4th digit after backspacing the trailing slash re-inserts it.
  const reTyped = editAccountNumberDraft("311", "3110", 4);
  assert.deepEqual(reTyped, { display: "311/0", caret: 5, canonical: "3110" });
});

test("editing in the middle and backspacing the slash before analytic digits preserves caret", () => {
  const backspaceSlash = editAccountNumberDraft("311/100", "311100", 3);
  assert.deepEqual(backspaceSlash, { display: "311/100", caret: 3, canonical: "311100" });

  const backspaceBeforeSlash = editAccountNumberDraft("311/100", "31/100", 2);
  assert.deepEqual(backspaceBeforeSlash, { display: "311/00", caret: 2, canonical: "31100" });

  const insertBeforeSlash = editAccountNumberDraft("311/100", "3115/100", 4);
  assert.deepEqual(insertBeforeSlash, { display: "311/5100", caret: 5, canonical: "3115100" });
});

test("invalid input and lone slash stay untouched for backend validation", () => {
  assert.deepEqual(editAccountNumberDraft("311/", "311/a", 5), {
    display: "311/a",
    caret: 5,
    canonical: null,
  });
  assert.deepEqual(editAccountNumberDraft("", "/", 1), {
    display: "/",
    caret: 1,
    canonical: null,
  });
  assert.equal(accountNumberDraftCanonical("311/a"), "311/a");
  assert.equal(accountNumberDraftCanonical("/"), "/");
});

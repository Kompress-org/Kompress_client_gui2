import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import type { BuildRecordCommandsArgs } from "./recordCommands.ts";

const { buildRecordCommands } = loadSource("records/lib/recordCommands") as typeof import("./recordCommands.ts");
const { translate } = loadSource("i18n") as typeof import("../../i18n/index.ts");

function commands(overrides: Partial<BuildRecordCommandsArgs> = {}, onReviewLinks = () => {}) {
  return buildRecordCommands({
    viewMode: "form",
    recordId: "42",
    form: { id: "42" } as BuildRecordCommandsArgs["form"],
    recordAccess: { canInsert: false, canUpdate: false, canDelete: false },
    hasVersions: true,
    linkReview: [{ notify: false }],
    actions: { onReviewLinks } as BuildRecordCommandsArgs["actions"],
    ...overrides,
  } as BuildRecordCommandsArgs);
}

test("reference review follows named versions in desktop and phone record actions", () => {
  for (const isPhone of [false, true]) {
    let opened = false;
    const items = commands({ isPhone, linkReview: [{ notify: true }, { notify: false }] }, () => { opened = true; });
    const versions = items.findIndex(item => item.id === "versions");
    assert.ok(versions >= 0);
    const review = items[versions + 1];
    assert.equal(review.id, "reviewLinks");
    assert.equal(review.label, translate("record-review-links"));
    assert.equal(review.group, "record");
    assert.ok(!review.inBar && !review.blocked);
    review.run();
    assert.ok(opened);
  }
});

test("reference review requires an eligible record and a link outside the notices", () => {
  const available = (overrides: Partial<BuildRecordCommandsArgs>) =>
    commands(overrides).some(item => item.id === "reviewLinks");
  assert.ok(available({ editing: true, dirty: true, busy: true }));
  assert.ok(!available({ linkReview: [] }));
  assert.ok(!available({ linkReview: [{ notify: true }] }));
  assert.ok(!available({ hasVersions: false }));
  assert.ok(!available({ filterEntry: [] }));
  assert.ok(!available({ viewMode: "grid" }));
  assert.ok(!available({ form: null }));
});

test("a manual value can be reset from the commands, naming its field", () => {
  const activeField = { index: 3, def: { originalDisplayName: "Price" } } as BuildRecordCommandsArgs["activeField"];
  const recordAccess = { canInsert: true, canUpdate: true, canDelete: false };
  const find = (overrides: Partial<BuildRecordCommandsArgs>) => commands({ activeField, recordAccess, ...overrides }).find(item => item.id === "resetOverride");
  for (const [activeOverride, label] of [["copied", "record-copied-reset"], ["calculated", "record-script-reset"]] as const) {
    const reset: unknown[] = [];
    const actions = { onResetOverride: (view) => { reset.push(view); } } as BuildRecordCommandsArgs["actions"];
    const command = find({ activeOverride, actions });
    assert.equal(command?.label, `${translate(label)} · Price`);
    assert.ok(!command?.blocked && !command?.inBar);
    command?.run();
    assert.deepEqual(reset, [activeField]);
  }
  assert.equal(find({ activeOverride: null }), undefined);
  assert.ok(find({ activeOverride: "copied", busy: true })?.blocked);
  assert.ok(find({ activeOverride: "copied", recordAccess: { ...recordAccess, canUpdate: false } })?.blocked);
});

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "../../shared/utils/confirmService.ts";
import { runGuardedAction } from "../../shared/utils/guardedAction.ts";
import { archiveConfirmation, publishConfirmation, restoreConfirmation, selectionConfirmation } from "./reportConfirmation.ts";

afterEach(() => registerInteractionDialogHandler(null));
const t = (key: string, args?: object) => [key, ...Object.values(args ?? {})].join(" ");
const report = { title: "Sales", id: "14", archived: false, published_version: 3 };

test("publishing and archiving identify the report and distinguish first publication, replacement and reopening", () => {
  const first = publishConfirmation(t, { ...report, published_version: 0 });
  const update = publishConfirmation(t, report);
  assert.equal(first.description, "impact-report-publish");
  assert.equal(update.description, "impact-report-republish 3");
  assert.equal(update.title, "reports-publish · Sales");
  assert.equal(archiveConfirmation(t, report).title, "reports-archive · Sales");
  assert.equal(archiveConfirmation(t, { ...report, archived: true }).confirmLabel, "reports-unarchive");
});

test("restoring a report warns about the saved draft even when clean and includes unsaved edits in one decision", async () => {
  assert.equal(restoreConfirmation(t, report, 2, false).description, "impact-report-replace-draft");
  let decisions = 0;
  registerInteractionDialogHandler(async dialog => {
    decisions++;
    assert.equal(dialog.title, "impact-report-restore Sales 2");
    assert.equal(dialog.description, "impact-report-replace-draft impact-report-discard-edits");
    assert.equal(dialog.buttons[1].label, "impact-report-overwrite");
    return null;
  });
  const request = restoreConfirmation(t, report, 2, true);
  assert.equal(await runGuardedAction({ current: false }, () => true, request, () => assert.fail()), false);
  assert.equal(decisions, 1);
});

test("selection replacement names both titles and cancellation prevents overwriting or deleting", async () => {
  const replace = selectionConfirmation(t, report.title, "Last week", "This week");
  const remove = selectionConfirmation(t, report.title, "Last week");
  assert.equal(replace.title, "impact-report-replace-selection · Last week");
  assert.equal(replace.description, "impact-report-overwrite-view Sales This week");
  assert.equal(remove.title, "reports-delete-view · Last week");
  registerInteractionDialogHandler(async () => "cancel");
  for (const request of [replace, remove]) {
    assert.equal(await runGuardedAction({ current: false }, () => true, request, () => assert.fail()), false);
  }
});

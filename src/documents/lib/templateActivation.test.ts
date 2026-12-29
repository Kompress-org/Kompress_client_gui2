import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { registerInteractionDialogHandler } from "../../shared/utils/confirmService.ts";
import { activateDocumentTemplate } from "./templateActivation.ts";

afterEach(() => registerInteractionDialogHandler(null));
const t = (key: string, args?: object) => [key, ...Object.values(args ?? {})].join(" ");
const target = {
  name: "Receipt", profile: "Office", version: "v2", versionId: "9007199254740993",
  tables: [], current: () => true, sessionCurrent: () => true, profileCurrent: () => true, invalidate: () => {},
  apply: async (id: string) => ({ success: true, id }),
};

test("declining template activation prevents registration and application on new and existing layouts", async () => {
  const unexpected = async (): Promise<never> => assert.fail("Unexpected write");
  for (const choice of ["cancel", null]) {
    registerInteractionDialogHandler(async () => choice);
    for (const publish of [undefined, unexpected]) {
      for (const tables of [[], ["Receipts", "Items"]]) {
        assert.equal(await activateDocumentTemplate(t, { ...target, tables, publish, apply: unexpected }), null);
      }
    }
  }
});

test("publishing and activating mapped tables uses one decision before either write", async () => {
  const events: string[] = [];
  registerInteractionDialogHandler(async dialog => {
    events.push("review");
    assert.equal(dialog.title, "impact-report-template-publish · Receipt · v2");
    assert.equal(dialog.description, "impact-report-template-library impact-report-template-tables 2 Receipts, Items impact-report-template-profile Office");
    return "confirm";
  });
  await activateDocumentTemplate(t, {
    ...target, tables: ["Receipts", "Items"], versionId: "",
    publish: async () => { events.push("publish"); return "42"; },
    apply: async id => { events.push("apply " + id); return { success: true }; },
  });
  assert.deepEqual(events, ["review", "publish", "apply 42"]);
});

test("switching layouts uses the reviewed version and stops if the profile changes during publication", async () => {
  registerInteractionDialogHandler(async () => "confirm");
  assert.equal((await activateDocumentTemplate(t, target))?.id, target.versionId);
  let current = true;
  assert.equal(await activateDocumentTemplate(t, {
    ...target, profileCurrent: () => current, publish: async () => { current = false; return "43"; },
    apply: async () => assert.fail(),
  }), null);
});

test("attached layouts identify the existing root and selected links before publishing or activating", async () => {
  const attachment = { root_table: "Receipts", lists: [{ collection_path: "lines[]", table_name: "Items", parent_link: "receipt_id" }] };
  for (const publishing of [false, true]) {
    for (const choice of ["cancel", null, "confirm"]) {
      const events: string[] = [];
      registerInteractionDialogHandler(async dialog => {
        events.push("review");
        assert.match(String(dialog.description), /template-attach Receipts.*template-links 1 Items.receipt_id.*template-profile Office/);
        assert.doesNotMatch(String(dialog.description), /template-tables/);
        assert.equal(String(dialog.description).includes("template-replace"), publishing);
        return choice;
      });
      await activateDocumentTemplate(t, {
        ...target, attachment, replacing: publishing,
        publish: publishing ? async () => { events.push("publish"); return "42"; } : undefined,
        apply: async id => { events.push("apply " + id); return { success: true }; },
      });
      assert.deepEqual(events, choice !== "confirm" ? ["review"] : publishing
        ? ["review", "publish", "apply 42"] : ["review", "apply " + target.versionId]);
    }
  }
});

test("leaving after approval completes template activation and invalidates the session without updating the page", async () => {
  registerInteractionDialogHandler(async () => "confirm");
  for (const leave of ["publish", "apply"]) {
    let mounted = true;
    const events: string[] = [];
    const result = await activateDocumentTemplate(t, {
      ...target, current: () => mounted,
      publish: async () => { events.push("publish"); mounted = leave !== "publish"; return "43"; },
      apply: async id => { events.push("apply " + id); mounted = false; return { success: true }; },
      invalidate: () => events.push("invalidate"),
    });
    assert.equal(result, null);
    assert.deepEqual(events, ["publish", "apply 43", "invalidate"]);
  }
});

test("late template results invalidate only the session that successfully applied the change", async () => {
  registerInteractionDialogHandler(async () => "confirm");
  for (const success of [true, false]) {
    for (const sameSession of [true, false]) {
      let session = true;
      let profile = true;
      let invalidated = 0;
      await activateDocumentTemplate(t, {
        ...target, current: () => profile, profileCurrent: () => profile, sessionCurrent: () => session,
        apply: async () => { profile = false; session = sameSession; return { success }; },
        invalidate: () => invalidated++,
      });
      assert.equal(invalidated, success && sameSession ? 1 : 0);
    }
  }
});

test("version verification runs after confirmation and blocks both writes on a conflict or profile switch", async () => {
  const events: string[] = [];
  registerInteractionDialogHandler(async () => { events.push("confirm"); return "confirm"; });
  const unexpected = async (): Promise<never> => assert.fail("Unexpected write");
  await assert.rejects(activateDocumentTemplate(t, {
    ...target, publish: unexpected, apply: unexpected, verify: async () => { events.push("verify"); throw new Error("conflict"); },
  }), /conflict/);
  let profile = true;
  const result = await activateDocumentTemplate(t, {
    ...target, profileCurrent: () => profile, publish: unexpected, apply: unexpected,
    verify: async () => { events.push("verify"); profile = false; },
  });
  assert.equal(result, null);
  assert.deepEqual(events, ["confirm", "verify", "confirm", "verify"]);
});

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { gridCanRefresh, pendingRecordRefresh, recordRefreshDecision, revisionAfterWrite } from "../lib/recordRefresh.ts";
import { saveEnumPosting } from "./save.ts";

const { confirmEnumPosting, reviewEnumPosting } = loadSource("records/enumPosting/confirm") as typeof import("./confirm");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("../../shared/utils/confirmService");
const { configureDateOrder, getDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../../shared/temporal/temporal");
const dateOrder = getDateOrder();
const choice = {
  profile: "Year", table: "Orders", id: "9007199254740993", timezone: "Europe/Bratislava",
  schemaRevision: 1, currentSchemaRevision: () => 1,
  permissions: ["read", "update"].map(action => ({ object: "data:Year/Decisions", action })),
  posting: { table: "Decisions", link: "Order", date: "Day", value: "Choice", options: ["Open", "Closed"] },
  value: "Open", option: "Closed",
};

afterEach(() => {
  registerInteractionDialogHandler(null);
  configureDateOrder(dateOrder);
});

const named = {
  ...choice.posting, options: ["o", "c", "f", "missing"], choices: [
    { state: "o", value: "Open", reserved: false },
    { state: "c", value: "Cancelled", reserved: false },
    { state: "f", value: "Issued", reserved: true },
  ],
};

test("a named independent posting asks once for the public value and local date", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T23:30:00Z") });
  configureDateOrder("day-month-year");
  let asks = 0;
  registerInteractionDialogHandler(async dialog => {
    asks++;
    assert.equal(dialog.title, "Post “Cancelled” for 27-12-2026?");
    return "confirm";
  });
  assert.equal(await confirmEnumPosting({ ...choice, posting: named, value: "o", option: "c" }, () => true), true);
  assert.equal(asks, 1);
});

const manual = { ...choice, posting: { ...named, overridable: true }, value: "o", option: "c" };

test("manual exceptions and automatic resets each ask once and keep the existing date", async () => {
  for (const option of ["c", null]) {
    for (const answer of ["confirm", "cancel", null]) {
      let asks = 0;
      registerInteractionDialogHandler(async dialog => {
        asks++;
        assert.equal(dialog.title, option ? "Set “Cancelled” until you return to automatic?"
          : "Remove the manual value and return to automatic calculation?");
        assert.match(String(dialog.description), /Year.*Decisions.*Orders #9007199254740993.*keeps its date.*Discard.*won’t undo/);
        assert.deepEqual(dialog.buttons.map(button => button.label), ["Cancel", option ? "Set manually" : "Return to automatic"]);
        return answer;
      });
      assert.equal(await confirmEnumPosting({ ...manual, option }, () => true), answer === "confirm");
      assert.equal(asks, 1);
    }
    let current = true;
    registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
    await assert.rejects(confirmEnumPosting({ ...manual, option }, () => current), /record changed after it was loaded/);
  }
});

test("stale, reserved and unauthorized posting choices never open a dialog", async () => {
  registerInteractionDialogHandler(async () => assert.fail("unexpected posting prompt"));
  for (const option of ["c", null]) {
    const request = { ...manual, option };
    assert.equal(await confirmEnumPosting(request, () => false), false);
    assert.equal(await confirmEnumPosting({ ...request, value: "f" }, () => true), false);
    assert.equal(await confirmEnumPosting({ ...request, permissions: choice.permissions.slice(0, 1) }, () => true), false);
  }
  for (const option of ["o", "f", "missing", null]) {
    assert.equal(await confirmEnumPosting({ ...manual, posting: named, option }, () => true), false);
  }
  assert.equal(await confirmEnumPosting({ ...manual, posting: named, permissions: [] }, () => true), false);
});

test("posting shows the independent write, record and local day in the configured date order", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T23:30:00Z") });
  for (const [order, displayed] of [["day-month-year", "27-12-2026"], ["year-month-day", "2026-12-27"]]) {
    configureDateOrder(order);
    registerInteractionDialogHandler(async dialog => {
      assert.equal(dialog.title, `Post “Closed” for ${displayed}?`);
      assert.match(String(dialog.description), /Year.*Decisions.*Orders #9007199254740993.*Discard.*won’t undo/);
      assert.deepEqual(dialog.buttons.map(button => button.label), ["Cancel", "Post now"]);
      return "confirm";
    });
    assert.equal(await confirmEnumPosting(choice, () => true), true);
  }
});

test("ordinary edits, new records, unchanged values and unknown options never ask to post", async () => {
  registerInteractionDialogHandler(async () => assert.fail("unexpected posting prompt"));
  for (const change of [{ posting: undefined }, { id: "" }, { option: "Open" }, { option: "Unknown" }]) {
    assert.equal(await confirmEnumPosting({ ...choice, ...change }, () => true), false);
  }
});

test("posting declines cancellation, dismissal, a stale target and a changed local day", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T22:59:59Z") });
  for (const answer of ["cancel", null]) {
    registerInteractionDialogHandler(async () => answer);
    assert.equal(await confirmEnumPosting(choice, () => true), false);
  }
  let current = true;
  registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
  await assert.rejects(confirmEnumPosting(choice, () => current), /record changed after it was loaded/);
  registerInteractionDialogHandler(async () => { t.mock.timers.tick(1000); return "confirm"; });
  await assert.rejects(confirmEnumPosting(choice, () => true), /record changed after it was loaded/);
});

test("posting reviews defer form and grid refreshes and drain unseen rows or schema after every answer", async () => {
  for (const request of [choice, manual, { ...manual, option: null }]) {
    for (const [answer, remapped] of [["confirm", false], ["confirm", true], ["cancel", true], [null, true]] as const) {
      let open = false;
      let data = 3;
      let schema = 1;
      let seen = data;
      let writes = 0;
      const refresh = () => {
        const form = recordRefreshDecision({
          shown: true, busy: false, saving: false, editing: false, fieldEditing: false, conflict: false,
          viewingSavedVersion: false, filterEntry: false, linkPickerOpen: false, confirmOpen: open, shownKeptRow: false, unsaved: false,
        });
        const grid = gridCanRefresh({ dirtyRows: 0, editingCells: 0, saving: false, loading: false, confirmOpen: open });
        assert.equal(grid, form === "reload");
        return grid ? pendingRecordRefresh(data, seen, schema, 1) : null;
      };
      let respond!: (answer: string | null) => void;
      registerInteractionDialogHandler(() => new Promise(resolve => { respond = resolve; }));
      const review = reviewEnumPosting({ ...request, currentSchemaRevision: () => schema }, () => true, value => { open = value; }, async () => {
        writes++;
        seen = revisionAfterWrite(seen, ++data);
        assert.equal(refresh(), null);
      });
      data++;
      assert.equal(refresh(), null);
      if (remapped) schema++;
      assert.equal(refresh(), null);
      respond(answer);
      if (answer === "confirm" && remapped) await assert.rejects(review, { i18n_key: "record-enum-schema-changed" });
      else await review;
      assert.equal(writes, answer === "confirm" && !remapped ? 1 : 0);
      assert.equal(seen, 3);
      assert.equal(refresh(), schema === 1 ? "rows" : "schema");
      assert.equal(pendingRecordRefresh(data, data, schema, schema), null);
    }
  }
  assert.equal(revisionAfterWrite(3, 4), 4);
});

test("unchanged state cannot authorize a remapped posting before review or during either lookup", async () => {
  const { translateError } = loadSource("i18n") as typeof import("../../i18n");
  const stale = { i18n_key: "record-enum-schema-changed" };
  assert.match(translateError(stale), /No posting was saved.*Review the destination again/);
  const unexpected = async () => assert.fail("a stale destination reached a write");
  for (const request of [choice, manual, { ...manual, option: null }]) {
    for (const step of ["before", "search", "reload"]) {
      for (const existing of [false, true]) {
        let live = { revision: 1, table: request.posting.table };
        const remap = () => { live = { revision: 2, table: "Replacement" }; };
        if (step === "before") remap();
        const reads: string[] = [];
        const states: boolean[] = [];
        registerInteractionDialogHandler(async () => {
          assert.notEqual(step, "before");
          return "confirm";
        });
        const api = {
          async searchTableByColumn(_profile: string, table: string) {
            assert.equal(table, request.posting.table);
            reads.push("search");
            if (step === "search") remap();
            const hits = existing ? [{ id: "73", content_json: JSON.stringify({ row_revision: "8", Choice: "Open" }) }] : [];
            return { hits, total_count: hits.length };
          },
          async getRecord() {
            reads.push("reload");
            if (step === "reload") remap();
            return { data: { State: request.value, row_revision: "7" } };
          },
          createRecord: unexpected,
        };
        await assert.rejects(reviewEnumPosting({ ...request, currentSchemaRevision: () => live.revision },
          () => true, open => states.push(open), async beforeWrite => {
            await saveEnumPosting(api, unexpected, request.profile, request.table, request.id, "7",
              { column: "State", state: request.value, beforeWrite }, request.posting, request.option, request.timezone);
          }), stale);
        assert.notEqual(live.table, request.posting.table);
        assert.deepEqual(states, step === "before" ? [] : [true, false]);
        assert.deepEqual(reads, step === "before" ? [] : step === "search" ? ["search"] : ["search", "reload"]);
      }
    }
  }
});

test("a schema change during profile confirmation blocks the posting retry", async t => {
  const { recordsApi } = loadSource("records/api") as typeof import("../api");
  const { saveRecordWithReview } = loadSource("records/components/OwnerMoveReview") as typeof import("../components/OwnerMoveReview");
  let attempts = 0;
  t.mock.method(recordsApi, "updateRecord", async () => {
    attempts++;
    throw { kind: "versioned-update-confirmation", affected_profiles: ["Year"] };
  });
  let schema = 1;
  registerInteractionDialogHandler(async () => {
    if (attempts) schema++;
    return "confirm";
  });
  await assert.rejects(reviewEnumPosting({ ...choice, currentSchemaRevision: () => schema },
    () => true, () => {}, async beforeWrite => {
      await saveRecordWithReview(choice.profile, choice.posting.table, [], "73", { Choice: "Closed" }, "8", null, null, beforeWrite);
    }), { i18n_key: "record-enum-schema-changed" });
  assert.equal(attempts, 1);
});

test("a stale posting approval reports the change, closes review and never writes", async () => {
  let current = true;
  const states: boolean[] = [];
  registerInteractionDialogHandler(async () => { current = false; return "confirm"; });
  await assert.rejects(reviewEnumPosting(choice, () => current, value => states.push(value),
    async () => assert.fail("stale posting was saved")), /record changed after it was loaded/);
  assert.deepEqual(states, [true, false]);
});

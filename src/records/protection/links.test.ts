import test from "node:test";
import assert from "node:assert/strict";
import type { FieldDefinition } from "../lib/state.ts";
import { loadSource } from "../../shared/test/loadSource.ts";

const { createEmptyFormState, setFieldValue, pendingLinkHydrations } = loadSource("records/lib/state") as typeof import("../lib/state.ts");
const { applyHydratedLinkResponse } = loadSource("records/lib/linkVersions") as typeof import("../lib/linkVersions.ts");

test("choosing a new link on a protected row refreshes only that link", () => {
  const state = createEmptyFormState("shop", "Orders", ["product", "customer"].flatMap<FieldDefinition>(name => {
    const field = { displayName: name, originalDisplayName: name, dataKey: name, dataType: "text" };
    return [{ ...field, isComputed: false, isLink: true, linkTargetTable: name, linkMode: 0 as const },
      { ...field, dataKey: name + "Name", isComputed: true, isLink: false, linkedValue: { linkColumn: name, sourceColumn: "name" } }];
  }));
  state.id = "1";
  state.lookupsSuspended = true;
  state.values = ["2", "Old product", "3", "Saved customer"];
  state.baselineValues = [...state.values];
  setFieldValue(state, 0, "4", true, true);
  assert.deepEqual(pendingLinkHydrations(state).map(link => link.id), ["4"]);
  assert.ok(applyHydratedLinkResponse(state, 0, "4", { data: { name: "Replacement" } }));
  assert.equal(applyHydratedLinkResponse(state, 2, "3", { data: { name: "Today" } }), false);
  assert.deepEqual(state.values, ["4", "Replacement", "3", "Saved customer"]);
});

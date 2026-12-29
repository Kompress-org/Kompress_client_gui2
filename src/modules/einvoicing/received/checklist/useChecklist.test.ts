import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import type { ChecklistTarget } from "./api";
import type { Checklist } from "./model";
import { item, receipt } from "../testDocument.ts";

const { useChecklist } = loadSource("modules/einvoicing/received/checklist/useChecklist") as typeof import("./useChecklist");

test("a page opened again shows what the person left and nothing can be clicked until the new state is here", () => {
  const target: ChecklistTarget = { profile_name: "global", channel: "Postman", id: "7", year: "2026" };
  const kept: Checklist = { document: receipt(), items: [item()], can_create_missing: true, unavailable: "" };
  // The first drawing is what stands there before any answer.
  function first(remembered?: Checklist) {
    let list!: ReturnType<typeof useChecklist>;
    renderToStaticMarkup(createElement(() => { list = useChecklist(target, remembered); return null; }));
    return [list.checklist, list.busy];
  }
  assert.deepEqual(first(kept), [kept, true]);
  // Nothing is shown yet, so there is nothing to hold back.
  assert.deepEqual(first(), [undefined, false]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { Answer, CellValue, ReviewRow } from "../api";

const { typedDates } = loadSource("modules/connect_tables/review/typedDates") as typeof import("./typedDates");
const { Choice } = loadSource("modules/connect_tables/api") as typeof import("../api");

const day = (Temporal: string): CellValue => ({ kind: { Temporal } });
const table = { id: "1", name: "Receipts", global: false };
const row = {
  group: "receipt", source_row: "7", choice: Choice.Create,
  questions: [{ key: "arrived", label: "Arrived on", field_type: "date", missing: false }],
  targets: [{ key: "main", row: "0", display: "", needs_choice: false, candidates: [], cells: [
    { column: { table, id: "4", name: "Due" }, state: 4, before_display: "", after_display: "", accepted: false, missing: false },
  ] }],
} satisfies Pick<ReviewRow, "group" | "source_row" | "choice" | "questions" | "targets">;
const answer: Answer = {
  group: "receipt", source_row: "7", choice: Choice.Create, main_rows: [], rows: {}, create: [], accepted: [],
  inputs: { arrived: day("2027-01-03") }, typed: [{ target: "main", column: "4", value: day("2027-01-17T08:00:00") }],
};

test("typed answers and typed cells are named the way the review shows them", () => {
  assert.deepEqual(typedDates([answer], [row]), [
    { label: "Arrived on", value: "2027-01-03" }, { label: "Due", value: "2027-01-17" },
  ]);
});

test("values that are not dates, left out rows and answers no longer shown are skipped", () => {
  const other: Answer = { ...answer, inputs: { arrived: day("08:30:00") }, typed: [{ target: "main", column: "4", value: { kind: { Text: "2027-01-17" } } }] };
  assert.deepEqual(typedDates([other], [row]), []);
  assert.deepEqual(typedDates([answer], [{ ...row, choice: Choice.LeaveOut }]), []);
  assert.deepEqual(typedDates([answer], [{ ...row, questions: [], targets: [] }]), []);
  assert.deepEqual(typedDates([answer], [{ ...row, source_row: "8" }]), []);
});

import assert from "node:assert/strict";
import test from "node:test";
import { nextOption, scrollOptionStep, type OptionDirection } from "./optionStep.ts";
import { dropdown, equalRows, type Dropdown } from "./simulatedDropdown.ts";

/** Moves the highlight like a key does and returns it with the scroll position. */
function step(view: Dropdown, direction: OptionDirection): [number, number] {
  const from = view.options[view.selected];
  const to = nextOption(view.available, from, direction);
  scrollOptionStep(from, to);
  view.selected = view.options.indexOf(to!);
  assert.ok(view.shown(view.selected), `row ${view.selected} is fully in view at ${view.list.scrollTop}`);
  return [view.selected, view.list.scrollTop];
}
const press = (view: Dropdown, direction: OptionDirection, times: number) => Array.from({ length: times }, () => step(view, direction));

test("every step scrolls the list by a row, then the highlight crosses the rows left and stops at the end", () => {
  const view = dropdown(equalRows(8), { height: 60 });
  assert.deepEqual(press(view, 1, 9), [[1, 20], [2, 40], [3, 60], [4, 80], [5, 100], [6, 100], [7, 100], [7, 100], [7, 100]]);
  assert.deepEqual(press(view, -1, 9), [[6, 80], [5, 60], [4, 40], [3, 20], [2, 0], [1, 0], [0, 0], [0, 0], [0, 0]]);
});

test("a step scrolls a single row while the page is magnified", () => {
  const view = dropdown(equalRows(8), { height: 60, scale: 2 });
  assert.deepEqual(press(view, 1, 7), [[1, 20], [2, 40], [3, 60], [4, 80], [5, 100], [6, 100], [7, 100]]);
  view.list.scrollTop = 0;
  assert.deepEqual(step(view, -1), [6, 80]);
});

test("the list scrolls from the middle of the view too, with the highlight staying in place", () => {
  const view = dropdown(equalRows(20), { height: 100 });
  view.selected = 2;
  for (const direction of [1, 1, 1, -1, -1, -1] as const) {
    step(view, direction);
    assert.equal(view.place(view.selected), 40);
  }
});

test("rows of different heights scroll by their own height and stay fully in view", () => {
  const view = dropdown([20, 50, 30, 60, 20, 40, 20, 35].map((height) => ({ height })), { height: 90 });
  assert.deepEqual(press(view, 1, 7).map(([, top]) => top), [20, 70, 100, 160, 180, 185, 185]);
  assert.deepEqual(press(view, -1, 7).map(([, top]) => top), [165, 130, 110, 70, 40, 0, 0]);
});

test("a step after the wheel took the highlight out of view brings the next row back in full", () => {
  const view = dropdown(equalRows(20), { height: 60 });
  view.selected = 3;
  view.list.scrollTop = 300;
  assert.deepEqual(step(view, 1), [4, 80]);
  view.list.scrollTop = 0;
  assert.deepEqual(step(view, 1), [5, 60]);
  view.list.scrollTop = 300;
  assert.deepEqual(step(view, -1), [4, 80]);
});

test("the last row is shown again after the wheel, although the highlight cannot move", () => {
  const view = dropdown(equalRows(10), { height: 60 });
  view.selected = 9;
  view.list.scrollTop = 0;
  assert.deepEqual(step(view, 1), [9, 140]);
});

test("without an option to come from, the list scrolls only until the option is in view", () => {
  const view = dropdown(equalRows(20), { height: 60 });
  scrollOptionStep(null, view.options[2]);
  assert.equal(view.list.scrollTop, 0);
  scrollOptionStep(null, view.options[7]);
  assert.equal(view.list.scrollTop, 100);
  // A row of the results shown before is no longer in the list.
  const gone = { getBoundingClientRect: () => ({ top: 9000, height: 20 }) } as unknown as Element;
  scrollOptionStep(gone, view.options[9]);
  assert.equal(view.list.scrollTop, 140);
});

test("a sticky header never covers the highlighted row", () => {
  const view = dropdown(equalRows(8, 36), { height: 150, header: 33 });
  assert.deepEqual(step(view, 1), [1, 36]);
  assert.equal(view.place(1), 33);
  view.list.scrollTop = 171;
  assert.deepEqual(step(view, 1), [2, 72]);
  assert.equal(view.place(2), 33);
  assert.deepEqual(press(view, -1, 3), [[1, 36], [0, 0], [0, 0]]);
});

test("the space around the rows is shown at both ends, so cmdk has nothing left to scroll", () => {
  const view = dropdown(equalRows(8), { height: 60, padding: 4 });
  view.selected = 1;
  view.list.scrollTop = 108;
  assert.deepEqual(step(view, -1), [0, 0]);
  view.selected = 6;
  assert.deepEqual(step(view, 1), [7, 108]);
});

test("a group's first row is shown together with its heading", () => {
  for (const kind of ["heading", "label"] as const) {
    const rows = equalRows(6);
    rows[0][kind] = 24;
    rows[3][kind] = 24;
    const view = dropdown(rows, { height: 44 });
    view.selected = 4;
    view.list.scrollTop = 124;
    assert.deepEqual(step(view, -1), [3, 84]);
    assert.ok(view.headingShown(3));
    press(view, -1, 3);
    assert.deepEqual([view.selected, view.list.scrollTop], [0, 0]);
    assert.ok(view.headingShown(0));
  }
});

test("a tall group heading cannot push the highlighted row out of view", () => {
  const rows = equalRows(6);
  rows[2].heading = 40;
  const view = dropdown(rows, { height: 40 });
  view.selected = 1;
  assert.deepEqual(step(view, 1), [2, 60]);
});

test("unavailable rows are stepped over", () => {
  const rows = equalRows(8);
  for (const index of [0, 3, 7]) rows[index].disabled = true;
  const view = dropdown(rows, { height: 60 });
  view.selected = 1;
  view.list.scrollTop = 20;
  assert.deepEqual(press(view, 1, 5), [[2, 40], [4, 80], [5, 100], [6, 100], [6, 100]]);
  assert.deepEqual(press(view, -1, 5), [[5, 80], [4, 60], [2, 20], [1, 0], [1, 0]]);
});

test("a list showing all of its rows leaves the page around it alone", () => {
  const view = dropdown(equalRows(3), { height: 60 });
  assert.deepEqual(press(view, 1, 3), [[1, 0], [2, 0], [2, 0]]);
  assert.deepEqual(press(view, -1, 3), [[1, 0], [0, 0], [0, 0]]);
});

test("an option outside of a list scrolls nothing", () => {
  const view = dropdown(equalRows(8), { height: 60 });
  scrollOptionStep(null, { closest: () => null, parentElement: view.list } as unknown as Element);
  scrollOptionStep(view.options[0], null);
  assert.equal(view.list.scrollTop, 0);
});

test("moves stop at both ends and start at one of them", () => {
  const options = ["a", "b", "c"];
  assert.equal(nextOption(options, "a", 1), "b");
  assert.equal(nextOption(options, "c", 1), "c");
  assert.equal(nextOption(options, "a", -1), "a");
  assert.equal(nextOption(options, null, 1), "a");
  assert.equal(nextOption(options, undefined, -1), "c");
  assert.equal(nextOption([], null, 1), undefined);
});

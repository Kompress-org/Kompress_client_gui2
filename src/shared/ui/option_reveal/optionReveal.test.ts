import assert from "node:assert/strict";
import test from "node:test";
import { nextPickerIndex } from "../../../records/lib/pickerNavigation.ts";
import { createOptionReveal, revealCommandOption, revealOption } from "./optionReveal.ts";

const ROW = 20;

/** A list showing three of its rows, scrolled the way browsers do for `block: "nearest"`. */
function list(count: number) {
  const view = { top: 0, height: 3 * ROW };
  const rows = Array.from({ length: count }, (_, index) => ({
    scrollIntoView(options?: boolean | ScrollIntoViewOptions) {
      assert.deepEqual(options, { block: "nearest" });
      const top = index * ROW;
      if (top < view.top) view.top = top;
      else if (top + ROW > view.top + view.height) view.top = top + ROW - view.height;
    },
  }));
  const shows = (index: number) => index * ROW >= view.top && (index + 1) * ROW <= view.top + view.height;
  return { view, rows, shows };
}

test("moving through a list by key keeps the highlighted option shown both ways", () => {
  const { view, rows, shows } = list(8);
  const state = createOptionReveal();
  let current: number | null = null;
  const move = (direction: 1 | -1) => {
    current = nextPickerIndex(current, rows.length, direction);
    state.follow(String(current), (option) => revealOption(rows[Number(option)]));
    assert.ok(shows(current!), `option ${current} is shown`);
  };
  for (let step = 0; step < rows.length; step += 1) move(1);
  assert.equal(current, 7);
  assert.equal(view.top, 5 * ROW);
  for (let step = 0; step < rows.length; step += 1) move(-1);
  assert.equal(current, 0);
  assert.equal(view.top, 0);
});

test("an option highlighted by the pointer does not move, the next one by key does", () => {
  const state = createOptionReveal();
  const revealed: string[] = [];
  const follow = (option: string | null) => state.follow(option, (value) => revealed.push(value));
  state.point("3");
  follow("3");
  assert.deepEqual(revealed, []);
  follow("4");
  follow("3");
  assert.deepEqual(revealed, ["4", "3"]);
});

test("a pointer resting on the highlighted option does not stop the keys from scrolling", () => {
  const state = createOptionReveal();
  const revealed: string[] = [];
  state.follow("1", (value) => revealed.push(value));
  state.point("1");
  state.follow("2", (value) => revealed.push(value));
  state.follow("1", (value) => revealed.push(value));
  assert.deepEqual(revealed, ["1", "2", "1"]);
});

test("a list without a highlighted option stays where it is", () => {
  const state = createOptionReveal();
  for (const option of [null, undefined, ""]) state.follow(option, () => assert.fail("nothing to reveal"));
  revealOption(null);
  revealCommandOption(null, "0");
});

test("a command list shows the item with the highlighted value, and the heading above a group's first one", () => {
  const revealed: string[] = [];
  const heading = { scrollIntoView: () => revealed.push("heading") };
  const group = { querySelector: (selector: string) => selector === "[cmdk-group-heading]" ? heading : null };
  const parent: { firstElementChild?: unknown } = {};
  const items = ["orders", 'quoted "name"'].map((value) => ({
    getAttribute: (name: string) => name === "data-value" ? value : null,
    closest: (selector: string) => selector === "[cmdk-group]" ? group : null,
    scrollIntoView: () => revealed.push(value),
    parentElement: parent,
  }));
  parent.firstElementChild = items[0];
  const root = { querySelectorAll: (selector: string) => selector === "[cmdk-item]" ? items : [] } as unknown as ParentNode;

  revealCommandOption(root, 'quoted "name" ');
  assert.deepEqual(revealed, ['quoted "name"']);
  revealCommandOption(root, "none");
  assert.deepEqual(revealed, ['quoted "name"']);
  revealCommandOption(root, "orders");
  assert.deepEqual(revealed, ['quoted "name"', "heading", "orders"]);
});

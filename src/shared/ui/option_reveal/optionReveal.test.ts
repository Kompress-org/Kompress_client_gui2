import assert from "node:assert/strict";
import test from "node:test";
import { commandOption, createOptionReveal, revealHighlighted } from "./optionReveal.ts";
import { dropdown, equalRows } from "./simulatedDropdown.ts";

const at = (clientX: number, clientY: number) => ({ clientX, clientY });

test("an option highlighted by the pointer stays where it is, the next one by key scrolls the list", () => {
  const { list, options } = dropdown(equalRows(8), { height: 60 });
  const state = createOptionReveal();
  assert.equal(state.point(options[2], at(10, 50)), true);
  state.follow(options[0], options[2]);
  assert.equal(list.scrollTop, 0);
  state.follow(options[2], options[3]);
  assert.equal(list.scrollTop, 20);
});

test("a pointer moving over the highlighted option does not stop the keys from scrolling", () => {
  const { list, options } = dropdown(equalRows(8), { height: 60 });
  const state = createOptionReveal();
  state.point(options[1], at(10, 30));
  state.follow(options[1], options[2]);
  assert.equal(list.scrollTop, 20);
  state.follow(options[2], options[1]);
  assert.equal(list.scrollTop, 0);
});

test("a pointer resting where the keys scrolled the list does not take the highlight back until it moves", () => {
  const { list, options } = dropdown(equalRows(8), { height: 60 });
  const state = createOptionReveal();
  assert.equal(state.point(options[0], at(10, 10)), true);
  for (const next of [1, 2, 3]) {
    state.follow(options[next - 1], options[next]);
    // The list brings the very row to the pointer that a key goes to next.
    assert.equal(state.point(options[next + 1], at(10, 10)), false);
    assert.equal(state.point(options[next + 1], at(10.6, 10)), false);
    assert.equal(list.scrollTop, next * 20);
  }
  assert.equal(state.point(options[5], at(11.2, 10)), true);
  assert.equal(state.point(options[5], at(11.2, 10)), true);
});

test("a pointer not seen before the highlight was set has to move as well", () => {
  const { options } = dropdown(equalRows(8), { height: 60 });
  const state = createOptionReveal();
  state.follow(null, options[0]);
  assert.equal(state.point(options[2], at(10, 50)), false);
  assert.equal(state.point(options[2], at(10, 50)), false);
  assert.equal(state.point(options[2], at(14, 50)), true);
});

test("the wheel gives the highlight back to a resting pointer", () => {
  const { options } = dropdown(equalRows(8), { height: 60 });
  const state = createOptionReveal();
  state.point(options[0], at(10, 10));
  state.follow(options[0], options[1]);
  assert.equal(state.point(options[1], at(10, 10)), false);
  state.release();
  assert.equal(state.point(options[4], at(10, 10)), true);
});

test("a list without a highlighted option stays where it is and leaves the pointer alone", () => {
  const { list, options } = dropdown(equalRows(8), { height: 60 });
  list.scrollTop = 40;
  const state = createOptionReveal();
  state.follow(options[0], null);
  state.follow(null, undefined);
  assert.equal(list.scrollTop, 40);
  assert.equal(state.point(options[2], at(10, 10)), true);
});

test("a move key brings the highlighted option back, also when it is the last one and the wheel took it away", () => {
  const view = dropdown(equalRows(8), { height: 60 });
  Object.assign(globalThis, { document: { getElementById: (id: string) => id === "list" ? view.list : null } });
  const input = (controls: string | null) => ({ getAttribute: (name: string) => name === "aria-controls" ? controls : null }) as unknown as Element;
  view.selected = 7;
  revealHighlighted(input(null));
  assert.equal(view.list.scrollTop, 0);
  revealHighlighted(input("list"));
  assert.equal(view.list.scrollTop, 100);
  view.selected = -1;
  revealHighlighted(input("list"));
  assert.equal(view.list.scrollTop, 100);
});

test("a command list finds the item with the highlighted value", () => {
  const items = ["orders", 'quoted "name"'].map((value) => ({ getAttribute: (name: string) => name === "data-value" ? value : null }));
  const root = { querySelectorAll: (selector: string) => selector === "[cmdk-item]" ? items : [] } as unknown as ParentNode;
  assert.equal(commandOption(root, 'quoted "name"'), items[1]);
  assert.equal(commandOption(root, "none"), undefined);
  assert.equal(commandOption(null, "orders"), undefined);
});

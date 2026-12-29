import assert from "node:assert/strict";
import test from "node:test";
import * as keys from "../../shared/keybindings/keybindings.ts";
import { paneBindings, paneLimits } from "./paneLayout.ts";

test("Space w shows pane commands, keeps buffer commands separate and ignores typing", () => {
  const calls: string[] = [];
  const limits = paneLimits(90, 48);
  const actions = paneBindings({
    splitRecordPane: (direction) => calls.push(direction),
    focusRecordPane: (forward) => calls.push(forward ? "next" : "previous"),
    closeRecordPane: () => calls.push("close"),
  }, limits, true);
  const step = (key: string) => ({ key, ctrl: false, alt: false, meta: false, shift: false });
  const bindings = [
    ["split_vertical", "w", "v"], ["split_horizontal", "w", "s"], ["close_pane", "w", "d"],
    ["focus_next_pane", "w", "n"], ["focus_prev_pane", "w", "p"], ["close_buffer", "b", "d"],
  ];
  keys.configureKeybindings({
    preset: "helix", show_key_hints: true, unavailable: [], issues: [], conflicts: [],
    modes: { global: bindings.map(([action, prefix, key]) => ({
      source: "preset", action, sequences: [[step("space"), step(prefix), step(key)]],
    })) },
  });
  const remove = keys.registerActions({ ...actions, close_buffer: () => calls.push("buffer") });
  const states: keys.PendingKeybindings[] = [];
  const stop = keys.subscribePending((state) => states.push(state));
  const press = (key: string, target: unknown = null) => keys.dispatchKey({
    key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
    defaultPrevented: false, preventDefault() {}, isComposing: false, target,
  });
  try {
    press(" ");
    press("w");
    assert.deepEqual(states.at(-1)?.continuations.map(({ step }) => step.key).sort(), ["d", "n", "p", "s", "v"]);
    press("Escape");
    for (const [, prefix, key] of bindings) {
      press(" ");
      press(prefix);
      press(key);
    }
    const input = { closest: (selector: string) => selector.split(",").includes("input") ? {} : null };
    for (const key of [" ", "w", "d"]) press(key, input);
    assert.deepEqual(calls, ["vertical", "horizontal", "close", "next", "previous", "buffer"]);
  } finally {
    stop();
    remove();
    keys.configureKeybindings(undefined);
  }
});

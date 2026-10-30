import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../test/loadSource.ts";
import type { KeybindingsSettings } from "./settings/config.ts";

const engine = loadSource("lib/keybindings") as typeof import("./keybindings.ts");
type Step = KeybindingsSettings["bindings"][number]["sequences"][number][number];
const step = (key: string, modifiers: Partial<Step> = {}): Step => ({ key, ctrl: false, alt: false, meta: false, shift: false, ...modifiers });
function event(key: string, options: Record<string, unknown> = {}) {
  return { key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, defaultPrevented: false, isComposing: false, target: null,
    preventDefault() { this.defaultPrevented = true; }, ...options };
}
function target(kind: string) {
  return { closest(selector: string) { return selector.split(",").includes(kind) ? this : null; } };
}
function setup(bindings: Record<string, Step[][]>, handlers: Record<string, () => void>) {
  engine.configureKeybindings({ preset: "vim", show_key_hints: true, bindings: Object.entries(bindings).map(([action, sequences]) => ({ action, sequences })), prompt: [], conflicts: [] });
  return engine.registerActions(handlers);
}
test("prompt keys translate to what the list understands", () => {
  engine.configureKeybindings({ preset: "helix", show_key_hints: true, bindings: [], conflicts: [], prompt: [
    { action: "move_next", sequences: [[step("n", { ctrl: true })], [step("down")]] },
    { action: "completion_previous", sequences: [[step("tab", { shift: true })]] },
    { action: "select", sequences: [[step("enter")]] },
    { action: "exit", sequences: [[step("esc")], [step("c", { ctrl: true })]] },
  ] });
  assert.equal(engine.promptListKey(event("n", { ctrlKey: true })), "ArrowDown");
  assert.equal(engine.promptListKey(event("Tab", { shiftKey: true })), "ArrowUp");
  assert.equal(engine.promptListKey(event("c", { ctrlKey: true })), "Escape");
  // Already the list's own key: translating it again would loop.
  assert.equal(engine.promptListKey(event("ArrowDown")), undefined);
  assert.equal(engine.promptListKey(event("Enter")), undefined);
  assert.equal(engine.promptListKey(event("Escape")), undefined);
  assert.equal(engine.promptListKey(event("n")), undefined);
  assert.equal(engine.promptListKey(event("p", { ctrlKey: true })), undefined);
  engine.configureKeybindings(undefined);
});

function press(key: string, options: Record<string, unknown> = {}) {
  const input = event(key, options);
  engine.dispatchKey(input);
  return input.defaultPrevented;
}

test("three presses, prefix consumption, unmatched cancellation and Escape", () => {
  let fired = 0;
  const stop = setup({ go: [[step("space"), step("b"), step("p")]] }, { go: () => fired++ });
  try {
    assert.equal(press(" "), true);
    assert.equal(press("b"), true);
    assert.equal(fired, 0);
    assert.equal(press("p"), true);
    assert.equal(fired, 1);
    press(" ");
    assert.equal(press("x"), true);
    assert.equal(press("b"), false);
    press(" ");
    assert.equal(press("Escape"), true);
    assert.equal(press("b"), false);
  } finally { stop(); }
});

test("only registered actions swallow keys; later registration wins and removal restores", () => {
  const fired: string[] = [];
  const stop = setup({ go: [[step("g")]], absent: [[step("x")]] }, { go: () => fired.push("first") });
  try {
    assert.equal(press("x"), false);
    const later = engine.registerActions({ go: () => fired.push("later") });
    assert.equal(press("g"), true);
    later();
    press("g");
    assert.deepEqual(fired, ["later", "first"]);
  } finally { stop(); }
});

test("literal shifted characters, case and modified CapsLock", () => {
  const fired: string[] = [];
  const stop = setup({ colon: [[step(":")]], upper: [[step("G")]], lower: [[step("g")]], save: [[step("s", { ctrl: true })]] },
    Object.fromEntries(["colon", "upper", "lower", "save"].map((name) => [name, () => fired.push(name)])));
  try {
    press(":", { shiftKey: true });
    press("G", { shiftKey: true });
    press("g");
    press("S", { ctrlKey: true });
    assert.equal(press("S", { ctrlKey: true, shiftKey: true }), false);
    assert.deepEqual(fired, ["colon", "upper", "lower", "save"]);
  } finally { stop(); }
});

test("typing gates clear pending; Ctrl, Escape and F5 work inside inputs", () => {
  const fired: string[] = [];
  const stop = setup({ leader: [[step("space"), step("b")]], plain: [[step("g")]], save: [[step("s", { ctrl: true })]], cancel: [[step("esc")]], refresh: [[step("f5")]] },
    Object.fromEntries(["leader", "plain", "save", "cancel", "refresh"].map((name) => [name, () => fired.push(name)])));
  try {
    for (const kind of ["input", "textarea", "select", '[contenteditable]:not([contenteditable="false"])', "[data-record-search]", ".ag-root-wrapper"]) {
      press(" ");
      assert.equal(press("g", { target: target(kind) }), false);
      assert.equal(press("b"), false);
    }
    assert.equal(press("S", { ctrlKey: true, target: target("input") }), true);
    assert.equal(press("Escape", { target: target("input") }), true);
    assert.equal(press("F5", { target: target("input") }), true);
    assert.deepEqual(fired, ["save", "cancel", "refresh"]);
  } finally { stop(); }
});

test("dialogs clear pending and native button space is preserved", () => {
  let fired = 0;
  const stop = setup({ go: [[step("space"), step("b")]], enter: [[step("enter")]] }, { go: () => fired++, enter: () => fired++ });
  try {
    assert.equal(press(" ", { target: target("button") }), false);
    assert.equal(press("Enter", { target: target("a[href]") }), false);
    assert.equal(press("Enter", { target: target('[role="tab"]') }), false);
    for (const role of ["dialog", "alertdialog", "menu", "listbox"]) {
      press(" ");
      assert.equal(press("b", { target: target(`[role="${role}"]`) }), false);
      assert.equal(press("b"), false);
    }
    assert.equal(fired, 0);
  } finally { stop(); }
});

test("pending subscribers receive continuations and bare Shift keeps pending", () => {
  const stop = setup({ go: [[step("space"), step("b"), step("p")]] }, { go: () => {} });
  const states: import("./keybindings.ts").PendingKeybindings[] = [];
  const unsubscribe = engine.subscribePending((state) => states.push(state));
  try {
    assert.deepEqual(states[0], { pending: [], continuations: [] });
    press(" ");
    assert.deepEqual(states.at(-1), { pending: [step("space")], continuations: [{ step: step("b"), action: "go" }] });
    const count = states.length;
    assert.equal(press("Shift", { shiftKey: true }), false);
    assert.equal(states.length, count);
    press("b");
    assert.deepEqual(states.at(-1)?.continuations, [{ step: step("p"), action: "go" }]);
    press("p");
    assert.deepEqual(states.at(-1), { pending: [], continuations: [] });
    unsubscribe();
    press(" ");
    assert.equal(states.at(-1)?.pending.length, 0);
  } finally { unsubscribe(); stop(); }
});

test("keysFor formats the first sequence and settings control hints", () => {
  const stop = setup({ go: [[step("space"), step("b"), step("p")]], save: [[step("s", { ctrl: true })]], page: [[step("pageup")]], cancel: [[step("esc")]], refresh: [[step("f5")]] }, {});
  try {
    assert.equal(engine.keysFor("go"), "Space b p");
    assert.equal(engine.keysFor("save"), "Ctrl+S");
    assert.equal(engine.keysFor("page"), "PgUp");
    assert.equal(engine.keysFor("cancel"), "Esc");
    assert.equal(engine.keysFor("refresh"), "F5");
    assert.equal(engine.keysFor("missing"), undefined);
    assert.equal(engine.showKeyHints(), true);
    engine.configureKeybindings({ preset: "default", show_key_hints: false, bindings: [], prompt: [], conflicts: [] });
    assert.equal(engine.showKeyHints(), false);
  } finally { stop(); }
});

test("exact matches beat longer prefixes and ignored events keep pending", () => {
  let fired = 0;
  const stop = setup({ short: [[step("g")]], long: [[step("g"), step("g")]], leader: [[step("space"), step("b")]] }, { short: () => fired++, long: () => fired += 10, leader: () => fired++ });
  try {
    press("g");
    assert.equal(fired, 1);
    press(" ");
    press("x", { defaultPrevented: true });
    press("x", { isComposing: true });
    assert.equal(press("b"), true);
    assert.equal(fired, 2);
  } finally { stop(); }
});

test("listener installation has explicit cleanup", () => {
  let listener: ((event: KeyboardEvent) => void) | undefined;
  const target = {
    addEventListener(name: string, callback: (event: KeyboardEvent) => void) { assert.equal(name, "keydown"); listener = callback; },
    removeEventListener(name: string, callback: (event: KeyboardEvent) => void) { assert.equal(name, "keydown"); assert.equal(callback, listener); listener = undefined; },
  };
  const cleanup = engine.installKeymapListener(target as unknown as Window);
  assert.equal(typeof listener, "function");
  cleanup();
  assert.equal(listener, undefined);
});


test("blockers clear pending without touching events and unregister independently", () => {
  let fired = 0;
  const stop = setup({ go: [[step("g"), step("g")]] }, { go: () => fired++ });
  let blocked = false;
  const unblock = engine.registerKeymapBlocker(() => blocked);
  const other = engine.registerKeymapBlocker(() => true);
  try {
    assert.equal(press("g"), false);
    other();
    assert.equal(press("g"), true);
    blocked = true;
    assert.equal(press("g"), false);
    blocked = false;
    assert.equal(press("g"), true);
    assert.equal(fired, 0);
    unblock();
    press("g");
    assert.equal(fired, 1);
  } finally { other(); unblock(); stop(); }
});

test("missing autofill keys are ignored", () => {
  const stop = setup({ go: [[step("g")]] }, { go: () => assert.fail("unexpected action") });
  try { assert.equal(press(undefined as unknown as string), false); } finally { stop(); }
});

test("unhandled plain keys report only after matching and all gates", () => {
  const seen: string[] = [];
  const stop = setup({ go: [[step("g"), step("g")]], save: [[step("s", { ctrl: true })]] }, { go: () => {}, save: () => {} });
  const unsubscribe = engine.subscribeUnhandledPlainKeys((input) => seen.push(input.key));
  try {
    press("g"); press("g");
    press("g"); press("x");
    press("s", { ctrlKey: true });
    press("x", { target: target("input") });
    press("x", { target: target('[role="dialog"]') });
    press("x", { defaultPrevented: true });
    press("x", { isComposing: true });
    press("Shift"); press("Escape");
    const unblock = engine.registerKeymapBlocker(() => true);
    press("x");
    unblock();
    press("x");
    assert.deepEqual(seen, ["x"]);
    unsubscribe();
    press("z");
    assert.deepEqual(seen, ["x"]);
  } finally { unsubscribe(); stop(); }
});

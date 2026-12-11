import assert from "node:assert/strict";
import test from "node:test";
import * as engine from "./keybindings.ts";
import type { KeybindingsSettings } from "../../diagnostics/settings/config.ts";

type Step = KeybindingsSettings["modes"][string][number]["sequences"][number][number];
const step = (key: string, modifiers: Partial<Step> = {}): Step => ({ key, ctrl: false, alt: false, meta: false, shift: false, ...modifiers });
function event(key: string, options: Record<string, unknown> = {}) {
  return { key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, defaultPrevented: false, isComposing: false, target: null,
    preventDefault() { this.defaultPrevented = true; }, ...options };
}
function target(kind: string) {
  return { closest(selector: string) { return selector.split(",").includes(kind) ? this : null; } };
}
function setup(bindings: Record<string, Step[][]>, handlers: Record<string, () => void>) {
  engine.configureKeybindings({ preset: "vim", show_key_hints: true, modes: { global: Object.entries(bindings).map(([action, sequences]) => ({ action, sequences, source: "user" as const })) }, unavailable: [], issues: [], conflicts: [] });
  return engine.registerActions(handlers);
}
test("prompt keys translate to what the list understands", () => {
  engine.configureKeybindings({ preset: "helix", show_key_hints: true, unavailable: [], issues: [], conflicts: [], modes: { picker: [
    { action: "command_autocomplete", source: "user", sequences: [[step("tab")]] },
    { action: "move_next", source: "user", sequences: [[step("n", { ctrl: true })], [step("down")]] },
    { action: "command_autocomplete_previous", source: "user", sequences: [[step("tab", { shift: true })]] },
    { action: "select", source: "user", sequences: [[step("enter")]] },
    { action: "exit", source: "user", sequences: [[step("esc")], [step("c", { ctrl: true })]] },
  ] } });
  assert.equal(engine.listAction(event("n", { ctrlKey: true })), "move_next");
  assert.equal(engine.listAction(event("Tab")), "command_autocomplete");
  assert.equal(engine.listKey(event("Tab")), "ArrowDown");
  assert.equal(engine.listKey(event("n", { ctrlKey: true })), "ArrowDown");
  assert.equal(engine.listKey(event("Tab", { shiftKey: true })), "ArrowUp");
  // WebKitGTK names Shift+Tab only by its code.
  assert.equal(engine.listKey(event("Unidentified", { shiftKey: true, code: "Tab" })), "ArrowUp");
  assert.equal(engine.listKey(event("c", { ctrlKey: true })), "Escape");
  // Already the list's own key: translating it again would loop.
  assert.equal(engine.listKey(event("ArrowDown")), undefined);
  assert.equal(engine.listKey(event("Enter")), undefined);
  assert.equal(engine.listKey(event("Escape")), undefined);
  assert.equal(engine.listKey(event("n")), undefined);
  assert.equal(engine.listKey(event("p", { ctrlKey: true })), undefined);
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
    for (const kind of ["input", "textarea", "select", '[contenteditable]:not([contenteditable="false"])', "[data-record-search]"]) {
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

test("a focused grid cell gives bound keys to the keymap and keeps the rest", () => {
  const fired: string[] = [];
  const stop = setup({ move_down: [[step("j")]], move_first_line: [[step("g"), step("g")]] },
    { move_down: () => fired.push("down"), move_first_line: () => fired.push("first") });
  try {
    const cell = target(".ag-root-wrapper");
    assert.equal(engine.claimsKey(event("j")), true);
    assert.equal(engine.claimsKey(event("x")), false);
    assert.equal(press("j", { target: cell }), true);
    assert.equal(press("g", { target: cell }), true);
    assert.equal(engine.claimsKey(event("g")), true);
    assert.equal(engine.claimsKey(event("x")), false);
    assert.equal(press("g", { target: cell }), true);
    assert.deepEqual(fired, ["down", "first"]);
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
    engine.configureKeybindings({ preset: "default", show_key_hints: false, modes: {}, unavailable: [], issues: [], conflicts: [] });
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
  const listeners = new Map<string, EventListener>();
  const target = {
    addEventListener(name: string, callback: EventListener) { listeners.set(name, callback); },
    removeEventListener(name: string, callback: EventListener) { assert.equal(callback, listeners.get(name)); listeners.delete(name); },
  };
  const cleanup = engine.installKeymapListener(target as unknown as Window);
  assert.deepEqual([...listeners.keys()], ["keydown", "focusin"]);
  cleanup();
  assert.equal(listeners.size, 0);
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

test("surface stack order, replacement, text and pop restoration", () => {
  const fired: string[] = [];
  engine.configureKeybindings({ preset: "vim", show_key_hints: true, conflicts: [], unavailable: [], issues: [], modes: {
    general: [{ action: "general", source: "user", sequences: [[step("g")]] }],
    global: [{ action: "global", source: "user", sequences: [[step("g")], [step("s", { ctrl: true })]] }],
    nor: [{ action: "record", source: "user", sequences: [[step("g"), step("g")]] }],
    picker: [{ action: "select", source: "user", sequences: [[step("enter")]] }],
  } });
  const stop = engine.registerActions(Object.fromEntries(["general", "global", "record", "select"].map((action) => [action, () => fired.push(action)])));
  try {
    press("g");
    const pop = engine.pushModes(["nor", "global"]);
    press("g"); press("g");
    const popText = engine.pushModes(["global"], { text: true });
    assert.equal(press("g"), false);
    press("s", { ctrlKey: true });
    const popPicker = engine.pushModes(["picker"]);
    assert.equal(press("s", { ctrlKey: true }), false);
    press("Enter");
    popPicker(); popText();
    press("g"); press("g");
    pop();
    press("g");
    assert.deepEqual(fired, ["general", "record", "global", "select", "record", "general"]);
    assert.equal(engine.listAction(event("Enter")), "select");
    assert.equal(engine.listAction(event("Enter"), "palette"), undefined);
    assert.equal(engine.listKey(event("Enter")), undefined);
  } finally { stop(); }
});

test("active modes control hints, pending continuations and dialog ownership", () => {
  const stop = setup({ go: [[step("g"), step("x")]] }, { go: () => {} });
  const states: import("./keybindings.ts").PendingKeybindings[] = [];
  const unsubscribe = engine.subscribePending((state) => states.push(state));
  const root = target('[role="dialog"]');
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { activeElement: root } });
  const pop = engine.pushModes(["global"]);
  try {
    assert.equal(press("g", { target: root }), true);
    assert.deepEqual(states.at(-1)?.continuations, [{ step: step("x"), action: "go" }]);
    assert.equal(press("x", { target: root }), true);
    assert.equal(press("g", { target: target('[role="dialog"]') }), false);
  } finally {
    pop(); unsubscribe(); stop();
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("keysFor prefers the active mode and pop restores the default hints", () => {
  engine.configureKeybindings({ preset: "vim", show_key_hints: true, conflicts: [], unavailable: [], issues: [], modes: {
    general: [{ action: "go", source: "user", sequences: [[step("g")]] }],
    nor: [{ action: "go", source: "user", sequences: [[step("n")]] }],
    picker: [{ action: "other", source: "user", sequences: [[step("p")]] }],
  } });
  assert.equal(engine.keysFor("go"), "g");
  const pop = engine.pushModes(["nor"]);
  try {
    assert.equal(engine.keysFor("go"), "n");
    assert.equal(engine.keysFor("other"), "p");
  } finally { pop(); }
  assert.equal(engine.keysFor("go"), "g");
});

test("higher modes shadow exact keys while keeping lower-mode prefix continuations visible", () => {
  const fired: string[] = [];
  engine.configureKeybindings({ preset: "helix", show_key_hints: true, conflicts: [], unavailable: [], issues: [], modes: {
    nor: [{ action: "go_to_definition", source: "user", sequences: [[step("g"), step("d")]] }],
    global: [
      { action: "next_buffer", source: "preset", sequences: [[step("g"), step("n")]] },
      { action: "previous_buffer", source: "preset", sequences: [[step("g"), step("p")]] },
    ],
  } });
  const stop = engine.registerActions({
    go_to_definition: () => fired.push("def"),
    next_buffer: () => fired.push("next"),
    previous_buffer: () => fired.push("prev"),
  });
  const states: import("./keybindings.ts").PendingKeybindings[] = [];
  const unsubscribe = engine.subscribePending((state) => states.push(state));
  const pop = engine.pushModes(["nor", "global"]);
  try {
    assert.equal(press("g"), true);
    assert.deepEqual(states.at(-1)?.continuations.map((item) => item.action), ["go_to_definition", "next_buffer", "previous_buffer"]);
    assert.equal(engine.claimsKey(event("n")), true);
    assert.equal(press("n"), true);
    assert.deepEqual(fired, ["next"]);
  } finally { pop(); unsubscribe(); stop(); }
});

test("actionIn reads a press in the first mode that binds it", () => {
  engine.configureKeybindings({ preset: "helix", show_key_hints: true, unavailable: [], issues: [], conflicts: [], modes: {
    ins: [{ action: "next_field", source: "user", sequences: [[step("tab")]] }],
    tauri: [{ action: "edit_field", source: "user", sequences: [[step("tab")], [step("enter")]] }],
  } });
  assert.equal(engine.actionIn(event("Tab"), "ins", "tauri"), "next_field");
  assert.equal(engine.actionIn(event("Enter"), "ins", "tauri"), "edit_field");
  assert.equal(engine.actionIn(event("Enter"), "ins"), undefined);
  engine.configureKeybindings(undefined);
});

const drainCanvas = () => new Promise<void>((resolve) => setImmediate(resolve));

test("NOR offers the keymap first and forwards unhandled plain keys", async () => {
  const seen: string[] = [];
  const stop = setup({ go: [[step("g")]] }, { go: () => seen.push("keymap") });
  const unsubscribe = engine.subscribeUnhandledPlainKeys(({ key }) => seen.push(`unhandled:${key}`));
  const unregister = engine.registerCanvasLayer({
    first: () => false,
    send: async ({ key }) => { seen.push(`canvas:${key}`); return "notHandled"; },
    abandon: () => assert.fail("no pending canvas sequence"),
  });
  try {
    assert.equal(press("g"), true);
    assert.equal(press("x"), true);
    assert.deepEqual(seen, []);
    await drainCanvas();
    assert.deepEqual(seen, ["keymap", "canvas:x", "unhandled:x"]);
  } finally { unregister(); unsubscribe(); stop(); }
});

test("a canvas with first() gets first refusal", async () => {
  const seen: string[] = [];
  const stop = setup({ go: [[step("g")], [step("x")]] }, { go: () => seen.push("keymap") });
  const unregister = engine.registerCanvasLayer({
    first: () => true,
    send: async ({ key }) => { seen.push(`canvas:${key}`); return key === "g" ? "consumed" : "notHandled"; },
    abandon: () => assert.fail("no pending canvas sequence"),
  });
  try {
    press("g");
    press("x");
    await drainCanvas();
    assert.deepEqual(seen, ["canvas:g", "canvas:x", "keymap"]);
  } finally { unregister(); stop(); }
});

test("pending owners keep their consultation order when first() changes", async () => {
  const seen: string[] = [];
  const stop = setup({ go: [[step("g"), step("x")]] }, { go: () => seen.push("keymap") });
  let first = false;
  const unregister = engine.registerCanvasLayer({
    first: () => first,
    send: async ({ key }) => { seen.push(`canvas:${key}`); return key === "g" ? "pending" : "consumed"; },
    abandon: () => seen.push("abandon"),
  });
  try {
    press("g");
    await drainCanvas();
    first = true;
    press("x");
    await drainCanvas();
    assert.deepEqual(seen, ["canvas:g", "abandon", "keymap"]);

    press("g");
    await drainCanvas();
    first = false;
    press("x");
    await drainCanvas();
    assert.deepEqual(seen, ["canvas:g", "abandon", "keymap", "canvas:g", "canvas:x"]);
    assert.equal(engine.claimsKey(event("x")), false);
  } finally { unregister(); stop(); }
});

test("a dropped keymap prefix gives an unseen canvas the stroke", async () => {
  const seen: string[] = [];
  const stop = setup({ go: [[step("g"), step("x")]] }, { go: () => assert.fail("unexpected keymap action") });
  const unregister = engine.registerCanvasLayer({
    first: () => true,
    send: async ({ key }) => { seen.push(key); return key === "g" ? "notHandled" : "consumed"; },
    abandon: () => assert.fail("no pending canvas sequence"),
  });
  try {
    press("g");
    press("y");
    await drainCanvas();
    assert.deepEqual(seen, ["g", "y"]);
  } finally { unregister(); stop(); }
});

test("canvas calls are serial and the next key sees the resolved pending owner", async () => {
  const seen: string[] = [];
  const stop = setup({ go: [[step("x")]] }, { go: () => seen.push("keymap") });
  let resolvePrefix!: (outcome: engine.CanvasOutcome) => void;
  const prefix = new Promise<engine.CanvasOutcome>((resolve) => { resolvePrefix = resolve; });
  const unregister = engine.registerCanvasLayer({
    first: () => false,
    send: async ({ key }) => { seen.push(`canvas:${key}`); return key === "g" ? prefix : "consumed"; },
    abandon: () => assert.fail("the canvas resolved its sequence"),
  });
  try {
    press("g");
    press("x");
    await drainCanvas();
    assert.deepEqual(seen, ["canvas:g"]);
    resolvePrefix("pending");
    await drainCanvas();
    assert.deepEqual(seen, ["canvas:g", "canvas:x"]);
  } finally { resolvePrefix("notHandled"); unregister(); stop(); }
});

test("mode changes, dialogs and blockers abandon pending canvas sequences", async () => {
  let abandoned = 0;
  const stop = setup({}, {});
  const unregister = engine.registerCanvasLayer({
    first: () => false,
    send: async () => "pending",
    abandon: () => { abandoned++; },
  });
  try {
    press("g");
    await drainCanvas();
    const pop = engine.pushModes(["nor", "global"]);
    pop();
    assert.equal(abandoned, 1);
    press("g");
    await drainCanvas();
    assert.equal(press("g", { target: target('[role="dialog"]') }), false);
    assert.equal(abandoned, 2);
    press("g");
    await drainCanvas();
    const unblock = engine.registerKeymapBlocker(() => true);
    unblock();
    assert.equal(abandoned, 3);
  } finally { unregister(); stop(); }
});

test("guideSurface reports live registered actions sorted without duplicates", () => {
  const stopA = engine.registerActions({ picker_toggle: () => {}, toggle_sidebar: () => {} });
  const stopB = engine.registerActions({ accounting: () => {}, picker_toggle: () => {} });
  try {
    assert.deepEqual(engine.guideSurface().actions, ["accounting", "picker_toggle", "toggle_sidebar"]);
  } finally {
    stopB();
    assert.deepEqual(engine.guideSurface().actions, ["picker_toggle", "toggle_sidebar"]);
    stopA();
    assert.deepEqual(engine.guideSurface().actions, []);
  }
});

function configureMagnifier() {
  engine.configureKeybindings({ preset: "default", show_key_hints: true, unavailable: [], issues: [], conflicts: [], modes: {
    tauri: [{ action: "magnify", source: "default_config", sequences: [[step("z", { alt: true })]] }],
    magnify: [
      { action: "magnify_in", source: "default_config", sequences: [[step("+")], [step("=")]] },
      { action: "magnify_out", source: "default_config", sequences: [[step("z", { alt: true, shift: true })], [step("-")]] },
      { action: "exit", source: "default_config", sequences: [[step("esc")]] },
    ],
    general: [{ action: "exit", source: "default_config", sequences: [[step("q", { ctrl: true })]] }],
  } });
}

test("Alt+letter matches on QWERTY, QWERTZ and macOS Option layouts", () => {
  configureMagnifier();
  try {
    assert.equal(engine.actionIn(event("z", { code: "KeyZ", altKey: true }), "tauri"), "magnify");
    // macOS Option+Z and Option+Shift+Z type symbols, so only the physical key names the letter.
    assert.equal(engine.actionIn(event("Ω", { code: "KeyZ", altKey: true }), "tauri"), "magnify");
    assert.equal(engine.actionIn(event("¸", { code: "KeyZ", altKey: true, shiftKey: true }), "magnify", "tauri"), "magnify_out");
    // QWERTZ: the key labelled Z sits at physical KeyY and reports "z".
    assert.equal(engine.actionIn(event("z", { code: "KeyY", altKey: true }), "tauri"), "magnify");
    assert.equal(engine.actionIn(event("Z", { code: "KeyY", altKey: true, shiftKey: true }), "magnify", "tauri"), "magnify_out");
    // QWERTZ: the key labelled Y sits at physical KeyZ and must stay Alt+Y.
    assert.equal(engine.actionIn(event("y", { code: "KeyZ", altKey: true }), "tauri"), undefined);
    assert.equal(engine.actionIn(event("z", { code: "KeyZ" }), "tauri"), undefined);
    // Windows reports AltGr as Ctrl+Alt while typing symbols; those are not remapped to letters.
    assert.equal(engine.actionIn(event("|", { code: "KeyZ", altKey: true, ctrlKey: true }), "tauri"), undefined);
  } finally { engine.configureKeybindings(undefined); }
});

test("magnifier mode keys resolve in order and label from their own mode", () => {
  configureMagnifier();
  try {
    assert.equal(engine.actionIn(event("z", { code: "KeyZ", altKey: true }), "magnify", "tauri"), "magnify");
    assert.equal(engine.actionIn(event("+"), "magnify", "tauri"), "magnify_in");
    assert.equal(engine.actionIn(event("="), "magnify", "tauri"), "magnify_in");
    assert.equal(engine.actionIn(event("-"), "magnify", "tauri"), "magnify_out");
    assert.equal(engine.actionIn(event("Escape"), "magnify", "tauri"), "exit");
    assert.equal(engine.keysForIn("magnify", "exit"), "Esc");
    assert.equal(engine.keysForIn("general", "exit"), "Ctrl+Q");
    assert.equal(engine.keysForIn("tauri", "magnify"), "Alt+Z");
    assert.equal(engine.keysForIn("magnify", "magnify_out"), "Alt+Shift+Z");
    assert.deepEqual(engine.allKeysForIn("magnify", "magnify_in"), ["+", "="]);
    assert.equal(engine.keysForIn("magnify", "magnify"), undefined);
    assert.deepEqual(engine.allKeysForIn("magnify", "unknown"), []);
  } finally { engine.configureKeybindings(undefined); }
});

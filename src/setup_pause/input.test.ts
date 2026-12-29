import assert from "node:assert/strict";
import test from "node:test";
import { guardPageInput } from "./input.ts";

test("only the visible overlay blocks page shortcuts, typing and clicks", () => {
  const target = new EventTarget();
  let visible = false;
  const release = guardPageInput(target, () => visible);
  const received: string[] = [];
  const send = (type: string) => target.dispatchEvent(new Event(type, { cancelable: true }));
  const events = ["keydown", "keyup", "beforeinput", "paste", "pointerdown", "mousedown", "click"];
  for (const type of events) target.addEventListener(type, () => received.push(type), { capture: true });

  assert.ok(send("keydown"));
  visible = true;
  for (const type of events) assert.equal(send(type), false);
  assert.deepEqual(received, ["keydown"]);
  visible = false;
  assert.ok(send("beforeinput"));
  visible = true;
  release();
  assert.ok(send("click"));
  assert.deepEqual(received, ["keydown", "beforeinput", "click"]);
});

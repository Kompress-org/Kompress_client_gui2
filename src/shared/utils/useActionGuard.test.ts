import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { useActionGuard } from "./useActionGuard.ts";

test("the action guard rejects repeat clicks and stale callbacks, then releases on failure and unmount", async () => {
  // The probe renders no DOM nodes. Give React a fragment for event registration
  // so its real refs and layout effects run on each commit in the Node suite.
  const view = { HTMLIFrameElement: class {} };
  const body = { nodeName: "BODY" };
  const ownerDocument = Object.assign(new EventTarget(), { nodeType: 9, defaultView: view, body, activeElement: body });
  Object.assign(view, { document: ownerDocument });
  const fragment = Object.assign(new EventTarget(), { nodeType: 11, ownerDocument });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: view });
  let guard!: ReturnType<typeof useActionGuard>;
  function Probe({ target }: { target: string }) {
    guard = useActionGuard(target);
    return null;
  }
  try {
    const root = createRoot(fragment as unknown as DocumentFragment);
    const render = (target: string) => flushSync(() => root.render(createElement(Probe, { target })));
    render("first");
    const first = guard;
    let finish!: () => void;
    const blocked = new Promise<void>(resolve => { finish = resolve; });
    const pending = guard(async current => {
      assert.equal(current(), true);
      await blocked;
      assert.equal(current(), false);
    });
    render("first");
    assert.equal(guard, first);
    const unexpected = async () => assert.fail("unexpected action");
    await guard(unexpected);
    render("second");
    await guard(unexpected);
    finish();
    await pending;
    await first(unexpected);
    await assert.rejects(guard(async () => { throw new Error("failed"); }), /failed/);
    let ran = false;
    await guard(async current => {
      ran = true;
      assert.equal(current(), true);
      root.unmount();
      assert.equal(current(), false);
    });
    assert.equal(ran, true);
    await guard(unexpected);
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

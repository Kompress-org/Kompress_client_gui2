import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { loadSource } from "../../test/loadSource.ts";
import { dropdown, equalRows } from "./simulatedDropdown.ts";

const { useOptionReveal } = loadSource("shared/ui/option_reveal/useOptionReveal") as typeof import("./useOptionReveal");

test("the list follows its highlight a row at a time, and starts anew after it had none", (t) => {
  const { list, options } = dropdown(equalRows(12), { height: 60 });
  // The hook runs in a component without DOM nodes, like the company search in its test.
  const view = { HTMLIFrameElement: class {} };
  const body = { nodeName: "BODY" };
  const ownerDocument = Object.assign(new EventTarget(), {
    nodeType: 9, defaultView: view, body, activeElement: body,
    getElementById: (id: string) => options[Number(id.replace("option-", ""))] ?? null,
  });
  Object.assign(view, { document: ownerDocument });
  const globals = { window: view, document: ownerDocument };
  const previous = Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { configurable: true, value });
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 11, ownerDocument }) as unknown as DocumentFragment);
  t.after(() => {
    flushSync(() => root.unmount());
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  function Probe({ option }: { option: string | null }) {
    useOptionReveal(option);
    return null;
  }
  const highlight = (index: number | null) => {
    flushSync(() => root.render(createElement(Probe, { option: index === null ? null : `option-${index}` })));
    return list.scrollTop;
  };

  assert.deepEqual([0, 1, 2, 3, 3, 2].map(highlight), [0, 20, 40, 60, 60, 40]);
  // While new results load nothing is highlighted, so the first of them is not taken for a step from the last row.
  assert.equal(highlight(null), 40);
  assert.equal(highlight(7), 100);
  assert.equal(highlight(8), 120);
});

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { type TestContext } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { loadSource } from "../shared/test/loadSource.ts";

const { QueryClientProvider } = createRequire(import.meta.url)("@tanstack/react-query") as typeof import("@tanstack/react-query");
const { queryClient } = loadSource("shared/api/queryClient") as typeof import("../shared/api/queryClient");
const { createWorkspaceCache } = loadSource("workspace/workspaceCache") as typeof import("./workspaceCache");
const { useWorkspaceQuery } = loadSource("workspace/useModuleConfiguration") as typeof import("./useModuleConfiguration");

/** Shows one cached answer, here a number, in a component without DOM nodes, like the company search's test. */
function mount(t: TestContext, ask: () => Promise<number>, load: boolean) {
  const view = { HTMLIFrameElement: class {}, setTimeout, clearTimeout };
  const body = { nodeName: "BODY" };
  const ownerDocument = Object.assign(new EventTarget(), { nodeType: 9, defaultView: view, body, activeElement: body });
  Object.assign(view, { document: ownerDocument });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: view });
  const cache = createWorkspaceCache({ getTableStructure: ask } as unknown as Parameters<typeof createWorkspaceCache>[0]);
  cache.resetWorkspaceCacheIfScopeChanged("alice");
  const resource = cache.getSession()!.tableStructure("sales", "orders");
  let shown!: ReturnType<typeof useWorkspaceQuery<number>>;
  function Probe() {
    shown = useWorkspaceQuery(resource, load);
    void shown.data;
    void shown.error;
    return null;
  }
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 11, ownerDocument }) as unknown as DocumentFragment);
  t.after(() => {
    flushSync(() => root.unmount());
    queryClient.clear();
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  flushSync(() => root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe))));
  return { resource, get data() { return shown.data; }, get error() { return shown.error; } };
}

async function until(done: () => boolean) {
  for (let round = 0; round < 100 && !done(); round += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(done());
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

test("a component that only reads shows what others asked for and asks for nothing itself", async (t) => {
  let calls = 0;
  const view = mount(t, async () => ++calls, false);
  await settle();
  assert.equal(calls, 0);
  assert.equal(view.data, undefined);
  await view.resource.fetch();
  await until(() => view.data === 1);
  view.resource.invalidate();
  await settle();
  assert.equal(calls, 1);
  assert.equal(view.data, 1);
});

test("a component that loads asks once, and again after an invalidation", async (t) => {
  let calls = 0;
  const view = mount(t, async () => ++calls, true);
  await until(() => view.data === 1);
  assert.equal(calls, 1);
  view.resource.invalidate();
  await until(() => view.data === 2);
  assert.equal(calls, 2);
});

test("a failure is shown without being asked again, until the next request answers", async (t) => {
  let calls = 0;
  const view = mount(t, async () => {
    calls += 1;
    if (calls === 1) throw new Error("offline");
    return calls;
  }, true);
  await until(() => view.error !== null);
  await settle();
  assert.equal(calls, 1);
  assert.equal(view.data, undefined);
  await view.resource.fetch();
  await until(() => view.data === 2);
  assert.equal(view.error, null);
});

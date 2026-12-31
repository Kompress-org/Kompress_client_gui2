import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { loadSource } from "../../../shared/test/loadSource.ts";

const { useRecordPricing } = loadSource("modules/pricing/hooks/useRecordPricing") as typeof import("./useRecordPricing");
const { usePricingCatalog } = loadSource("modules/pricing/hooks/usePricingCatalog") as typeof import("./usePricingCatalog");
const { pricingApi } = loadSource("modules/pricing/api") as typeof import("../api");
const { useConnection } = loadSource("connection_management/store") as typeof import("../../../connection_management/store");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../../../workspace/store");

/** An open record of 2025 with a price the person already chose, in a component without DOM nodes. */
function mount(t: TestContext) {
  const view = { HTMLIFrameElement: class {}, setTimeout, clearTimeout };
  const body = { nodeName: "BODY" };
  const ownerDocument = Object.assign(new EventTarget(), { nodeType: 9, defaultView: view, body, activeElement: body });
  Object.assign(view, { document: ownerDocument });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: view });
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 11, ownerDocument }) as unknown as DocumentFragment);
  let pricing!: ReturnType<typeof useRecordPricing>;
  let catalog!: ReturnType<typeof usePricingCatalog>;
  const row = {};
  const initialDraft = { selected: {}, reasons: { "1": "agreed by phone" } };
  function Probe() {
    pricing = useRecordPricing({ profile: "2025", table: "Orders", recordId: "7", revision: "3", row, baseline: row,
      editing: true, enabled: true, onAmount() {}, initialDraft });
    catalog = usePricingCatalog("2025", true);
    return null;
  }
  t.after(() => {
    flushSync(() => root.unmount());
    useWorkspace.setState(useWorkspace.getInitialState(), true);
    useConnection.setState(useConnection.getInitialState(), true);
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  flushSync(() => root.render(createElement(Probe)));
  return { get pricing() { return pricing; }, get catalog() { return catalog; } };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 30));

test("a hidden record of another profile asks for no prices, keeps the chosen ones and asks again on return", async t => {
  useWorkspace.setState({ selectedProfile: "2025" });
  // Tauri answers only for the profile the person works in.
  const answer = async <T,>(profile: string, value: T) => {
    if (profile !== useWorkspace.getState().selectedProfile) throw new Error("outside the profile");
    return value;
  };
  const setup = t.mock.method(pricingApi, "getPricingSetup", (profile: string) =>
    answer(profile, { enabled: true, configuration_tables: [], sources: [], bindings: [] }));
  const tables = t.mock.method(pricingApi, "getPricingCatalog", (profile: string) => answer(profile, []));
  const history = t.mock.method(pricingApi, "getPricingHistory", (profile: string) =>
    answer(profile, { decisions: [], has_more: false }));
  const calls = () => [setup, tables, history].map(method => method.mock.callCount());

  const view = mount(t);
  await settle();
  assert.deepEqual(calls(), [1, 1, 1]);

  flushSync(() => useWorkspace.setState({ selectedProfile: "2026" }));
  flushSync(() => useConnection.setState({ endpoint: "https://reconnected" }));
  await settle();
  assert.deepEqual(calls(), [1, 1, 1], "nothing is asked while hidden");
  assert.deepEqual([view.pricing.setupError, view.pricing.historyError, view.catalog.error], ["", "", ""]);

  flushSync(() => useConnection.setState(useConnection.getInitialState(), true));
  flushSync(() => useWorkspace.setState({ selectedProfile: "2025" }));
  await settle();
  assert.deepEqual(calls(), [2, 2, 2]);
  assert.equal(view.pricing.enabled, true);
  assert.deepEqual([view.pricing.setupError, view.pricing.historyError, view.catalog.error, view.catalog.loading], ["", "", "", false]);
  assert.deepEqual(view.pricing.reasons, { "1": "agreed by phone" });
});

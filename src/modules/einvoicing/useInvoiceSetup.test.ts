import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import { emptyChannel } from "./postman/model.ts";
import { setupPreset } from "./presets.ts";
import type { InvoiceSetup } from "./useInvoiceSetup";

const rights = loadSource("auth/authz") as typeof import("../../auth/authz");
const transport = loadSource("shared/api/transport") as typeof import("../../shared/api/transport");
const { useAuth } = loadSource("auth/store") as typeof import("../../auth/store");
const { translate } = loadSource("i18n") as typeof import("../../i18n");
const { useInvoiceSetup } = loadSource("modules/einvoicing/useInvoiceSetup") as typeof import("./useInvoiceSetup");
const { InvoiceTablesTab } = loadSource("modules/einvoicing/InvoiceTablesTab.tsx") as typeof import("./InvoiceTablesTab");

/** Opens the page anew. A static page is never mounted, like one that was left. */
function open() {
  let setup: InvoiceSetup | undefined;
  renderToStaticMarkup(createElement(() => { setup = useInvoiceSetup("global"); return null; }));
  return setup!;
}

test("a setup that is running is not offered again on a refreshed page and still reports its end", async t => {
  t.mock.method(rights, "canManage", () => true);
  useAuth.setState({ authenticated: true, userId: "1", serverId: "server", role: "admin" });
  let finish = () => {};
  t.mock.method(transport, "invoke", async (command: string) => {
    if (command === "plan_profile_blueprint_import") {
      return { can_import: true, plan_sha256: "1", actions: [{ action: "create", resource: "global/einvoices", detail: "" }] };
    }
    assert.equal(command, "import_profile_blueprint");
    await new Promise<void>(done => { finish = done; });
    return { success: true };
  });
  const first = open();
  const result = first.prepare("{}", () => {}, first.same);
  await new Promise(done => setTimeout(done));
  const second = open();
  await assert.rejects(second.prepare("{}", () => {}, second.same), { message: translate("blueprint-review-busy") });
  finish();
  assert.deepEqual(await result, { kind: "applied" });
  const again = second.prepare("{}", () => {}, second.same);
  await new Promise(done => setTimeout(done));
  finish();
  assert.deepEqual(await again, { kind: "applied" });
});

test("somebody who may not plan sees that the tables are there", t => {
  t.mock.method(rights, "canManage", () => false);
  const channel = { ...emptyChannel("global"), format: "Billing", mapping: "Invoice" };
  const preset = setupPreset({ name: "Example", description: "", blueprint_json: JSON.stringify({ profile: { einvoicing: { channels: [channel] } } }) });
  const page = (channels: typeof channel[]) => renderToStaticMarkup(createElement(InvoiceTablesTab, {
    profile: "global", presets: [preset], channels, installation: open(),
  }));
  assert.ok(page([channel]).includes(translate("postman-tables-ready")));
  assert.ok(!page([channel]).includes(translate("postman-tables-admin")));
  assert.ok(!page([]).includes(translate("postman-tables-ready")));
});

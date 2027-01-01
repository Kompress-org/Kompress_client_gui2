import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import { emptyChannel } from "./postman/model.ts";
import { setupPreset, SlovakPreset, type TablePreview } from "./presets.ts";
import type { InvoiceSetup } from "./useInvoiceSetup";
import { BlueprintAction } from "../../tables/lib/blueprintImportPlan.ts";

const rights = loadSource("auth/authz") as typeof import("../../auth/authz");
const transport = loadSource("shared/api/transport") as typeof import("../../shared/api/transport");
const { useAuth } = loadSource("auth/store") as typeof import("../../auth/store");
const { translate } = loadSource("i18n") as typeof import("../../i18n");
const setupModule = loadSource("modules/einvoicing/useInvoiceSetup") as typeof import("./useInvoiceSetup");
const { useInvoiceSetup, previewInvoiceTables } = setupModule;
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
      return { can_import: true, plan_sha256: "1", actions: [{ action: BlueprintAction.Create, resource: "global/einvoices", detail: "" }] };
    }
    assert.equal(command, "import_profile_blueprint");
    await new Promise<void>(done => { finish = done; });
    return { tables_created: 1 };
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

const channel = { ...emptyChannel("global"), format: "Billing", mapping: "Invoice" };
const variants = [SlovakPreset.Standalone, SlovakPreset.Warehouse].map(name => {
  const book = name === SlovakPreset.Warehouse ? "adresar" : "einvoice_adresar";
  const columns = ["Seller", "Buyer"].map(name => ({ name, field_type: `link(${book})` }));
  return setupPreset({ name, description: "", blueprint_json: JSON.stringify({
    profile: { einvoicing: { channels: [channel] } }, tables: [{ name: "einvoices", columns }],
  }) });
});

test("the table preview identifies the address book even when both setups use the same channel", async t => {
  let link = "link(adresar)";
  let buyerLink = link;
  const planned: string[] = [];
  t.mock.method(transport, "invoke", async (command: string, args: { payload: { blueprint_json: string } }) => {
    assert.equal(command, "plan_profile_blueprint_import");
    const blueprint = JSON.parse(args.payload.blueprint_json);
    assert.deepEqual(blueprint.profile.einvoicing.channels, []);
    const [seller, buyer] = blueprint.tables[0].columns;
    planned.push(seller.field_type);
    const matches = seller.field_type === link && buyer.field_type === buyerLink;
    return { can_import: matches, actions: [{ resource: "global/einvoices", action: matches ? BlueprintAction.Reuse : BlueprintAction.Conflict }] };
  });
  for (const [index, target] of ["link(einvoice_adresar)", "link(adresar)"].entries()) {
    link = buyerLink = target;
    for (const route of [[channel], undefined]) {
      const plans = await previewInvoiceTables("global", variants, route);
      assert.deepEqual(plans, [{ preset: variants[index], state: { kind: "ready" } }]);
      assert.deepEqual(planned.splice(0), ["link(einvoice_adresar)", "link(adresar)"]);
    }
  }
  buyerLink = "link(einvoice_adresar)";
  const blocked = await previewInvoiceTables("global", variants, [channel]);
  assert.deepEqual(blocked.map(item => item.state.kind), ["conflict", "conflict"]);
});

test("Connect rechecks the chosen setup and cannot install tables after a ready preview", async t => {
  t.mock.method(rights, "canManage", () => true);
  useAuth.setState({ authenticated: true, userId: "1", serverId: "server", role: "admin" });
  const setup = open();
  const blueprint = variants[1].withoutChannel;
  const imports: unknown[] = [];
  let action: BlueprintAction = BlueprintAction.Conflict;
  t.mock.method(transport, "invoke", async (command: string, args: { payload: unknown }) => {
    if (command === "plan_profile_blueprint_import") {
      assert.deepEqual(args.payload, { target_profile_name: "global", blueprint_json: blueprint, keep_existing_tables: [] });
      return { can_import: action !== BlueprintAction.Conflict, plan_sha256: "warehouse", actions: [{ resource: "global/einvoices", action }] };
    }
    assert.equal(command, "import_profile_blueprint");
    imports.push(args.payload);
    return { tables_created: 1 };
  });
  const recheck = (reviewed: "ready" | "missing") => setup.prepare(blueprint, () => {}, setup.same, reviewed);
  assert.equal((await recheck("ready"))?.kind, "conflict");
  assert.equal((await recheck("missing"))?.kind, "conflict");
  action = BlueprintAction.Reuse;
  assert.equal((await recheck("ready"))?.kind, "ready");
  action = BlueprintAction.Create;
  assert.equal((await recheck("ready"))?.kind, "missing");
  assert.deepEqual(imports, []);
  assert.equal((await recheck("missing"))?.kind, "applied");
  assert.deepEqual(imports, [{ target_profile_name: "global", blueprint_json: blueprint,
    keep_existing_tables: [], expected_plan_sha256: "warehouse" }]);
});

test("a fresh database offers both address books and a warehouse setup shows only its own instructions", t => {
  t.mock.method(rights, "canManage", () => true);
  let previews: TablePreview[] = variants.map(preset => ({ preset, state: { kind: "missing" } }));
  t.mock.method(setupModule, "useInvoicePreviews", () => ({ previews, refresh() {} }));
  const page = () => renderToStaticMarkup(createElement(InvoiceTablesTab, {
    profile: "global", presets: variants, channels: [channel], installation: open(),
  }));
  const fresh = page();
  assert.ok(fresh.includes(translate("postman-tables-warehouse")) && fresh.includes(translate("einvoicing-sk-title")));
  assert.equal(fresh.split(translate("postman-tables-apply")).length - 1, 2);
  previews = [{ preset: variants[1], state: { kind: "ready" } }];
  const warehouse = page();
  assert.ok(warehouse.includes(translate("postman-tables-ready")) && warehouse.includes("adresar"));
  assert.doesNotMatch(warehouse, /einvoice_adresar/);
  previews = variants.map(preset => ({ preset, state: { kind: "conflict", items: ["einvoices"] } }));
  assert.ok(page().includes(translate("postman-tables-conflict")));
  assert.ok(!page().includes(translate("postman-tables-apply")));
});

test("somebody who may not plan sees one neutral status for both setups on the same route", t => {
  t.mock.method(rights, "canManage", () => false);
  const page = (channels: typeof channel[]) => renderToStaticMarkup(createElement(InvoiceTablesTab, {
    profile: "global", presets: variants, channels, installation: open(),
  }));
  assert.equal(page([channel]).split(translate("postman-tables-route")).length - 1, 1);
  assert.ok(!page([channel]).includes(translate("postman-tables-ready")));
  assert.doesNotMatch(page([channel]), /adresar/);
  assert.ok(!page([channel]).includes(translate("postman-tables-admin")));
  assert.ok(!page([]).includes(translate("postman-tables-ready")));
});

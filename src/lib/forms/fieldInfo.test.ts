import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../test/loadSource.ts";
import { LinkMode } from "../linkMode.ts";
import { ScriptEnforcement } from "../scriptEnforcement.ts";
import type { FieldDefinition } from "./state.ts";
import type { FieldOriginKind } from "./fieldInfo.ts";
import type { FormTableScript } from "./scripts.ts";

const { classifyFieldOrigin, fieldTagInfo } = loadSource("lib/forms/fieldInfo") as typeof import("./fieldInfo.ts");
const { translate: tr } = loadSource("i18n") as typeof import("../../i18n/index.ts");

const plain: FieldDefinition = {
  dataKey: "Name", originalDisplayName: "Name", displayName: "Name", dataType: "text",
  isLink: false, isComputed: false,
};

test("lookup and copied links have distinct tags and only stale copies warn", () => {
  const lookup = { ...plain, isLink: true, linkTargetTable: "Customers", linkMode: LinkMode.Lookup };
  const copied = { ...lookup, linkMode: LinkMode.Copied };
  assert.equal(classifyFieldOrigin(lookup), "link-lookup");
  assert.equal(classifyFieldOrigin(copied), "link-copied");
  assert.deepEqual(fieldTagInfo(lookup, { stale: true }), {
    kind: "link-lookup", label: tr("field-tag-lookup"),
    title: tr("field-tag-lookup-title", { table: "Customers" }), tone: "muted",
  });
  assert.deepEqual(fieldTagInfo(copied), {
    kind: "link-copied", label: tr("field-tag-copied"),
    title: tr("field-tag-copied-title", { table: "Customers" }), tone: "muted",
  });
  assert.deepEqual(fieldTagInfo(copied, { stale: true }), {
    kind: "link-copied", label: tr("field-tag-copied"),
    title: tr("field-tag-copied-stale-title", { table: "Customers" }), tone: "warning",
  });
});

test("linked value tags identify the link, source and known mode", () => {
  const linked = { linkColumn: "Customer_Link", sourceTable: "Customers", sourceColumn: "Name" };
  const cases: [FieldDefinition, string][] = [
    [{ ...plain, linkedValue: { ...linked, mode: LinkMode.Lookup } }, "field-tag-from-lookup-title"],
    [{ ...plain, linkedValue: { ...linked, mode: LinkMode.Copied } }, "field-tag-from-copied-title"],
    [{ ...plain, linkedValue: linked }, "field-tag-from-title"],
    [{ ...plain, dataKey: "__link_display_Customer_Link_0", originalDisplayName: "Customers.Name" }, "field-tag-from-title"],
  ];
  for (const [field, titleKey] of cases) {
    assert.equal(classifyFieldOrigin(field), "linked-value");
    assert.deepEqual(fieldTagInfo(field), {
      kind: "linked-value", label: tr("field-tag-from", { link: "Customer_Link" }),
      title: tr(titleKey, { link: "Customer_Link", source: "Customers.Name" }), tone: "muted",
    });
  }
});

test("script tags distinguish server evaluation and disappear after an override", () => {
  const script: FormTableScript = {
    id: 1, targetColumn: "Name", targetColumnType: "text", script: "value", description: "",
    dependencies: [], clientEvaluable: true, enforcement: ScriptEnforcement.Strict,
  };
  const client = { ...plain, isComputed: true, script };
  const server = { ...plain, script: { ...script, clientEvaluable: false } };
  const overridable = { ...plain, script: { ...script, enforcement: ScriptEnforcement.Overridable } };

  assert.equal(classifyFieldOrigin(client), "script-strict");
  assert.equal(classifyFieldOrigin(server), "script-strict");
  assert.deepEqual(fieldTagInfo(client), {
    kind: "script-strict", label: tr("field-tag-formula"),
    title: tr("field-tag-formula-title", { script: "value" }), tone: "muted",
  });
  assert.deepEqual(fieldTagInfo(server), {
    kind: "script-strict", label: tr("field-tag-formula"),
    title: tr("field-tag-formula-server-title", { script: "value" }), tone: "muted",
  });
  assert.equal(classifyFieldOrigin(overridable), "script-overridable");
  assert.deepEqual(fieldTagInfo(overridable), {
    kind: "script-overridable", label: tr("field-tag-auto-editable"),
    title: tr("field-tag-auto-editable-title", { script: "value" }), tone: "muted",
  });
  assert.equal(fieldTagInfo(overridable, { overridden: true }), null);
});

test("ledger, FX, child references and read-only columns have tags while editable columns do not", () => {
  const cases: [Partial<FieldDefinition>, FieldOriginKind, string, string][] = [
    [{ quantityLedger: true }, "ledger", "field-tag-ledger", tr("field-tag-ledger-title")],
    [{ booleanLedger: 2 }, "ledger", "field-tag-ledger", tr("field-tag-ledger-title")],
    [{ fixedCurrency: "EUR" }, "fx", "field-tag-fx", tr("field-tag-fx-title")],
    [{ childReference: { table: "Items", column: "Order", profile: "sales" } }, "child-reference", "field-tag-children", tr("field-tag-children-title", { table: "Items" })],
    [{ isComputed: true }, "readonly", "field-tag-readonly", tr("field-tag-readonly-title")],
  ];
  for (const [overrides, kind, labelKey, title] of cases) {
    const field = { ...plain, ...overrides };
    assert.equal(classifyFieldOrigin(field), kind);
    assert.deepEqual(fieldTagInfo(field), { kind, label: tr(labelKey), title, tone: "muted" });
  }
  assert.equal(classifyFieldOrigin(plain), "plain");
  assert.equal(fieldTagInfo(plain), null);
});

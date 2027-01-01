import assert from "node:assert/strict";
import test from "node:test";
import {
  GrantableObjectKind,
  inspectablePermissionObjects,
  permissionObjectLabel,
  resolvePermissionExplanation,
  resolvePermissionSubjectRole,
  type InspectablePermissionObject,
} from "./permissionExplain.ts";

function payload(overrides: Record<string, unknown> = {}) {
  return {
    role: "accountant",
    permissions: [],
    effective: [],
    objects: [{ object: "data:books/invoices", profile_name: "books", table_name: "invoices", kind: GrantableObjectKind.Table, allowed_actions: ["read", "insert"] }],
    ...overrides,
  };
}

test("explains a direct grant before the same effective access", () => {
  const result = resolvePermissionExplanation(payload({
    permissions: [{ object: "data:books/invoices", action: "read" }],
    effective: [{ object: "data:*", action: "read" }],
  }), "accountant", "data:books/invoices", "read");
  assert.equal(result.state, "direct");
  assert.equal(result.matchedObject, "data:books/invoices");
});

test("explains inherited effective access when no direct grant matches", () => {
  const result = resolvePermissionExplanation(payload({
    effective: [{ object: "data:books/invoices", action: "read" }],
  }), "accountant", "data:books/invoices", "read");
  assert.equal(result.state, "inherited");
});

test("matches a trailing wildcard and prefers an exact reason", () => {
  const wildcard = resolvePermissionExplanation(payload({
    permissions: [{ object: "data:*", action: "read" }],
    effective: [{ object: "data:*", action: "read" }],
  }), "accountant", "data:books/invoices", "read");
  assert.equal(wildcard.state, "direct");
  assert.equal(wildcard.matchedObject, "data:*");

  const exact = resolvePermissionExplanation(payload({
    permissions: [{ object: "data:*", action: "read" }, { object: "data:books/invoices", action: "read" }],
  }), "accountant", "data:books/invoices", "read");
  assert.equal(exact.matchedObject, "data:books/invoices");
});

test("denies when no effective grant matches", () => {
  assert.equal(resolvePermissionExplanation(payload(), "accountant", "data:books/invoices", "read").state, "denied");
});

test("treats allowed_actions as caller grantability, not subject access", () => {
  const notGrantable = payload({
    permissions: [{ object: "data:books/invoices", action: "delete" }],
  });
  assert.equal(resolvePermissionExplanation(notGrantable, "accountant", "data:books/invoices", "delete").state, "direct");

  const inherited = payload({
    effective: [{ object: "data:*", action: "delete" }],
  });
  assert.equal(resolvePermissionExplanation(inherited, "accountant", "data:books/invoices", "delete").state, "inherited");

  assert.equal(resolvePermissionExplanation(payload(), "accountant", "data:books/invoices", "delete").state, "denied");
});

test("explains when the server exposes no inspectable objects", () => {
  const result = resolvePermissionExplanation(payload({ objects: [] }), "accountant", "", "read");
  assert.equal(result.state, "unavailable");
  assert.match(result.label, /no inspectable objects/);
});

test("returns unavailable for malformed payloads and absent objects", () => {
  assert.equal(resolvePermissionExplanation(null, "accountant", "data:books/invoices", "read").state, "unavailable");
  assert.equal(resolvePermissionExplanation(payload({ permissions: [{ object: "data:*:bad", action: "read" }] }), "accountant", "data:books/invoices", "read").state, "unavailable");
  assert.equal(resolvePermissionExplanation(payload({ objects: [{ object: "data:books/invoices", allowed_actions: "read" }] }), "accountant", "data:books/invoices", "read").state, "unavailable");
  assert.equal(resolvePermissionExplanation(payload(), "accountant", "data:books/missing", "read").state, "unavailable");
  assert.match(resolvePermissionExplanation(payload(), "accountant", "data:books/invoices", "manage").label, /unsupported action/);
  assert.equal(resolvePermissionExplanation(payload(), null, "data:books/invoices", "read").state, "unavailable");
});

test("labels inspectable permission objects in accountant-readable terms", () => {
  const cases: Array<[InspectablePermissionObject, string]> = [
    [{ object: "data:*", kind: GrantableObjectKind.AllData, allowed_actions: [] }, "All data tables"],
    [{ object: "journal:*", kind: GrantableObjectKind.AllJournals, allowed_actions: [] }, "All journals"],
    [{ object: "exchange-rates:*", kind: GrantableObjectKind.AllExchangeRates, allowed_actions: [] }, "All exchange rates"],
    [{ object: "data:books/*", profile_name: "books", kind: GrantableObjectKind.Profile, allowed_actions: [] }, "books / All tables"],
    [{ object: "journal:books", profile_name: "books", kind: GrantableObjectKind.Journal, allowed_actions: [] }, "books / Journal"],
    [{ object: "exchange-rates:books", profile_name: "books", kind: GrantableObjectKind.ExchangeRates, allowed_actions: [] }, "books / Exchange rates"],
    [{ object: "data:books/invoices", profile_name: "books", table_name: "invoices", kind: GrantableObjectKind.Table, allowed_actions: [] }, "books / invoices"],
    [{ object: "future:object", kind: 99, allowed_actions: [] }, "future:object"],
  ];

  for (const [item, expected] of cases) assert.equal(permissionObjectLabel(item), expected);
});

test("rejects an empty or partly malformed inspectable-object catalog", () => {
  assert.deepEqual(inspectablePermissionObjects(payload({ objects: [] })), []);
  assert.deepEqual(inspectablePermissionObjects(payload({
    objects: [
      { object: "data:books/invoices", allowed_actions: ["read"] },
      { object: "data:books/credit-notes", allowed_actions: [1] },
    ],
  })), []);
});

test("resolves role subjects and user subjects from the loaded users", () => {
  const users = [{ username: "alice", role: "accountant" }];
  assert.equal(resolvePermissionSubjectRole({ kind: "role", name: "auditor" }, users), "auditor");
  assert.equal(resolvePermissionSubjectRole({ kind: "user", username: "alice" }, users), "accountant");
  assert.equal(resolvePermissionSubjectRole({ kind: "user", username: "missing" }, users), null);
});

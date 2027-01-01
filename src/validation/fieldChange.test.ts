import assert from "node:assert/strict";
import test from "node:test";
import { allowFieldChange } from "./fieldChange.ts";

const field = { data_key: "Name", required: false, locked: false };
const options = {
  hasData: true,
  validation: { ...field, required: true },
  saved: async () => field,
  current: () => true,
  confirm: async () => { throw new Error("Unexpected confirmation"); },
};

test("validation skips empty tables and unchanged direct rules", async () => {
  assert.ok(await allowFieldChange({ ...options, hasData: false }));
  assert.ok(await allowFieldChange({ ...options, hasData: false, validation: null }));
  assert.ok(await allowFieldChange({ ...options, validation: field, saved: async () => ({ ...field, limits: null }) }));
});

test("a guide checks no value, so writing, changing or clearing it needs no approval", async () => {
  const guided = (description: string) => ({ ...field, pattern: { rules: [], description } });
  for (const [saved, validation] of [[field, guided("New")], [guided("Old"), guided("New")], [guided("Old"), field]]) {
    assert.ok(await allowFieldChange({ ...options, validation, saved: async () => saved }));
  }
});

test("populated fields and validation sets require one explicit approval before writing", async () => {
  for (const validation of [options.validation, null]) {
    for (const approve of [false, true]) {
      let asked = 0;
      const allowed = await allowFieldChange({ ...options, validation, confirm: async () => { asked++; return approve; } });
      assert.equal(asked, 1);
      assert.equal(allowed, approve);
    }
  }
});

test("validation refuses stale targets during metadata lookup and after approval", async () => {
  let active = true;
  const current = () => active;
  assert.equal(await allowFieldChange({ ...options, current, saved: async () => { active = false; return field; } }), false);
  active = true;
  assert.equal(await allowFieldChange({ ...options, current, confirm: async () => { active = false; return true; } }), false);
});

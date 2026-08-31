import assert from "node:assert/strict";
import test from "node:test";

import { hasSavingRecordBuffer, pendingRecordBufferCount } from "./workspaceUnsaved.ts";

test("background dirty and saving buffers count as pending workspace changes", () => {
  const buffers = [
    { dirty: false, saving: false },
    { dirty: true, saving: false },
    { dirty: false, saving: true },
  ];
  assert.equal(pendingRecordBufferCount(buffers), 2);
  assert.equal(hasSavingRecordBuffer(buffers), true);
});

test("a clean workspace has no pending record changes", () => {
  assert.equal(pendingRecordBufferCount([{ dirty: false, saving: false }]), 0);
  assert.equal(hasSavingRecordBuffer([{ dirty: false, saving: false }]), false);
});

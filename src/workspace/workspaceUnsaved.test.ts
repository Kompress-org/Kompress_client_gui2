import assert from "node:assert/strict";
import test from "node:test";

import { hasSavingRecordBuffer, pendingRecordBufferCount } from "./workspaceUnsaved.ts";

test("background dirty, saving and kept-row buffers count as pending workspace changes", () => {
  const buffers = [
    { dirty: false, saving: false, kept: [] },
    { dirty: true, saving: false, kept: [] },
    { dirty: false, saving: true, kept: [] },
    { dirty: false, saving: false, kept: [{}] },
  ];
  assert.equal(pendingRecordBufferCount(buffers), 3);
  assert.equal(hasSavingRecordBuffer(buffers), true);
});

test("a clean workspace has no pending record changes", () => {
  assert.equal(pendingRecordBufferCount([{ dirty: false, saving: false, kept: [] }]), 0);
  assert.equal(hasSavingRecordBuffer([{ dirty: false, saving: false, kept: [] }]), false);
});

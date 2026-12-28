import assert from "node:assert/strict";
import test from "node:test";
import { sameChatHistory } from "./chatHistory.ts";

test("clearing chat accepts streaming updates but never a new, empty or replaced conversation", () => {
  const history = [{ id: "one", content: "question" }, { id: "two", content: "" }];
  const updated = [history[0], { id: "two", content: "reply" }];
  assert.equal(sameChatHistory(history, updated), true);
  assert.equal(sameChatHistory([], []), false);
  assert.equal(sameChatHistory(history, [...history, { id: "three" }]), false);
  assert.equal(sameChatHistory(history, [{ id: "new" }, history[1]]), false);
});

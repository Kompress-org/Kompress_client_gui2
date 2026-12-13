import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createSharedSchemeLsp,
  type SchemeLspClientLike,
  type SchemeLspState,
  type SchemeLspTransportLike,
} from "./sharedSchemeLspCore.ts";

function flushMicrotasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("createSharedSchemeLsp", () => {
  it("shares one LSP connection across multiple editors and closes only when the last unmounts", async () => {
    let connects = 0;
    let closes = 0;
    let disconnects = 0;

    const manager = createSharedSchemeLsp({
      async connect() {
        connects += 1;
        const transport: SchemeLspTransportLike = {
          send() {},
          subscribe() {},
          unsubscribe() {},
          close() { closes += 1; },
        };
        return transport;
      },
      createClient(): SchemeLspClientLike {
        return {
          initializing: Promise.resolve(),
          connect() {},
          disconnect() { disconnects += 1; },
          plugin() { return []; },
        };
      },
    });

    const statesA: SchemeLspState[] = [];
    const statesB: SchemeLspState[] = [];

    const a = manager.acquire((s) => statesA.push(s));
    const b = manager.acquire((s) => statesB.push(s));
    await flushMicrotasks();

    assert.equal(connects, 1);
    assert.equal(statesA.at(-1)?.status, "steel-lsp-connected");
    assert.equal(statesB.at(-1)?.status, "steel-lsp-connected");
    assert.strictEqual(statesA.at(-1)?.client, statesB.at(-1)?.client);

    a.release();
    assert.equal(closes, 0);
    assert.equal(disconnects, 0);

    b.release();
    assert.equal(closes, 1);
    assert.equal(disconnects, 1);
  });

  it("broadcasts failures to all mounted editors and reconnects on retry", async () => {
    let attempt = 0;
    const errorTrigger: { current: ((msg: string) => void) | null } = { current: null };

    const manager = createSharedSchemeLsp({
      async connect(onError) {
        attempt += 1;
        errorTrigger.current = onError;
        if (attempt === 1) throw new Error("not installed");
        return {
          send() {},
          subscribe() {},
          unsubscribe() {},
          close() {},
        };
      },
      createClient(): SchemeLspClientLike {
        return {
          initializing: Promise.resolve(),
          connect() {},
          disconnect() {},
          plugin() { return []; },
        };
      },
    });

    const statesA: SchemeLspState[] = [];
    const statesB: SchemeLspState[] = [];
    const a = manager.acquire((s) => statesA.push(s));
    const b = manager.acquire((s) => statesB.push(s));
    await flushMicrotasks();

    assert.equal(statesA.at(-1)?.status, "steel-lsp-unavailable");
    assert.equal(statesB.at(-1)?.status, "steel-lsp-unavailable");

    a.retry();
    await flushMicrotasks();

    assert.equal(attempt, 2);
    assert.equal(statesA.at(-1)?.status, "steel-lsp-connected");
    assert.equal(statesB.at(-1)?.status, "steel-lsp-connected");

    errorTrigger.current?.("server exited");
    assert.equal(statesA.at(-1)?.status, "steel-lsp-unavailable");
    assert.equal(statesB.at(-1)?.status, "steel-lsp-unavailable");

    a.release();
    b.release();
  });
});

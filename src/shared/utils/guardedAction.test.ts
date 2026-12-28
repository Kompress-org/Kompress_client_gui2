import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, test, type TestContext } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../test/loadSource.ts";

const React = createRequire(import.meta.url)("react") as typeof import("react");
const { useGuardedAction } = loadSource("shared/utils/useGuardedAction") as typeof import("./useGuardedAction");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("./confirmService");
const connection = loadSource("connection_management/context") as typeof import("../../connection_management/context");

afterEach(() => registerInteractionDialogHandler(null));

const review = { title: "Replace script?", confirmLabel: "Replace script", destructive: true };

// Server rendering has no commit phase. Retain the component's refs between
// target changes and run layout effects for the real shared action guard.
function mountGuard(t: TestContext) {
  const refs: { current: unknown }[] = [];
  let cursor = 0;
  let cleanup: (() => void) | undefined;
  t.mock.method(React, "useRef", (initial: unknown) => refs[cursor++] ??= { current: initial });
  t.mock.method(React, "useLayoutEffect", (setup: () => () => void) => {
    cleanup?.();
    cleanup = setup();
  });
  function render(target: string) {
    cursor = 0;
    let run!: ReturnType<typeof useGuardedAction>;
    function Probe() {
      run = useGuardedAction(target);
      return null;
    }
    renderToStaticMarkup(React.createElement(Probe));
    return run;
  }
  return { render, unmount: () => cleanup?.() };
}

test("cancel, dismissal and a missing dialog leave the draft and write untouched", async t => {
  const run = mountGuard(t).render("script");
  for (const choice of ["cancel", null, undefined]) {
    registerInteractionDialogHandler(choice === undefined ? null : async () => choice);
    assert.equal(await run(review, () => assert.fail()), false);
  }
  assert.equal(await run(null, () => {}), true);
});

test("approval is discarded if the reviewed target changes", async t => {
  const { render, unmount } = mountGuard(t);
  const run = render("first");
  registerInteractionDialogHandler(async () => { render("second"); return "confirm"; });
  assert.equal(await run(review, () => assert.fail()), false);
  const latest = render("third");
  registerInteractionDialogHandler(async () => { unmount(); return "confirm"; });
  assert.equal(await latest(review, () => assert.fail()), false);
});

test("double activation is suppressed during both review and writing, including after a rerender", async t => {
  const { render } = mountGuard(t);
  let run = render("first");
  const duplicate = () => run(null, () => assert.fail());
  let writes = 0;
  registerInteractionDialogHandler(async dialog => {
    assert.deepEqual(dialog.buttons.map(button => button.id), ["cancel", "confirm"]);
    assert.equal(await duplicate(), false);
    return "confirm";
  });
  assert.equal(await run(review, async () => {
    writes++;
    run = render("second");
    assert.equal(await duplicate(), false);
  }), true);
  assert.equal(writes, 1);
  assert.equal(await run(null, () => {}), true);
});

test("preflight can stop before opening a stale dialog and errors release the lock", async t => {
  const { render } = mountGuard(t);
  let run = render("first");
  assert.equal(await run(async isCurrent => {
    assert.equal(await run(null, () => assert.fail()), false);
    run = render("second");
    return isCurrent();
  }, () => assert.fail()), false);
  await assert.rejects(run(null, () => { throw new Error("refused"); }), /refused/);
  assert.equal(await run(null, () => {}), true);
});

test("a connection switch invalidates approval even before a rerender", async t => {
  const { render } = mountGuard(t);
  const run = render("script");
  const finish = await connection.beginSwitch();
  try {
    assert.equal(await run(async () => assert.fail(), () => assert.fail()), false);
  } finally { finish(); }
  registerInteractionDialogHandler(async () => { connection.advanceGeneration(); return "confirm"; });
  assert.equal(await run(review, () => assert.fail()), false);
  assert.equal(await run(null, () => assert.fail()), false);
  assert.equal(await render("script")(null, () => {}), true);
});

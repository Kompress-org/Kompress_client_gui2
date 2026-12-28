import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, test, type TestContext } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../test/loadSource.ts";

const React = createRequire(import.meta.url)("react") as typeof import("react");
const { useDraftAction } = loadSource("shared/utils/useDraftAction") as typeof import("./useDraftAction");
const { registerInteractionDialogHandler } = loadSource("shared/utils/confirmService") as typeof import("./confirmService");

afterEach(() => registerInteractionDialogHandler(null));

// Retain refs and commit layout effects across server renders of the real hook.
function draftEditor(t: TestContext) {
  const refs: { current: unknown }[] = [];
  let index = 0;
  let unmount: (() => void) | undefined;
  t.mock.method(React, "useRef", (value: unknown) => refs[index++] ??= { current: value });
  t.mock.method(React, "useLayoutEffect", (commit: () => () => void) => {
    unmount?.();
    unmount = commit();
  });
  function render(target: string) {
    index = 0;
    let run!: ReturnType<typeof useDraftAction>;
    function Editor() {
      run = useDraftAction([target]);
      return null;
    }
    renderToStaticMarkup(React.createElement(Editor));
    return run;
  }
  return { render, close: () => unmount?.() };
}

test("a draft action runs once after approval and never on cancel or dismiss", async t => {
  const run = draftEditor(t).render("line");
  let writes = 0;
  let prompts = 0;
  const start = () => run({ title: "Discard?" }, () => { writes++; });
  for (const result of ["cancel", null, "confirm"]) {
    registerInteractionDialogHandler(async () => { prompts++; return result; });
    const first = start();
    assert.equal(await start(), false);
    assert.equal(await first, result === "confirm");
  }
  assert.equal(prompts, 3);
  assert.equal(writes, 1);
});

test("a changed or unmounted draft invalidates approval and a clean action skips the dialog", async t => {
  const editor = draftEditor(t);
  let writes = 0;
  const write = () => { writes++; };
  const first = editor.render("line")(async () => true, write);
  const next = editor.render("assignment");
  assert.equal(await first, false);
  assert.equal(await next(null, write), true);
  const last = next(async () => true, write);
  editor.close();
  assert.equal(await last, false);
  assert.equal(await next(null, write), false);
  assert.equal(writes, 1);
});

test("a callback kept by an older draft cannot ask or apply to the current target", async t => {
  const editor = draftEditor(t);
  const previous = editor.render("first");
  const current = editor.render("second");
  const unexpected = () => assert.fail("stale draft");
  assert.equal(await previous(unexpected, unexpected), false);
  assert.equal(await current(null, () => {}), true);
});

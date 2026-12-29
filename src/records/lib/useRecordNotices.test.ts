import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useRecordNotices } from "./useRecordNotices.ts";

type Notices = ReturnType<typeof useRecordNotices>;

function noticeStates(...steps: ((notices: Notices) => void)[]) {
  const states: [string, boolean][] = [];
  function Probe() {
    const notices = useRecordNotices();
    states.push([notices.error, notices.noticesOpen]);
    steps.shift()?.(notices);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return states;
}

test("each failed record save opens notices and dismissal keeps the inline error", () => {
  const failure = "Quantity would become negative.";
  assert.deepEqual(noticeStates(
    notices => notices.setSaveError(failure),
    notices => notices.setNoticesOpen(false),
    notices => notices.setSaveError(failure),
  ), [["", false], [failure, true], [failure, false], [failure, true]]);
});

test("ordinary errors and saves without failures do not open notices", () => {
  assert.deepEqual(noticeStates(
    notices => notices.setError("Could not load row"),
    notices => notices.setSaveError(""),
  ), [["", false], ["Could not load row", false], ["", false]]);
});

import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../src/shared/test/loadSource.ts";

const { RecordNavigation } = loadSource("records/components/RecordTopBar") as typeof import("../../../src/records/components/RecordTopBar");
const { translate: tr } = loadSource("i18n") as typeof import("../../../src/i18n");

function navigation(position: number, filtered: boolean) {
  const count = 10000;
  return renderToStaticMarkup(createElement(RecordNavigation, {
    viewMode: "form",
    form: { id: String(position), currentPosition: position, totalCount: count },
    recordFilter: filtered ? { query: "test", fields: [] } : null,
    tablePosition: filtered ? { current: position * 10, total: count * 10 } : null,
    positionText: `${position}/${count}`,
    filterPositionText: tr("record-filter-position", { position, count }),
  } as ComponentProps<typeof RecordNavigation>));
}

describe("desktop record navigation", () => {
  it("keeps both arrows stationary as record and match positions gain digits", async () => {
    await $("#root > *").waitForExist({ timeout: 15000 });
    await browser.execute(() => document.fonts.ready.then(() => true));
    for (const filtered of [false, true]) {
      const positions = await browser.execute((samples, labels) => {
        const bar = document.createElement("div");
        bar.className = "record-bar";
        bar.style.cssText = "position:fixed;left:0;top:0;width:64rem";
        document.body.append(bar);
        try {
          return samples.map((markup) => {
            bar.innerHTML = markup;
            const buttons = [...bar.querySelectorAll("button")];
            return labels.map((label) => {
              const { left, top } = buttons.find((button) => button.getAttribute("aria-label") === label)!.getBoundingClientRect();
              return { left, top };
            });
          });
        } finally {
          bar.remove();
        }
      }, [9, 10, 9999, 10000].map((position) => navigation(position, filtered)),
      [tr("record-command-previous"), tr("record-command-next")]);
      for (const position of positions.slice(1)) expect(position).toEqual(positions[0]);
    }
  });
});

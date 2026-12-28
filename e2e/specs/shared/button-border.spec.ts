import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../src/shared/test/loadSource.ts";

const { Button } = loadSource("shared/ui/button") as typeof import("../../../src/shared/ui/button");

describe("button selection", () => {
  it("keeps the next button stationary when an outlined choice becomes filled", async () => {
    await $("#root > *").waitForExist({ timeout: 15000 });
    await browser.execute(() => document.fonts.ready.then(() => true));
    const samples = (["outline", "default", "secondary"] as const).map((variant) =>
      renderToStaticMarkup(createElement(Button, { variant, reserveBorder: true }, "Choice")));
    const positions = await browser.execute((samples) => {
      const row = document.createElement("div");
      row.style.cssText = "position:fixed;left:0;top:0;display:flex";
      document.body.append(row);
      try {
        return samples.map((sample) => {
          row.innerHTML = sample + "<button>Next</button>";
          return row.lastElementChild!.getBoundingClientRect().left;
        });
      } finally {
        row.remove();
      }
    }, samples);
    expect(positions).toEqual([positions[0], positions[0], positions[0]]);
  });
});

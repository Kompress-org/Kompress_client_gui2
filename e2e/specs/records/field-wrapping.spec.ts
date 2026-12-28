import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { RecordFormFieldsProps } from "../../../src/records/components/RecordFormFields";
import { loadSource } from "../../../src/shared/test/loadSource.ts";

const { RecordFormFields } = loadSource("records/components/RecordFormFields") as typeof import("../../../src/records/components/RecordFormFields");

// Use the form's actual markup and the app's stylesheet in WebKit without a server or a saved record.
function fields(value: string, active: number, editing = false, isPhone = false, cursor = 0) {
  const values = [value, "SK" + "1234567890".repeat(8), "9".repeat(48), "42"];
  const fieldViews = values.map((text, index) => {
    const name = ["Name", "Code", "Amount", "Link"][index];
    return {
      index, value: text, displayValue: text, isBoolean: false, choices: null,
      linkDisplay: index === 3 ? value : undefined,
      def: { dataKey: name, originalDisplayName: name, dataType: ["text", "text", "numeric", "bigint"][index], isLink: index === 3 },
    };
  });
  return renderToStaticMarkup(createElement(RecordFormFields, {
    form: { values }, fieldViews, active, editing, isPhone, wide: true, fieldEditing: editing ? active : null,
    cursor, selection: null, recordAccess: { canInsert: true, canUpdate: true },
    fieldValidations: [], visitedFields: new Set<number>(), staleLinkColumns: new Set<string>(),
    canResetOverride: () => false, multilineEditor: () => isPhone && value.length > 80,
  } as RecordFormFieldsProps));
}

function measure(markup: string, width = 24) {
  return browser.execute((markup, width) => {
    const page = document.createElement("div");
    page.className = "record-page";
    // A wide window can still leave a narrow form beside the inspector.
    page.style.cssText = "position:fixed;left:0;top:0;width:80rem";
    page.innerHTML = `<div class="record-body" style="flex:none">
      <section class="record-fields-pane" style="flex:none;width:${width}rem">
        <div class="record-fields-scroll">${markup}</div>
      </section>
    </div>`;
    document.body.append(page);
    try {
      return [...page.querySelectorAll<HTMLElement>(".record-field-value")].map((cell) => {
        const text = cell.querySelector<HTMLElement>(".record-field-text, textarea")!;
        return {
          height: cell.offsetHeight,
          fits: text.scrollWidth <= text.clientWidth + 1 && text.scrollHeight <= text.clientHeight + 1,
          value: text instanceof HTMLTextAreaElement ? text.value : text.textContent,
        };
      });
    } finally {
      page.remove();
    }
  }, markup, width);
}

describe("record field wrapping", () => {
  const name = "International Trading Company of Central Europe ".repeat(3).trim();

  before(async () => {
    await $("#root > *").waitForExist({ timeout: 15000 });
    await browser.execute(() => document.fonts.ready.then(() => true));
  });

  it("keeps the end caret on the same line when the value exactly fills the field", async () => {
    const value = "0000000000000000";
    const result = await browser.execute((samples) => {
      const page = document.createElement("div");
      page.className = "record-page";
      page.style.cssText = "position:fixed;left:0;top:0;width:40rem";
      document.body.append(page);
      try {
        let width = 0;
        return samples.map((markup) => {
          page.innerHTML = markup;
          const text = page.querySelector<HTMLElement>(".record-field-text")!;
          text.style.flex = "none";
          text.style.width = "max-content";
          if (!width) width = Math.ceil(text.getBoundingClientRect().width);
          text.style.width = width + "px";
          const line = text.getBoundingClientRect();
          const caret = text.querySelector(".record-canvas-caret")!.getBoundingClientRect();
          return { height: line.height, caretWidth: caret.width, endOffset: caret.left - line.right, onLine: caret.top < line.bottom };
        });
      } finally {
        page.remove();
      }
    }, [fields(value, 0), fields(value, 0, false, false, value.length)]);
    expect(result[1].height).toBe(result[0].height);
    expect(result[1].caretWidth).toBeGreaterThan(0);
    expect(Math.abs(result[1].endOffset)).toBeLessThanOrEqual(1);
    expect(result[1].onLine).toBe(true);
  });

  it("moves wrapping with the active field and keeps amounts visible", async () => {
    const first = await measure(fields(name, 0));
    const second = await measure(fields(name, 1));
    expect(first[0].height).toBeGreaterThan(second[0].height);
    expect(second[1].height).toBeGreaterThan(first[1].height);
    for (const cell of [first[0], second[1], first[2], second[2]]) expect(cell.fits).toBe(true);
    expect(first[0].value).toBe(name);
  });

  it("expands the linked name only while its row is active", async () => {
    const inactive = await measure(fields(name, 0));
    const active = await measure(fields(name, 3));
    expect(active[3].height).toBeGreaterThan(inactive[3].height);
    expect(active[3].fits).toBe(true);
    expect(active[3].value).toBe(name);
  });

  it("keeps the same lines in read and edit mode as text and width change", async () => {
    for (const phone of [false, true]) {
      for (const width of [22, 38]) {
        for (const value of [name, "A".repeat(96), "Short"]) {
          const [read] = await measure(fields(value, 0, false, phone), width);
          const [edit] = await measure(fields(value, 0, true, phone), width);
          expect(edit.value).toBe(value);
          expect(edit.fits).toBe(true);
          expect(edit.height).toBe(read.height);
        }
      }
    }
  });
});

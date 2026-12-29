import { createRequire } from "node:module";
import { createElement, useContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../src/shared/test/loadSource.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { useWorkspace } = loadSource("workspace/store") as typeof import("../../../src/workspace/store");
const { RecordTabs } = loadSource("records/components/RecordTabs") as typeof import("../../../src/records/components/RecordTabs");
const { RecordFieldsScroll } = loadSource("records/recordSize/RecordFieldsScroll") as typeof import("../../../src/records/recordSize/RecordFieldsScroll");
const { FieldPopupClassName } = loadSource("shared/ui/field-popup") as typeof import("../../../src/shared/ui/field-popup");
const { Select, SelectTrigger } = loadSource("shared/ui/select") as typeof import("../../../src/shared/ui/select");

function tabs() {
  // Server rendering reads Zustand's initial snapshot. Restore it before the next example.
  const state = useWorkspace.getInitialState();
  const { recordBuffers, recordPlaces, activeRecordBufferKey } = state;
  try {
    state.recordBuffers = ["Customer invoices", "Warehouse documents"].map((table, i) => ({
      profile: "global", table, key: String(i + 1), id: "123", kept: [],
      dirty: false, saving: false, newRecord: false, saveError: "",
    }));
    const row = { kind: "record", id: "45" } as const;
    state.recordBuffers[0].kept.push({
      row, position: 45, draft: { values: {}, baselineValues: {}, rowRevision: "1", stickyValues: {}, lastRowValues: {}, companyQueries: {} },
    });
    state.recordPlaces = [{ kind: "buffer", key: 1 }, { kind: "kept", key: 1, row }, { kind: "buffer", key: 2 }];
    state.activeRecordBufferKey = "2";
    return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(RecordTabs, { renderEditor: () => null })));
  } finally {
    Object.assign(state, { recordBuffers, recordPlaces, activeRecordBufferKey });
  }
}

function formRows(count: number) {
  return renderToStaticMarkup(createElement(RecordFieldsScroll, {
    children: createElement("div", { className: "record-fields" },
      Array.from({ length: count }, (_, key) => createElement("div", { key, className: "record-field-row" },
        createElement("div", { className: "record-field-label" },
          createElement("span", { className: "record-field-name min-w-0 truncate" }, `Field ${key + 1}`)),
        createElement("div", { className: "record-field-value" }, "Value")))),
  }));
}

// Radix portals mount only on the client. Render representative items with the field's
// popup class, then move them out of the form before measuring them in WebKit.
function PopupSamples() {
  const className = useContext(FieldPopupClassName);
  return createElement("div", { className, "data-popup": "" },
    createElement("div", { "data-slot": "select-item", className: "text-sm" }, "Selected"),
    createElement("div", { "data-slot": "command-item", className: "text-sm" },
      "Company", createElement("span", { className: "text-xs" }, "Address")));
}

describe("record sizing", () => {
  before(async () => {
    await $("#root > *").waitForExist({ timeout: 15000 });
    await browser.execute(() => document.fonts.ready.then(() => true));
  });

  it("fits a small tab shortfall and still scrolls a crowded buffer strip sideways", async () => {
    const sizes = await browser.execute((markup) => {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;top:0;left:0;width:80rem";
      host.innerHTML = markup;
      document.body.append(host);
      try {
        const list = host.querySelector<HTMLElement>('[role="tablist"]')!;
        const measure = () => ({ x: list.scrollWidth - list.clientWidth, y: list.scrollHeight - list.clientHeight });
        const wide = measure();
        list.style.width = (list.clientWidth - 4) + "px";
        const near = measure();
        const endsVisible = [...list.children].every(tab => {
          const label = tab.querySelector('[data-slot="middle-ellipsis"]')!;
          return label.lastElementChild!.getBoundingClientRect().right <= label.getBoundingClientRect().right + 1;
        });
        list.style.width = "12rem";
        return { wide, near, endsVisible, crowded: measure() };
      } finally {
        host.remove();
      }
    }, tabs());
    expect(sizes.wide).toEqual({ x: 0, y: 0 });
    expect(sizes.near).toEqual({ x: 0, y: 0 });
    expect(sizes.endsVisible).toBe(true);
    expect(sizes.crowded.x).toBeGreaterThan(0);
    expect(sizes.crowded.y).toBe(0);
  });

  it("gives up form padding before scrolling and preserves all overflowing rows", async () => {
    const result = await browser.execute((markup) => {
      const host = document.createElement("div");
      host.className = "record-shell";
      host.dataset.desktopForm = "";
      host.style.cssText = "position:fixed;top:0;left:0;width:40rem;height:40rem;--record-scale:1.5";
      host.innerHTML = markup;
      document.body.append(host);
      try {
        const scroll = host.querySelector<HTMLElement>(".record-fields-scroll")!;
        const fields = host.querySelector<HTMLElement>(".record-fields")!;
        const height = fields.offsetHeight;
        host.style.height = (height + 2) + "px";
        const near = scroll.scrollHeight - scroll.clientHeight;
        host.style.height = (height - 50) + "px";
        scroll.scrollTop = scroll.scrollHeight;
        return { near, offset: scroll.scrollTop, intact: fields.offsetHeight === height };
      } finally {
        host.remove();
      }
    }, formRows(6));
    expect(result.near).toBe(0);
    expect(result.offset).toBeGreaterThanOrEqual(49);
    expect(result.intact).toBe(true);
  });

  it("keeps field names stationary as the active row changes", async () => {
    const result = await browser.execute((markup) => {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;top:0;left:0;width:48rem";
      host.innerHTML = markup;
      document.body.append(host);
      try {
        const rows = [...host.querySelectorAll<HTMLElement>(".record-field-row")];
        const names = rows.map(row => row.querySelector<HTMLElement>(".record-field-name")!);
        // Measure the text itself, since rounding to whole pixels can hide the shift.
        const range = document.createRange();
        const top = (name: HTMLElement) => {
          range.selectNodeContents(name);
          return range.getBoundingClientRect().top;
        };
        let shift = 0;
        for (const scale of [1, 1.1, 1.2, 1.5, 2]) {
          host.style.setProperty("--record-scale", String(scale));
          const before = names.map(top);
          for (const row of rows) {
            row.dataset.active = "true";
            names.forEach((name, i) => {
              shift = Math.max(shift, Math.abs(top(name) - before[i]));
            });
            delete row.dataset.active;
          }
        }
        const longName = names[0];
        longName.textContent = "Long field name ".repeat(6);
        const collapsed = longName.getBoundingClientRect().height;
        rows[0].dataset.active = "true";
        return { shift, collapsed, expanded: longName.getBoundingClientRect().height };
      } finally {
        host.remove();
      }
    }, formRows(10));
    expect(result.shift).toBeLessThan(0.05);
    expect(result.expanded).toBeGreaterThan(result.collapsed);
  });

  it("fits the grid between variable toolbars without an outer scrollbar", async () => {
    const results = await browser.execute(() => {
      const shell = document.createElement("div");
      shell.className = "record-shell";
      shell.style.cssText = "position:fixed;top:0;left:0;width:60rem;height:32rem;--record-scale:2";
      shell.innerHTML = `<div class="record-grid-pane">
        <div style="height:3rem"></div>
        <section class="record-grid-view flex flex-col overflow-hidden">
          <div style="height:4rem"></div><div class="record-grid-rows record-scaled"></div><footer style="height:3rem"></footer>
        </section></div>`;
      document.body.append(shell);
      try {
        const pane = shell.querySelector<HTMLElement>(".record-grid-pane")!;
        const rows = shell.querySelector<HTMLElement>(".record-grid-rows")!;
        return [32, 38].map(height => {
          shell.style.height = height + "rem";
          return { outer: pane.scrollHeight - pane.clientHeight, rows: rows.clientHeight };
        });
      } finally {
        shell.remove();
      }
    });
    expect(results.map(r => r.outer)).toEqual([0, 0]);
    expect(results[0].rows).toBeGreaterThan(0);
    expect(results[1].rows).toBeGreaterThan(results[0].rows);
  });

  it("scales field choices and suggestion details without enlarging other menus", async () => {
    const markup = renderToStaticMarkup(createElement(RecordFieldsScroll, {
      children: createElement(Select, null,
        createElement(SelectTrigger, null, "Selected"), createElement(PopupSamples)),
    })) + renderToStaticMarkup(createElement(PopupSamples));
    const sizes = await browser.execute((markup) => {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;width:32rem";
      host.innerHTML = markup;
      document.body.append(host);
      try {
        const [record, other] = host.querySelectorAll<HTMLElement>("[data-popup]");
        host.append(record);
        const font = (element: Element) => parseFloat(getComputedStyle(element).fontSize);
        return [1, 1.5, 2].map(scale => {
          host.style.setProperty("--record-scale", String(scale));
          return {
            scale, trigger: font(host.querySelector('[data-slot="select-trigger"]')!),
            choice: font(record.firstElementChild!), suggestion: font(record.lastElementChild!),
            detail: font(record.querySelector("span")!), other: font(other.firstElementChild!),
          };
        });
      } finally {
        host.remove();
      }
    }, markup);
    for (const size of sizes) {
      expect(size.other).toBe(sizes[0].other);
      expect(size.trigger).toBeCloseTo(size.other * size.scale);
      expect(size.choice).toBeCloseTo(size.trigger);
      expect(size.suggestion).toBeCloseTo(size.trigger);
      expect(size.detail).toBeCloseTo(sizes[0].detail * size.scale);
    }
  });
});

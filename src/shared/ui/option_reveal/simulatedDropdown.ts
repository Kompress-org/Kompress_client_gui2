import assert from "node:assert/strict";

const LIST_TOP = 100;
const BORDER = 1;

/** A row with its height, and what stands above it: a cmdk group's heading, or a label right before it. */
export type Row = { height: number; heading?: number; label?: number; disabled?: boolean };
export type Dropdown = ReturnType<typeof dropdown>;
type Styled = { overflowY?: string; scrollPadding?: number };

Object.assign(globalThis, {
  getComputedStyle: ({ overflowY = "visible", scrollPadding }: Styled) => {
    const padding = scrollPadding === undefined ? "auto" : `${scrollPadding}px`;
    return { overflowY, scrollPaddingTop: padding, scrollPaddingBottom: padding };
  },
});

export const equalRows = (count: number, height = 20): Row[] => Array.from({ length: count }, () => ({ height }));

/**
 * An open dropdown whose rows move with its scroll position, on a page that could scroll as well but never may.
 * `header` stays at the top while the rows scroll, `padding` is around the rows, and `scale` magnifies the page.
 */
export function dropdown(rows: Row[], { height, header = 0, padding = 0, scale = 1 }: { height: number; header?: number; padding?: number; scale?: number }) {
  const content = rows.reduce((total, row) => total + (row.heading ?? 0) + (row.label ?? 0) + row.height, header + 2 * padding);
  const neverScrolled = () => assert.fail("nothing but the list scrolls");
  let scrollTop = 0;
  const options: Element[] = [];
  const headings: Array<Element | undefined> = [];

  const box = (offset: number, size: number) => ({
    getBoundingClientRect: () => {
      const top = LIST_TOP + (BORDER + offset - scrollTop) * scale;
      return { top, bottom: top + size * scale, height: size * scale };
    },
    scrollIntoView: neverScrolled,
  });
  const page = {
    overflowY: "auto", scrollHeight: 5000, clientHeight: 500, parentElement: null,
    get scrollTop() { return 0; },
    set scrollTop(_top: number) { neverScrolled(); },
  };
  const stickyHeader = { getBoundingClientRect: () => ({ height: header * scale }) };
  const list = {
    overflowY: "auto", scrollPadding: padding || undefined, parentElement: page,
    clientTop: BORDER, clientHeight: height, offsetHeight: height + 2 * BORDER, scrollHeight: Math.max(content, height),
    get scrollTop() { return scrollTop; },
    set scrollTop(top: number) { scrollTop = Math.max(0, Math.min(this.scrollHeight - height, top)); },
    getBoundingClientRect: () => ({ top: LIST_TOP, height: (height + 2 * BORDER) * scale }),
    contains: (element: Element) => options.includes(element),
    querySelector: (selector: string): unknown => {
      if (selector === "[data-option-header]") return header ? stickyHeader : null;
      assert.equal(selector, '[role="option"][aria-selected="true"]');
      return options[view.selected] ?? null;
    },
  };

  let offset = header + padding;
  rows.forEach((row, index) => {
    const above = row.heading ?? row.label;
    const heading = above === undefined ? undefined : { ...box(offset, above), matches: () => false };
    offset += above ?? 0;
    options.push({
      ...box(offset, row.height),
      // As in cmdk, the rows have an element of their own around them inside the list.
      parentElement: { overflowY: "visible", scrollHeight: 0, clientHeight: 0, parentElement: list },
      previousElementSibling: row.heading !== undefined ? null : heading ?? options[index - 1] ?? null,
      matches: (selector: string) => selector.includes('[role="option"]'),
      closest: (selector: string) => selector === '[role="listbox"]' ? list
        : selector === "[cmdk-group]" && row.heading !== undefined ? { querySelector: () => heading } : null,
      getAttribute: (name: string) => name === "data-value" ? String(index) : null,
    } as unknown as Element);
    headings.push(heading as unknown as Element | undefined);
    offset += row.height;
  });

  const placeOf = (element: Element) => (element.getBoundingClientRect().top - LIST_TOP) / scale - BORDER;
  const inView = (element: Element | undefined) => !!element && placeOf(element) >= header
    && placeOf(element) + element.getBoundingClientRect().height / scale <= height;
  const view = {
    list,
    options,
    available: options.filter((_, index) => !rows[index].disabled),
    selected: 0,
    /** Where a row is on screen, from the top of the list. */
    place: (index: number) => placeOf(options[index]),
    shown: (index: number) => inView(options[index]),
    headingShown: (index: number) => inView(headings[index]),
  };
  return view;
}

export type OptionDirection = 1 | -1;

/** The option a move key goes to. Moves stop at both ends, and without a highlight they start at one of them. */
export function nextOption<T>(options: readonly T[], current: T | null | undefined, direction: OptionDirection): T | undefined {
  const index = current == null ? -1 : options.indexOf(current);
  if (index < 0) return direction === 1 ? options[0] : options[options.length - 1];
  return options[index + direction] ?? options[index];
}

/** The heading above the first option of a group. */
function groupHeading(option: Element): Element | null | undefined {
  const above = option.previousElementSibling;
  if (above) return above.matches('[role="option"], [data-option-header]') ? null : above;
  // cmdk wraps the items of a group, so its heading is not their sibling.
  return option.closest("[cmdk-group]")?.querySelector("[cmdk-group-heading]");
}

/** What scrolls inside the dropdown. The page around its list does not count. */
function scrollerOf(option: Element): HTMLElement | null {
  const list = option.closest('[role="listbox"]');
  for (let element = option.parentElement; list && element; element = element.parentElement) {
    if (element.scrollHeight > element.clientHeight && /auto|scroll/.test(getComputedStyle(element).overflowY)) return element;
    if (element === list) return null;
  }
  return null;
}

/**
 * Scrolls the list by the way from one option to the other, like a turn of the wheel, so the highlight keeps its place
 * on screen until the list reaches its end. The option always ends up fully in view, below a sticky header and together
 * with its group's heading when both fit. Without an option to come from, the list scrolls only as far as that takes.
 */
export function scrollOptionStep(from: Element | null | undefined, to: Element | null | undefined) {
  if (!to) return;
  const scroller = scrollerOf(to);
  if (!scroller) return;
  const box = scroller.getBoundingClientRect();
  // The magnifier and opening animations scale the measured rows, but not the scroll position.
  const scale = box.height / scroller.offsetHeight || 1;
  const topOf = (element: Element) => (element.getBoundingClientRect().top - box.top) / scale - scroller.clientTop;
  const heightOf = (element: Element) => element.getBoundingClientRect().height / scale;

  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(scroller);
  const header = scroller.querySelector("[data-option-header]");
  const viewTop = Math.max(header ? heightOf(header) : 0, parseFloat(scrollPaddingTop) || 0);
  const viewBottom = scroller.clientHeight - (parseFloat(scrollPaddingBottom) || 0);

  const top = topOf(to);
  const least = top + heightOf(to) - viewBottom;
  const heading = groupHeading(to);
  const withHeading = heading ? topOf(heading) - viewTop : -Infinity;
  const most = withHeading >= least ? withHeading : top - viewTop;
  const distance = from && scroller.contains(from) ? top - topOf(from) : 0;
  scroller.scrollTop += Math.min(Math.max(distance, least), most);
}

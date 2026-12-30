type Scrollable = Pick<Element, "scrollIntoView">;

/** Scrolls the list only as far as the option needs to be fully shown. */
export function revealOption(option: Scrollable | null | undefined) {
  option?.scrollIntoView({ block: "nearest" });
}

/** Shows the cmdk item with this value, with its group's heading when it is the first one there, like cmdk itself does. */
export function revealCommandOption(root: ParentNode | null, value: string) {
  const item = Array.from(root?.querySelectorAll("[cmdk-item]") ?? [])
    .find((candidate) => candidate.getAttribute("data-value") === value.trim());
  if (!item) return;
  if (item.parentElement?.firstElementChild === item) {
    revealOption(item.closest("[cmdk-group]")?.querySelector("[cmdk-group-heading]"));
  }
  revealOption(item);
}

/** Decides when a list follows its highlighted option: always, except when the pointer highlighted it. */
export function createOptionReveal() {
  let pointed: string | null = null;
  return {
    /** The pointer is about to highlight this option, so a partly shown row must not move under it. */
    point(option: string | null | undefined) {
      pointed = option ?? null;
    },
    /** The highlight moved to this option. */
    follow(option: string | null | undefined, reveal: (option: string) => void) {
      const byPointer = option === pointed;
      pointed = null;
      if (option && !byPointer) reveal(option);
    },
  };
}

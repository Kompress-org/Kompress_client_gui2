import { scrollOptionStep } from "./optionStep.ts";

type PointerPosition = Pick<MouseEvent, "clientX" | "clientY">;
export type OptionReveal = ReturnType<typeof createOptionReveal>;

/** The cmdk item with this value. */
export function commandOption(root: ParentNode | null, value: string): Element | undefined {
  return Array.from(root?.querySelectorAll("[cmdk-item]") ?? []).find((item) => item.getAttribute("data-value") === value);
}

/**
 * Brings the highlighted option back after the wheel took it out of view. For every move key pressed in the list's
 * input, because at the end of the list the highlight does not change and nothing else would scroll to it.
 */
export function revealHighlighted(input: Element) {
  const list = document.getElementById(input.getAttribute("aria-controls") ?? "");
  scrollOptionStep(null, list?.querySelector('[role="option"][aria-selected="true"]'));
}

/** Scrolls a list along with its highlight, and tells a moving pointer from one that only rests over the list. */
export function createOptionReveal() {
  let pointed: Element | null = null;
  let pointer: PointerPosition | null = null;
  // Browsers report a pointer move also when the list scrolls or changes under a pointer lying still.
  let resting = false;
  return {
    /**
     * The pointer is over this option and about to highlight it, so the list must not move under it.
     * False when the pointer has not moved since something else set the highlight, and must not take it back.
     */
    point(option: Element | null, { clientX, clientY }: PointerPosition): boolean {
      if (resting) {
        pointer ??= { clientX, clientY };
        if (Math.abs(clientX - pointer.clientX) < 1 && Math.abs(clientY - pointer.clientY) < 1) return false;
      }
      pointer = { clientX, clientY };
      resting = false;
      pointed = option;
      return true;
    },
    /** The wheel was turned or a button pressed, so the option under the pointer is the pointer's again. */
    release() {
      resting = false;
    },
    /** The highlight went from one option to the other. */
    follow(from: Element | null | undefined, to: Element | null | undefined) {
      const byPointer = to === pointed;
      pointed = null;
      if (!to || byPointer) return;
      resting = true;
      scrollOptionStep(from, to);
    },
  };
}

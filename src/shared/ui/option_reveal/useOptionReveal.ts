import { useLayoutEffect, useRef, useState } from "react";
import { createOptionReveal, type OptionReveal } from "./optionReveal";

type Highlighted = string | null | undefined;

/** Scrolls the list whenever another option is highlighted. The options are looked up by name, as rows come and go. */
export function useOptionFollow(list: OptionReveal, option: Highlighted, find: (option: string) => Element | null | undefined) {
  const previous = useRef<Highlighted>(null);
  useLayoutEffect(() => {
    const from = previous.current ? find(previous.current) : null;
    previous.current = option;
    list.follow(from, option ? find(option) : null);
  }, [option, list]);
}

/**
 * Keeps the highlighted option of a list whose focus stays in its input scrolled into view. The option is named by its
 * element id. Returns what the list has to ask before the pointer highlights an option.
 */
export function useOptionReveal(option: Highlighted): OptionReveal {
  const [list] = useState(createOptionReveal);
  useOptionFollow(list, option, (id) => document.getElementById(id));
  return list;
}

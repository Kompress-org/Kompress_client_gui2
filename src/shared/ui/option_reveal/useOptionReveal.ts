import { useEffect, useRef, useState } from "react";
import { createOptionReveal } from "./optionReveal";

/**
 * Keeps the highlighted option of a list whose focus stays in its input scrolled into view.
 * Returns the callback to call with an option before the pointer highlights it.
 */
export function useOptionReveal(option: string | null | undefined, reveal: (option: string) => void) {
  const [state] = useState(createOptionReveal);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  useEffect(() => { state.follow(option, revealRef.current); }, [option, state]);
  return state.point;
}

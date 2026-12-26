import { useLayoutEffect } from "react";

type PageMark = "record-shown" | "record-bar" | "record-phone-bar" | "record-phone-status" | "record-phone-nav" | "record-ledger";

const mounted = new Map<PageMark, number>();

// Hidden tabs can still have matching elements, so count all mounted instances.
export function usePageMark(mark: PageMark, present: boolean) {
  useLayoutEffect(() => {
    if (!present) return;
    const attribute = `data-${mark}`;
    mounted.set(mark, (mounted.get(mark) ?? 0) + 1);
    document.documentElement.setAttribute(attribute, "");
    return () => {
      const left = (mounted.get(mark) ?? 1) - 1;
      mounted.set(mark, left);
      if (left === 0) document.documentElement.removeAttribute(attribute);
    };
  }, [mark, present]);
}

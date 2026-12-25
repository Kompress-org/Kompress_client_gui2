import { useLayoutEffect } from "react";

type PageMark = "record-shown" | "record-bar" | "record-phone-bar" | "record-phone-status" | "record-phone-nav" | "record-ledger";

const mounted = new Map<PageMark, number>();

/** Sets `data-<mark>` on the root element while a part of the page is on screen.
    Page-wide CSS reads it instead of `body:has(...)`, which restyles the whole document on every change inside the page. */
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

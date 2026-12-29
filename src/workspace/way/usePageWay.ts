import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { create } from "zustand";
import { navigationHistoryStore } from "../navigationHistory";
import { pageSteps, type Way } from "./way";

type Page = ReturnType<typeof pageSteps> & { key: string };
export const useCurrentPage = create<{ page?: Page }>(() => ({}));

/** Publish the page's own steps, replacing its parents when it was opened from a record. A hidden page has none. */
export function usePageWay(steps?: Way) {
  const { key, state } = useLocation();
  const { to, label } = steps?.[steps.length - 1] ?? {};
  useLayoutEffect(() => {
    if (typeof to === "string" && label) navigationHistoryStore.getState().push({ route: to, label, way: state?.way });
  }, [key, state, to, label]);
  useLayoutEffect(() => {
    if (!steps) return;
    useCurrentPage.setState({ page: { key, ...pageSteps(steps, state?.way) } });
    return () => useCurrentPage.setState({ page: undefined });
  }, [key, state, steps]);
}

import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { create } from "zustand";
import { pageSteps, type Way } from "./way";

type Page = ReturnType<typeof pageSteps> & { key: string };
export const useCurrentPage = create<{ page?: Page }>(() => ({}));

/** Publish the page's own steps, replacing its parents when it was opened from a record. */
export function usePageWay(steps: Way) {
  const { key, state } = useLocation();
  useLayoutEffect(() => {
    useCurrentPage.setState({ page: { key, ...pageSteps(steps, state?.way) } });
    return () => useCurrentPage.setState({ page: undefined });
  }, [key, state, steps]);
}

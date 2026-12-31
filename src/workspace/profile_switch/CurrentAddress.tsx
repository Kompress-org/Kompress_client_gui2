import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useWorkspace } from "@/workspace/store";
import { staleAddress } from "./profileAddress";

/** The profile that was selected when each entry of the browser history was first shown. */
const selectedAt = new Map<string, string>();

/** Shows the page, unless Back or Forward returns to an address that still names a profile the person has left since. */
export function CurrentAddress({ children }: { children: ReactNode }) {
  const { key, pathname, search } = useLocation();
  const [arrival, setArrival] = useState<{ key?: string; address?: string }>({});
  let { address } = arrival;
  // Decided on arrival only. A switch made on the page itself navigates on its own.
  if (arrival.key !== key) {
    address = staleAddress({ pathname, search }, selectedAt.get(key), useWorkspace.getState().selectedProfile);
    setArrival({ key, address });
  }
  useEffect(() => {
    if (!selectedAt.has(key)) selectedAt.set(key, useWorkspace.getState().selectedProfile);
  }, [key]);
  return address ? <Navigate to={address} replace /> : children;
}

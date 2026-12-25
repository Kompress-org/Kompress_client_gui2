import { createContext, memo, useContext, type ReactNode } from "react";

/** A closed part keeps what it drew last and costs nothing until it opens. `on` names what it still follows while closed. */
export const DrawWhileOpen = memo(function DrawWhileOpen({ children }: { open: boolean; on?: string; children: ReactNode }) {
  return children;
}, (before, now) => !before.open && !now.open && before.on === now.on);

/** A place in a memoized part that its parent fills. Only the content is drawn again, not the part around it. */
export function createSlot() {
  const Content = createContext<ReactNode>(null);
  return { Fill: Content.Provider, Slot: () => useContext(Content) };
}

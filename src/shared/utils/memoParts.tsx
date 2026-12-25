import { createContext, memo, useContext, useInsertionEffect, useRef, type ComponentType, type ReactNode } from "react";
import { useTranslation } from "@/i18n";

type Props = Record<string, unknown>;
type Callback = (...args: unknown[]) => unknown;

const isPlain = (value: unknown): value is Props => typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

function sameFields(before: Props, now: Props, same: (before: unknown, now: unknown) => boolean) {
  const names = Object.keys(now);
  return names.length === Object.keys(before).length && names.every((name) => name in before && same(before[name], now[name]));
}

/** The same value, or a small object made again with the same fields. */
const sameProp = (before: unknown, now: unknown) => Object.is(before, now)
  || (isPlain(before) && isPlain(now) && sameFields(before, now, Object.is));

/** Like `memo`, but new `on…` callbacks alone do not draw the part again: each one gets a lasting function
    that always runs the newest callback. So a part must call them from events and effects, never while rendering. */
export function memoEvents<P extends object>(Part: ComponentType<P>): ComponentType<P> {
  const Memoized = memo(function Translated(props: P) {
    useTranslation();
    return <Part {...props} />;
  }, (before, now) => sameFields(before as Props, now as Props, sameProp));

  return function WithEvents(props: P) {
    const newest = useRef(props as Props);
    const lasting = useRef<Record<string, Callback>>({});
    useInsertionEffect(() => { newest.current = props as Props; });
    const passed: Props = { ...props };
    for (const name of Object.keys(passed)) {
      if (/^on[A-Z]/.test(name) && typeof passed[name] === "function") {
        passed[name] = lasting.current[name] ??= (...args) => (newest.current[name] as Callback | undefined)?.(...args);
      }
    }
    return <Memoized {...passed as P} />;
  };
}

/** A closed part keeps what it drew last and costs nothing until it opens. `on` names what it still follows while closed. */
export const DrawWhileOpen = memo(function DrawWhileOpen({ children }: { open: boolean; on?: string; children: ReactNode }) {
  return children;
}, (before, now) => !before.open && !now.open && before.on === now.on);

/** A place in a memoized part that its parent fills. Only the content is drawn again, not the part around it. */
export function createSlot() {
  const Content = createContext<ReactNode>(null);
  return { Fill: Content.Provider, Slot: () => useContext(Content) };
}

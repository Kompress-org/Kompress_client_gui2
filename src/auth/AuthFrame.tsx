import type { ReactNode } from "react";

// The sign-in and register cards share one fixed rectangle: only their contents change, and
// whatever outgrows it scrolls inside. Phones fill the screen; desktops get a fixed size, centred.
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh min-w-0 items-center justify-center bg-muted p-3 sm:p-6">
      <div className="flex h-full w-full max-w-md min-w-0 md:h-[min(44rem,100%)] md:max-w-3xl">{children}</div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { LoaderCircle } from "lucide-react";

import type { AuthSession } from "@/shared/api/transport";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { useTranslation } from "@/i18n";
import LoginPage from "@/auth/LoginPage";
import { useConnection } from "@/connection_management/store";
import type { ConnectionLock } from "./recovery";

/** Covers the mounted pages during a long outage, so everything behind it survives untouched. */
export function ConnectionLockOverlay({ lock, signInActive, onSession, onSignOut }: {
  lock: ConnectionLock;
  signInActive: () => boolean;
  onSession: (session: AuthSession) => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const endpoint = useConnection((state) => state.endpoint);
  const [leaving, setLeaving] = useState(false);
  const locked = lock !== "none";

  useEffect(() => {
    if (!locked) return;
    // Page shortcuts listen on window; none of them may act on the hidden pages.
    const stop = (event: KeyboardEvent) => {
      if (event.key === "F5" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r")) event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("keydown", stop);
    return () => document.removeEventListener("keydown", stop);
  }, [locked]);

  if (!locked) return null;

  const signOut = <Button type="button" variant="outline" size="sm" className="max-sm:h-10 max-sm:w-full" disabled={leaving} onClick={() => {
    setLeaving(true);
    void onSignOut().finally(() => setLeaving(false));
  }}>{t("nav-sign-out")}</Button>;

  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[100] overflow-y-auto bg-muted outline-hidden"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogPrimitive.Title className="sr-only">{t("connection-lost-title")}</DialogPrimitive.Title>
          {lock === "waiting" ? (
            <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-4 p-4 sm:p-6">
              <h2 aria-hidden="true" className="flex items-center gap-1.5 text-xl font-semibold">{t("connection-lost-title")}<Hint id="connection-lost-description" /></h2>
              {endpoint && <p className="break-all text-sm text-muted-foreground">{endpoint}</p>}
              <div role="status" className="flex items-center gap-2 text-sm">
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                {t("connection-reconnecting")}
              </div>
              <div>{signOut}</div>
            </div>
          ) : (
            <LoginPage resume={{
              acceptSession: onSession,
              active: signInActive,
              notice: <FeedbackAlert tone="warning"><div className="space-y-2"><p>{t("connection-lost-sign-in")}</p>{signOut}</div></FeedbackAlert>,
            }} />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
